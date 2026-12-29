#include <jni.h>
#if defined(__SSSE3__)
#include <tmmintrin.h>
#elif defined(__aarch64__)
#include <arm_neon.h>
#endif

namespace {
constexpr int kMaxChunk = 65536;
constexpr int kSlice = 6144; // Multiple of 48 (NEON 48B / SSSE3 12B / Base64 3B)
constexpr int kProbeWindow = 4096;
constexpr int kMaxPrefix = 15;
constexpr char alphabet[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

constexpr unsigned char kQuery0[] = "\x1b[?1016$p\x1b[c";
constexpr int kQuery0Len = static_cast<int>(sizeof(kQuery0) - 1);
constexpr unsigned char kQuery1[] = "\x1b[?1016$p\x1b[?u\x1b[c";
constexpr int kQuery1Len = static_cast<int>(sizeof(kQuery1) - 1);

// Emit ASCII bytes. The caller can create a compact String without a UTF-8 scan.
int encode(const unsigned char* src, int len, unsigned char* dst) {
    int i = 0, o = 0;
#if defined(__SSSE3__)
    // Each [a,b,c] becomes the two little-endian words [b,a] and [c,b].
    // Shift their selected fields in parallel to obtain four unpacked sextets.
    const auto order = _mm_setr_epi8(1,0,2,1, 4,3,5,4, 7,6,8,7, 10,9,11,10);
    const auto offsets = _mm_setr_epi8(65,71,-4,-4,-4,-4,-4,-4,-4,-4,-4,-4,-19,-16,0,0);
    for (; i + 16 <= len; i += 12, o += 16) {
        auto pairs = _mm_shuffle_epi8(_mm_loadu_si128(reinterpret_cast<const __m128i*>(src+i)), order);
        auto high = _mm_mulhi_epu16(_mm_and_si128(pairs, _mm_set1_epi32(0x0fc0fc00)),
                                    _mm_set1_epi32(0x04000040));
        auto low = _mm_mullo_epi16(_mm_and_si128(pairs, _mm_set1_epi32(0x003f03f0)),
                                   _mm_set1_epi32(0x01000010));
        auto sextets = _mm_or_si128(high, low);
        auto group = _mm_sub_epi8(_mm_subs_epu8(sextets, _mm_set1_epi8(51)),
                                  _mm_cmpgt_epi8(sextets, _mm_set1_epi8(25)));
        auto text = _mm_add_epi8(sextets, _mm_shuffle_epi8(offsets, group));
        _mm_storeu_si128(reinterpret_cast<__m128i*>(dst+o), text);
    }
#elif defined(__aarch64__)
    const auto table = vld1q_u8_x4(reinterpret_cast<const unsigned char*>(alphabet));
    const auto mask = vdupq_n_u8(63);
    for (; i + 48 <= len; i += 48, o += 64) {
        const auto input = vld3q_u8(src+i);
        const auto a = input.val[0], b = input.val[1], c = input.val[2];
        const uint8x16_t indices[] = {
            vshrq_n_u8(a, 2),
            vandq_u8(mask, vsriq_n_u8(vshlq_n_u8(a, 4), b, 4)),
            vandq_u8(mask, vsriq_n_u8(vshlq_n_u8(b, 2), c, 6)),
            vandq_u8(mask, c)
        };
        uint8x16x4_t letters;
        for (int lane = 0; lane < 4; ++lane) {
            letters.val[lane] = vqtbl4q_u8(table, indices[lane]);
        }
        vst4q_u8(dst+o, letters);
    }
#endif
    for (; i + 3 <= len; i += 3) {
        unsigned bits = (src[i] << 16) | (src[i+1] << 8) | src[i+2];
        dst[o++] = alphabet[bits >> 18];
        dst[o++] = alphabet[(bits >> 12) & 63];
        dst[o++] = alphabet[(bits >> 6) & 63];
        dst[o++] = alphabet[bits & 63];
    }
    if (i < len) {
        bool two = i + 1 < len;
        unsigned bits = (src[i] << 8) | (two ? src[i+1] : 0);
        dst[o++] = alphabet[bits >> 10];
        dst[o++] = alphabet[(bits >> 4) & 63];
        dst[o++] = two ? alphabet[(bits << 2) & 63] : '=';
        dst[o++] = '=';
    }
    return o;
}

bool bytesEqual(const unsigned char* a, const unsigned char* b, int len) {
    for (int i = 0; i < len; ++i) {
        if (a[i] != b[i]) return false;
    }
    return true;
}

int findQuery(const unsigned char* buf, int bufLen, int maxStart, const unsigned char* q, int qLen) {
    int limit = bufLen - qLen;
    if (limit >= maxStart) limit = maxStart - 1;
    for (int pos = 0; pos <= limit; ++pos) {
        if (buf[pos] == q[0] && bytesEqual(buf + pos + 1, q + 1, qLen - 1)) return pos;
    }
    return -1;
}

int trailingPrefix(const unsigned char* buf, int len) {
    int maxLen = len < kMaxPrefix ? len : kMaxPrefix;
    for (int i = maxLen; i > 0; --i) {
        const unsigned char* tail = buf + len - i;
        if ((i <= kQuery0Len && bytesEqual(tail, kQuery0, i)) ||
            (i <= kQuery1Len && bytesEqual(tail, kQuery1, i))) {
            return i;
        }
    }
    return 0;
}

struct StreamB64 {
    JNIEnv* env;
    jbyteArray dst;
    int dstPos;
    int carryLen;
    unsigned char carry[3];
    unsigned char outSlice[kSlice / 3 * 4];

    bool init(JNIEnv* e, int rawLen) {
        env = e;
        dstPos = 0;
        carryLen = 0;
        int outLen = rawLen == 0 ? 0 : ((rawLen + 2) / 3) * 4;
        dst = env->NewByteArray(outLen);
        return dst != nullptr;
    }

    bool feed(const unsigned char* data, int len) {
        int off = 0;
        if (carryLen > 0) {
            while (carryLen < 3 && off < len) carry[carryLen++] = data[off++];
            if (carryLen == 3) {
                int w = encode(carry, 3, outSlice);
                env->SetByteArrayRegion(dst, dstPos, w, reinterpret_cast<const jbyte*>(outSlice));
                if (env->ExceptionCheck()) return false;
                dstPos += w;
                carryLen = 0;
            }
        }
        while (off < len) {
            int rem = len - off;
            if (rem < 3) {
                while (off < len) carry[carryLen++] = data[off++];
                break;
            }
            int chunk = rem > kSlice ? kSlice : rem;
            chunk -= chunk % 3;
            int w = encode(data + off, chunk, outSlice);
            env->SetByteArrayRegion(dst, dstPos, w, reinterpret_cast<const jbyte*>(outSlice));
            if (env->ExceptionCheck()) return false;
            dstPos += w;
            off += chunk;
        }
        return true;
    }

    bool feedArray(jbyteArray src, int start, int len) {
        jbyte inSlice[kSlice];
        int off = 0;
        while (off < len) {
            int chunk = len - off;
            if (chunk > kSlice) chunk = kSlice;
            env->GetByteArrayRegion(src, start + off, chunk, inSlice);
            if (env->ExceptionCheck()) return false;
            if (!feed(reinterpret_cast<const unsigned char*>(inSlice), chunk)) return false;
            off += chunk;
        }
        return true;
    }

    jbyteArray finish() {
        if (carryLen > 0) {
            int w = encode(carry, carryLen, outSlice);
            env->SetByteArrayRegion(dst, dstPos, w, reinterpret_cast<const jbyte*>(outSlice));
            if (env->ExceptionCheck()) return nullptr;
            dstPos += w;
            carryLen = 0;
        }
        return dst;
    }
};

jbyteArray encodeRawArray(JNIEnv* env, jbyteArray buf, int len) {
    StreamB64 enc;
    if (!enc.init(env, len)) return nullptr;
    if (!enc.feedArray(buf, 0, len)) return nullptr;
    return enc.finish();
}
} // namespace

extern "C" JNIEXPORT jbyteArray JNICALL
Java_dev_heeler_NativePty_encodeChunk(JNIEnv* env, jclass, jbyteArray buf, jint len) {
    if (!buf || len < 0 || len > kMaxChunk || len > env->GetArrayLength(buf)) return nullptr;
    return encodeRawArray(env, buf, len);
}

extern "C" JNIEXPORT jbyteArray JNICALL
Java_dev_heeler_NativePty_filterHerdrChunk(
    JNIEnv* env, jclass, jbyteArray buf, jint len, jintArray state, jbyteArray pending
) {
    if (!buf || !state || !pending) return nullptr;
    if (len < 0 || len > kMaxChunk || len > env->GetArrayLength(buf)) return nullptr;
    if (env->GetArrayLength(state) < 2 || env->GetArrayLength(pending) < 16) return nullptr;

    jint st[2];
    env->GetIntArrayRegion(state, 0, 2, st);
    if (env->ExceptionCheck()) return nullptr;
    int remaining = st[0];
    int pendingLen = st[1];
    if (pendingLen < 0 || pendingLen > kMaxPrefix) return nullptr;

    // Fast path once the initial 4 KiB probe window has closed.
    if (remaining <= 0 && pendingLen == 0) {
        return encodeRawArray(env, buf, len);
    }

    unsigned char win[kProbeWindow + kQuery1Len];
    if (pendingLen > 0) {
        env->GetByteArrayRegion(pending, 0, pendingLen, reinterpret_cast<jbyte*>(win));
        if (env->ExceptionCheck()) return nullptr;
    }

    if (remaining <= 0) {
        st[0] = 0;
        st[1] = 0;
        env->SetIntArrayRegion(state, 0, 2, st);
        if (env->ExceptionCheck()) return nullptr;
        StreamB64 enc;
        if (!enc.init(env, pendingLen + len)) return nullptr;
        if (!enc.feed(win, pendingLen)) return nullptr;
        if (!enc.feedArray(buf, 0, len)) return nullptr;
        return enc.finish();
    }

    if (remaining > kProbeWindow) remaining = kProbeWindow;
    int total = pendingLen + len;
    int scanCap = remaining + kQuery1Len;
    int scanLen = total < scanCap ? total : scanCap;
    int bufInWin = scanLen - pendingLen;
    if (bufInWin > 0) {
        env->GetByteArrayRegion(buf, 0, bufInWin, reinterpret_cast<jbyte*>(win + pendingLen));
        if (env->ExceptionCheck()) return nullptr;
    }

    int matchPos = findQuery(win, scanLen, remaining, kQuery0, kQuery0Len);
    int matchLen = kQuery0Len;
    if (matchPos < 0) {
        matchPos = findQuery(win, scanLen, remaining, kQuery1, kQuery1Len);
        matchLen = kQuery1Len;
    }

    if (matchPos >= 0) {
        st[0] = 0;
        st[1] = 0;
        env->SetIntArrayRegion(state, 0, 2, st);
        if (env->ExceptionCheck()) return nullptr;

        StreamB64 enc;
        if (!enc.init(env, total - matchLen)) return nullptr;
        if (!enc.feed(win, matchPos)) return nullptr;
        int afterMatch = matchPos + matchLen;
        if (afterMatch < scanLen && !enc.feed(win + afterMatch, scanLen - afterMatch)) return nullptr;
        if (total > scanLen && !enc.feedArray(buf, bufInWin, total - scanLen)) return nullptr;
        return enc.finish();
    }

    if (total < scanCap) {
        int hold = trailingPrefix(win, total);
        int emitLen = total - hold;
        int nextRemaining = remaining - emitLen;
        if (nextRemaining <= 0) {
            emitLen = total;
            hold = 0;
            nextRemaining = 0;
        }
        st[0] = nextRemaining;
        st[1] = hold;
        env->SetIntArrayRegion(state, 0, 2, st);
        if (env->ExceptionCheck()) return nullptr;
        if (hold > 0) {
            env->SetByteArrayRegion(pending, 0, hold, reinterpret_cast<const jbyte*>(win + emitLen));
            if (env->ExceptionCheck()) return nullptr;
        }
        StreamB64 enc;
        if (!enc.init(env, emitLen)) return nullptr;
        if (!enc.feed(win, emitLen)) return nullptr;
        return enc.finish();
    }

    // total >= remaining + 16: even the longest possible held prefix leaves
    // remaining <= 0, so flush the entire stream and close the probe window.
    st[0] = 0;
    st[1] = 0;
    env->SetIntArrayRegion(state, 0, 2, st);
    if (env->ExceptionCheck()) return nullptr;
    StreamB64 enc;
    if (!enc.init(env, total)) return nullptr;
    if (!enc.feed(win, scanLen)) return nullptr;
    if (total > scanLen && !enc.feedArray(buf, bufInWin, total - scanLen)) return nullptr;
    return enc.finish();
}

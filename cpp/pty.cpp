#include <jni.h>
#if defined(__SSSE3__)
#include <tmmintrin.h>
#elif defined(__aarch64__)
#include <arm_neon.h>
#endif

namespace {
constexpr int kChunk = 8192;
constexpr char alphabet[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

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
} // namespace

extern "C" JNIEXPORT jbyteArray JNICALL
Java_dev_heeler_NativePty_encodeChunk(JNIEnv* env, jclass, jbyteArray buf, jint len) {
    if (!buf || len < 0 || len > kChunk || len > env->GetArrayLength(buf)) return nullptr;
    jbyte input[kChunk];
    unsigned char output[(kChunk + 2) / 3 * 4];
    env->GetByteArrayRegion(buf, 0, len, input);
    if (env->ExceptionCheck()) return nullptr;
    int count = encode(reinterpret_cast<const unsigned char*>(input), len, output);
    jbyteArray bytes = env->NewByteArray(count);
    if (!bytes) return nullptr;
    env->SetByteArrayRegion(bytes, 0, count, reinterpret_cast<const jbyte*>(output));
    return bytes;
}

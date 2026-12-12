#!/usr/bin/env bash
# Linux, JDK 21, clang++ and lld 19 (including Clang's builtin headers).
set -euo pipefail
cd "$(dirname "$0")/.."
: "${JAVA_HOME:?Set JAVA_HOME to the Linux JDK directory}"
CXX=${CXX:-clang++}
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
# OpenJDK jni.h includes stdio.h but uses no symbols from it. Keep the build
# freestanding so no host or Android C runtime headers or libraries are linked.
touch "$temp/stdio.h"
build() {
  local abi=$1 target=$2
  shift 2
  mkdir -p "jniLibs/$abi"
  "$CXX" --target="$target" -std=c++17 -O3 -Wall -Wextra -Werror -fPIC \
    -ffreestanding -fno-rtti -fno-exceptions -fvisibility=hidden -nostdlib \
    -I"$temp" -I"$JAVA_HOME/include" -I"$JAVA_HOME/include/linux" \
    -fuse-ld=lld -shared -Wl,-z,defs,-z,relro,-z,now,-z,max-page-size=16384 \
    -Wl,--build-id=sha1,-soname,libheeler_pty.so,-s "$@" cpp/pty.cpp \
    -o "jniLibs/$abi/libheeler_pty.so"
}
build arm64-v8a aarch64-linux-android28 -mbranch-protection=standard
build armeabi-v7a armv7a-linux-androideabi28 -mfpu=vfpv3-d16
build x86 i686-linux-android28 -mssse3
build x86_64 x86_64-linux-android28 -mssse3

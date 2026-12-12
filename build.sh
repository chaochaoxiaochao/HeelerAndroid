#!/bin/bash
set -eu
cd "$(dirname "$0")"
./gradlew assembleDebug assembleDebugAndroidTest
cp build/outputs/apk/debug/HeelerAndroid-debug.apk build/Heeler.apk

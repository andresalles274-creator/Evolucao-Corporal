#!/usr/bin/env bash
set -euxo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
: "${SDK:?Android SDK required}"
PLATFORM="$(find "$SDK/platforms" -name android.jar | sort -V | tail -1)"
TOOLS="$(find "$SDK/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)"
mkdir -p build/classes build/dex build/tests assets/bodyscan-assets
cp ../bodyscan-assets/reference-hologram-{idle,active}.png assets/bodyscan-assets/
node --check assets/bodyscan-sync/bodyscan-lab.mjs
node --check assets/bodyscan-sync/android-bridge.js
node ../tests/bodyscan-integration.test.mjs
node tests/frame.test.mjs
node tests/ui.test.mjs
"$TOOLS/aapt2" link -I "$PLATFORM" --manifest AndroidManifest.xml -A assets -o build/unsigned.apk
javac -source 8 -target 8 -encoding UTF-8 -classpath "$PLATFORM" -d build/classes $(find src -name '*.java')
javac -source 8 -target 8 -encoding UTF-8 -classpath build/classes -d build/tests tests/BridgeTest.java tests/MetricsMapperTest.java
java -classpath build/classes:build/tests BridgeTest
java -classpath build/classes:build/tests com.evolucaocorporal.bodyscan.auxiliar.MetricsMapperTest
"$TOOLS/d8" --min-api 31 --lib "$PLATFORM" --output build/dex $(find build/classes -name '*.class')
(cd build/dex && zip -q ../unsigned.apk classes.dex)
"$TOOLS/zipalign" -f -p 4 build/unsigned.apk build/aligned.apk
keytool -genkeypair -keystore build/test.keystore -storepass android -keypass android -alias bodyscan-test -keyalg RSA -keysize 2048 -validity 3650 -dname "CN=BodyScan Local Test,O=Evolucao Corporal,C=BR"
"$TOOLS/apksigner" sign --ks build/test.keystore --ks-pass pass:android --key-pass pass:android --out build/BodyScan360-Integrado-v0.7.apk build/aligned.apk
"$TOOLS/apksigner" verify --verbose build/BodyScan360-Integrado-v0.7.apk
"$TOOLS/aapt" dump badging build/BodyScan360-Integrado-v0.7.apk
"$TOOLS/aapt" dump permissions build/BodyScan360-Integrado-v0.7.apk
! unzip -l build/BodyScan360-Integrado-v0.7.apk | grep -E 'libICBodyFatAlgorithms|\.so$'

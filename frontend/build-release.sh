#!/bin/bash

# Performance-Optimized Android Build Script
# This script builds an optimized release APK with all performance enhancements

echo "🚀 Starting Performance-Optimized Android Build..."
echo ""

# Release builds are signed with the EcoDash release key, whose location and
# passwords live in ~/.gradle/gradle.properties (never in this repo). Without
# them Gradle would produce an unsigned APK, so stop here instead.
GRADLE_PROPS="${GRADLE_USER_HOME:-$HOME/.gradle}/gradle.properties"
if ! grep -q '^ECODASH_RELEASE_STORE_FILE=' "$GRADLE_PROPS" 2>/dev/null; then
    echo "❌ Release signing key not configured."
    echo "   Add ECODASH_RELEASE_STORE_FILE, ECODASH_RELEASE_STORE_PASSWORD,"
    echo "   ECODASH_RELEASE_KEY_ALIAS and ECODASH_RELEASE_KEY_PASSWORD to $GRADLE_PROPS"
    exit 1
fi

# Step 1: Clean previous builds
echo "🧹 Cleaning previous builds..."
rm -rf android/app/build
rm -rf node_modules/.cache
echo "✅ Clean complete"
echo ""

# Step 2: Check for node_modules
if [ ! -d "node_modules" ]; then
    echo "📦 Installing dependencies..."
    npm install
    echo "✅ Dependencies installed"
    echo ""
fi

# Step 2b: Regenerate android/ from app.json and plugins/ (android/ is not in git,
# so native settings such as signing and permissions only apply through prebuild)
echo "🧩 Regenerating native project..."
npx expo prebuild --platform android --clean --no-install || { echo "❌ Prebuild failed"; exit 1; }
echo "✅ Native project ready"
echo ""

# Step 3: Clear Metro bundler cache
echo "🗑️  Clearing Metro cache..."
npx expo start -c &
EXPO_PID=$!
sleep 3
kill $EXPO_PID 2>/dev/null
echo "✅ Cache cleared"
echo ""

# Step 4: Decide whether Sentry can upload source maps
# sentry-cli fails the whole build if it has no org/project/token, and
# android/sentry.properties is a stub that defers to these env vars. Skip the
# upload unless all three are present — set them and the upload runs again
# automatically, no change needed here.
if [ -n "$SENTRY_ORG" ] && [ -n "$SENTRY_PROJECT" ] && [ -n "$SENTRY_AUTH_TOKEN" ]; then
    echo "📡 Sentry credentials found — source maps will be uploaded"
    SENTRY_STATUS="ENABLED"
else
    export SENTRY_DISABLE_AUTO_UPLOAD=true
    echo "⚠️  Sentry source map upload SKIPPED (SENTRY_ORG / SENTRY_PROJECT / SENTRY_AUTH_TOKEN not set)"
    echo "   Crash reporting still works, but release stack traces will be minified."
    SENTRY_STATUS="SKIPPED"
fi
echo ""

# Step 5: Build the release APK
echo "🔨 Building release APK..."
echo "   - Hermes engine: ENABLED"
if grep -q '^android.enableMinifyInReleaseBuilds=true' android/gradle.properties; then
    echo "   - R8 minify/shrink: ENABLED"
else
    echo "   - R8 minify/shrink: DISABLED (set it via expo-build-properties in app.json)"
fi
echo "   - Optimizations: ENABLED"
echo "   - Sentry source maps: $SENTRY_STATUS"
echo ""

cd android
./gradlew assembleRelease

if [ $? -eq 0 ]; then
    echo ""
    echo "✅ Build successful!"
    echo ""
    echo "📱 APK Location:"
    echo "   android/app/build/outputs/apk/release/app-release.apk"
    echo ""
    echo "📊 APK Size:"
    ls -lh app/build/outputs/apk/release/app-release.apk | awk '{print "   " $5}'
    echo ""
    echo "🎉 Your optimized APK is ready!"
    echo ""
    echo "To install on device:"
    echo "   adb install -r app/build/outputs/apk/release/app-release.apk"
else
    echo ""
    echo "❌ Build failed. Please check the errors above."
    exit 1
fi

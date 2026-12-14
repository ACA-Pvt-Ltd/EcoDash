// Signs release builds with the EcoDash release key instead of the public
// React Native debug key. The keystore and its passwords live outside the repo,
// in ~/.gradle/gradle.properties (ECODASH_RELEASE_STORE_FILE, _STORE_PASSWORD,
// _KEY_ALIAS, _KEY_PASSWORD). Without them the release APK comes out unsigned,
// never debug-signed.
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// @ecodash-release-signing';

const RELEASE_SIGNING_CONFIG = `
        ${MARKER}
        if (project.hasProperty('ECODASH_RELEASE_STORE_FILE')) {
            release {
                storeFile file(ECODASH_RELEASE_STORE_FILE)
                storePassword ECODASH_RELEASE_STORE_PASSWORD
                keyAlias ECODASH_RELEASE_KEY_ALIAS
                keyPassword ECODASH_RELEASE_KEY_PASSWORD
                // v2 alone covers Android 7+, but v1 (JAR) lets tools that only read
                // META-INF verify the APK, and v3 allows rotating the key later
                enableV1Signing true
                enableV2Signing true
                enableV3Signing true
            }
        }`;

function applyReleaseSigning(gradle) {
  if (gradle.includes(MARKER)) return gradle;

  const withConfig = gradle.replace(/signingConfigs\s*\{/, (m) => m + RELEASE_SIGNING_CONFIG);
  const withBuildType = withConfig.replace(
    /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/,
    "$1signingConfig signingConfigs.findByName('release')"
  );

  if (withConfig === gradle || withBuildType === withConfig) {
    throw new Error('withReleaseSigning: android/app/build.gradle no longer has the expected signing layout');
  }
  return withBuildType;
}

const withReleaseSigning = (config) =>
  withAppBuildGradle(config, (cfg) => {
    cfg.modResults.contents = applyReleaseSigning(cfg.modResults.contents);
    return cfg;
  });

module.exports = withReleaseSigning;
module.exports.applyReleaseSigning = applyReleaseSigning;

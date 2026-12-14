// expo-image-picker declares READ/WRITE_EXTERNAL_STORAGE for every Android
// version, but it only asks for them on older ones: READ for the photo library
// up to Android 12 (API 32), WRITE for camera photos below Android 10 (API 29).
// Capping them with maxSdkVersion keeps old phones working and removes both
// permissions on current Android. tools:replace makes the cap win over the
// library's uncapped declaration when the manifests are merged.
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

const STORAGE_CAPS = {
  'android.permission.READ_EXTERNAL_STORAGE': '32',
  'android.permission.WRITE_EXTERNAL_STORAGE': '28',
};

function capStoragePermissions(manifest) {
  AndroidConfig.Manifest.ensureToolsAvailable(manifest);
  const root = manifest.manifest;
  root['uses-permission'] = root['uses-permission'] || [];

  for (const [name, maxSdk] of Object.entries(STORAGE_CAPS)) {
    let perm = root['uses-permission'].find((p) => p.$['android:name'] === name);
    if (!perm) {
      perm = { $: { 'android:name': name } };
      root['uses-permission'].push(perm);
    }
    perm.$['android:maxSdkVersion'] = maxSdk;
    perm.$['tools:replace'] = 'android:maxSdkVersion';
  }
  return manifest;
}

const withLegacyStoragePermissions = (config) =>
  withAndroidManifest(config, (cfg) => {
    cfg.modResults = capStoragePermissions(cfg.modResults);
    return cfg;
  });

module.exports = withLegacyStoragePermissions;
module.exports.capStoragePermissions = capStoragePermissions;

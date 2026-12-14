// expo-image-picker pulls in com.canhub.cropper, whose CropImageActivity is
// declared exported, so any app on the phone could launch it with its own crop
// options (including where to write the result). EcoDash only starts it from
// inside the app, through expo-image-picker's ExpoCropImageActivity, so it is
// closed to other apps here, the same way expo-image-picker closes its own.
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

const CROP_ACTIVITY = 'com.canhub.cropper.CropImageActivity';

function closeCropActivity(manifest) {
  AndroidConfig.Manifest.ensureToolsAvailable(manifest);
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  app.activity = app.activity || [];

  let activity = app.activity.find((a) => a.$['android:name'] === CROP_ACTIVITY);
  if (!activity) {
    activity = { $: { 'android:name': CROP_ACTIVITY } };
    app.activity.push(activity);
  }
  activity.$['android:exported'] = 'false';
  activity.$['tools:replace'] = 'android:exported';
  return manifest;
}

const withCropperNotExported = (config) =>
  withAndroidManifest(config, (cfg) => {
    cfg.modResults = closeCropActivity(cfg.modResults);
    return cfg;
  });

module.exports = withCropperNotExported;
module.exports.closeCropActivity = closeCropActivity;

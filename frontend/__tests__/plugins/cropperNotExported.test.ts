// eslint-disable-next-line @typescript-eslint/no-require-imports
const { closeCropActivity } = require('../../plugins/withCropperNotExported');

const baseManifest = () => ({
  manifest: {
    $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' },
    application: [
      {
        $: { 'android:name': '.MainApplication' },
        activity: [{ $: { 'android:name': '.MainActivity', 'android:exported': 'true' } }],
      },
    ],
  },
});

const cropActivities = (m: any) =>
  m.manifest.application[0].activity.filter((a: any) => a.$['android:name'] === 'com.canhub.cropper.CropImageActivity');

describe('withCropperNotExported', () => {
  it('declares the cropper activity as not exported, overriding the library', () => {
    const m = closeCropActivity(baseManifest());
    const [crop] = cropActivities(m);
    expect(crop.$['android:exported']).toBe('false');
    expect(crop.$['tools:replace']).toBe('android:exported');
    expect(m.manifest.$['xmlns:tools']).toBe('http://schemas.android.com/tools');
  });

  it('leaves the main activity alone and does not add duplicates', () => {
    const m = closeCropActivity(closeCropActivity(baseManifest()));
    expect(cropActivities(m)).toHaveLength(1);
    expect(m.manifest.application[0].activity[0].$['android:exported']).toBe('true');
  });
});

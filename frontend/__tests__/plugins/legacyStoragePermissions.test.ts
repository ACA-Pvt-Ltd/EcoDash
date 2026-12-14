// eslint-disable-next-line @typescript-eslint/no-require-imports
const { capStoragePermissions } = require('../../plugins/withLegacyStoragePermissions');

const perm = (m: any, name: string) =>
  m.manifest['uses-permission'].filter((p: any) => p.$['android:name'] === `android.permission.${name}`);

describe('withLegacyStoragePermissions', () => {
  it('caps the storage permissions to the Android versions that use them', () => {
    const m = capStoragePermissions({
      manifest: {
        $: {},
        'uses-permission': [
          { $: { 'android:name': 'android.permission.CAMERA' } },
          { $: { 'android:name': 'android.permission.READ_EXTERNAL_STORAGE' } },
        ],
      },
    });
    expect(perm(m, 'READ_EXTERNAL_STORAGE')[0].$).toMatchObject({
      'android:maxSdkVersion': '32',
      'tools:replace': 'android:maxSdkVersion',
    });
    expect(perm(m, 'WRITE_EXTERNAL_STORAGE')[0].$['android:maxSdkVersion']).toBe('28');
    expect(perm(m, 'CAMERA')[0].$['android:maxSdkVersion']).toBeUndefined();
    expect(m.manifest.$['xmlns:tools']).toBe('http://schemas.android.com/tools');
  });

  it('does not add duplicates when run twice', () => {
    const m = capStoragePermissions(capStoragePermissions({ manifest: { $: {} } }));
    expect(perm(m, 'READ_EXTERNAL_STORAGE')).toHaveLength(1);
    expect(perm(m, 'WRITE_EXTERNAL_STORAGE')).toHaveLength(1);
  });
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { applyReleaseSigning } = require('../../plugins/withReleaseSigning');

// The signing section of the build.gradle that `expo prebuild` generates
const TEMPLATE = `
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            signingConfig signingConfigs.debug
            minifyEnabled enableMinifyInReleaseBuilds
        }
    }
`;

describe('withReleaseSigning', () => {
  it('adds a release signing config read from gradle properties', () => {
    const out = applyReleaseSigning(TEMPLATE);
    expect(out).toContain("if (project.hasProperty('ECODASH_RELEASE_STORE_FILE'))");
    expect(out).toContain('storeFile file(ECODASH_RELEASE_STORE_FILE)');
    expect(out).toContain('storePassword ECODASH_RELEASE_STORE_PASSWORD');
  });

  it('signs with the v1, v2 and v3 schemes', () => {
    const out = applyReleaseSigning(TEMPLATE);
    expect(out).toContain('enableV1Signing true');
    expect(out).toContain('enableV2Signing true');
    expect(out).toContain('enableV3Signing true');
  });

  it('signs release builds with it and leaves debug builds alone', () => {
    const out = applyReleaseSigning(TEMPLATE);
    const [debugType, releaseType] = out.split(/buildTypes\s*\{/)[1].split(/release\s*\{/);
    expect(debugType).toContain('signingConfig signingConfigs.debug');
    expect(releaseType).toContain("signingConfig signingConfigs.findByName('release')");
    expect(releaseType).not.toContain('signingConfigs.debug');
  });

  it('is idempotent', () => {
    const once = applyReleaseSigning(TEMPLATE);
    expect(applyReleaseSigning(once)).toBe(once);
  });

  it('fails loudly if the template changes shape', () => {
    expect(() => applyReleaseSigning('android { }')).toThrow(/expected signing layout/);
  });
});

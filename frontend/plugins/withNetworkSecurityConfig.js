// Blocks plain-HTTP traffic in release builds on every Android version.
// targetSdk 28+ already does that on Android 9 and later, but Android 7 and 8
// (minSdk is 24) still allow cleartext unless a network security config says
// otherwise. Debug builds keep cleartext, because the Metro dev server is HTTP:
// the debug source sets get their own copy of the same resource, which Gradle
// uses instead of the main one for those variants.
const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const RESOURCE = 'network_security_config';

const configXml = (cleartext) => `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="${cleartext}">
    <trust-anchors>
      <certificates src="system" />
    </trust-anchors>
  </base-config>
</network-security-config>
`;

// Source set -> whether that variant may use cleartext HTTP
const SOURCE_SETS = { main: false, debug: true, debugOptimized: true };

function writeConfigs(appSrcDir) {
  for (const [sourceSet, cleartext] of Object.entries(SOURCE_SETS)) {
    const dir = path.join(appSrcDir, sourceSet, 'res', 'xml');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${RESOURCE}.xml`), configXml(cleartext));
  }
}

function useNetworkSecurityConfig(manifest) {
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  app.$['android:networkSecurityConfig'] = `@xml/${RESOURCE}`;
  return manifest;
}

const withNetworkSecurityConfig = (config) => {
  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      writeConfigs(path.join(cfg.modRequest.platformProjectRoot, 'app', 'src'));
      return cfg;
    },
  ]);
  return withAndroidManifest(config, (cfg) => {
    cfg.modResults = useNetworkSecurityConfig(cfg.modResults);
    return cfg;
  });
};

module.exports = withNetworkSecurityConfig;
module.exports.configXml = configXml;
module.exports.writeConfigs = writeConfigs;
module.exports.useNetworkSecurityConfig = useNetworkSecurityConfig;

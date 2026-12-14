import fs from 'fs';
import os from 'os';
import path from 'path';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { writeConfigs, useNetworkSecurityConfig } = require('../../plugins/withNetworkSecurityConfig');

describe('withNetworkSecurityConfig', () => {
  let srcDir: string;
  beforeEach(() => {
    srcDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nsc-'));
  });
  afterEach(() => fs.rmSync(srcDir, { recursive: true, force: true }));

  const read = (sourceSet: string) =>
    fs.readFileSync(path.join(srcDir, sourceSet, 'res', 'xml', 'network_security_config.xml'), 'utf8');

  it('blocks cleartext HTTP in release builds', () => {
    writeConfigs(srcDir);
    expect(read('main')).toContain('cleartextTrafficPermitted="false"');
  });

  it('keeps cleartext for debug builds, which load JS from the HTTP dev server', () => {
    writeConfigs(srcDir);
    expect(read('debug')).toContain('cleartextTrafficPermitted="true"');
    expect(read('debugOptimized')).toContain('cleartextTrafficPermitted="true"');
  });

  it('points the application at the config', () => {
    const manifest = useNetworkSecurityConfig({
      manifest: { $: {}, application: [{ $: { 'android:name': '.MainApplication' } }] },
    });
    expect(manifest.manifest.application[0].$['android:networkSecurityConfig']).toBe('@xml/network_security_config');
  });
});

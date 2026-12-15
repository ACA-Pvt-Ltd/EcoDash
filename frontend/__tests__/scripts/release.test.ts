// eslint-disable-next-line @typescript-eslint/no-require-imports
const { bumpVersion, versionCodeFor, buildNotes, parseArgs, changedFiles, releaseDate } = require('../../scripts/release');

describe('release script helpers', () => {
  it('bumps patch by default, and minor/major on request', () => {
    expect(bumpVersion('2.0.0')).toBe('2.0.1');
    expect(bumpVersion('2.0.9', 'patch')).toBe('2.0.10');
    expect(bumpVersion('2.3.4', 'minor')).toBe('2.4.0');
    expect(bumpVersion('2.3.4', 'major')).toBe('3.0.0');
  });

  it('accepts an explicit version', () => {
    expect(bumpVersion('1.0.0', '2.0.0')).toBe('2.0.0');
  });

  it('rejects anything else', () => {
    expect(() => bumpVersion('2.0.0', 'huge')).toThrow(/Unknown bump/);
    expect(() => bumpVersion('2.0', 'patch')).toThrow(/not a version/);
  });

  it('derives a build code that keeps rising with the version', () => {
    expect(versionCodeFor('2.0.0')).toBe(20000);
    expect(versionCodeFor('2.0.1')).toBe(20001);
    expect(versionCodeFor('2.1.0')).toBe(20100);
    expect(versionCodeFor('3.0.0')).toBe(30000);
    expect(versionCodeFor('2.0.99')).toBeLessThan(versionCodeFor('2.1.0'));
  });

  it('refuses minor or patch numbers that would break the ordering', () => {
    expect(() => versionCodeFor('2.0.100')).toThrow(/below 100/);
    expect(() => versionCodeFor('2.100.0')).toThrow(/below 100/);
  });

  it('builds notes with the build details, intro and changes', () => {
    const notes = buildNotes({
      version: '2.0.1',
      versionCode: 20001,
      date: '2026-12-20',
      sha256: 'abc123',
      sizeMB: '110.7',
      intro: 'Bug fixes.\n',
      changes: ['Fix A', 'Fix B'],
    });
    expect(notes).toContain('**EcoDash 2.0.1** · build 20001 · 2026-12-20');
    expect(notes).toContain('`EcoDash-v2.0.1.apk` (110.7 MB)');
    expect(notes).toContain('SHA-256: `abc123`');
    expect(notes).toContain('Bug fixes.');
    expect(notes).toContain('### Changes\n\n- Fix A\n- Fix B');
  });

  it('leaves out the changes section when there are none', () => {
    const notes = buildNotes({ version: '2.0.0', versionCode: 20000, date: 'd', sha256: 's', sizeMB: '1', intro: '', changes: [] });
    expect(notes).not.toContain('### Changes');
  });

  it('reads the version or bump wherever it appears among the options', () => {
    expect(parseArgs(['2.0.0', '--dry-run']).bump).toBe('2.0.0');
    expect(parseArgs(['--no-changelog', 'minor']).bump).toBe('minor');
    expect(parseArgs([]).bump).toBeUndefined();
  });

  it('takes the value after --notes-file and sets flags', () => {
    expect(parseArgs(['--notes-file', 'notes.md', '2.0.0', '--no-publish'])).toMatchObject({
      bump: '2.0.0',
      notesFile: 'notes.md',
      noPublish: true,
      dryRun: false,
    });
  });

  it('rejects unknown options, a missing notes path and two versions', () => {
    expect(() => parseArgs(['--publish-now'])).toThrow(/Unknown option/);
    expect(() => parseArgs(['--notes-file'])).toThrow(/needs a path/);
    expect(() => parseArgs(['--notes-file', '--dry-run'])).toThrow(/needs a path/);
    expect(() => parseArgs(['patch', 'minor'])).toThrow(/Only one/);
  });

  it('reads changed paths from git status, including the first line', () => {
    const out = ' M frontend/app.json\n M frontend/package.json\n?? frontend/scripts/new.js\n';
    expect(changedFiles(out)).toEqual(['app.json', 'package.json', 'scripts/new.js']);
    expect(changedFiles('')).toEqual([]);
  });

  it('dates releases in Sri Lanka time', () => {
    // 21:50 UTC on the 14th is already 03:20 on the 15th in Colombo
    expect(releaseDate(new Date('2026-12-14T21:50:00Z'))).toBe('2026-12-15');
    expect(releaseDate(new Date('2026-12-14T18:29:00Z'))).toBe('2026-12-14');
    expect(releaseDate(new Date('2026-12-14T18:30:00Z'))).toBe('2026-12-15');
  });
});

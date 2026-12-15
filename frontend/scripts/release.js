#!/usr/bin/env node
// Builds a versioned release APK and publishes it as a GitHub release.
//
//   GH_RELEASE_USER=<github login> npm run release -- [patch|minor|major|X.Y.Z] [options]
//
//   (default patch)     2.0.0 -> 2.0.1; build code = major*10000 + minor*100 + patch
//   --notes-file <f>    text to put at the top of the release notes
//   --no-changelog      leave out the commit list (e.g. the first release)
//   --dry-run           check everything and print the version and notes; change nothing
//   --no-publish        bump, build and verify the APK into dist/, then stop (test it first)
//   --skip-build        reuse the APK already built by --no-publish; the version stays as is
//
// Steps: checks -> write version to app.json/package.json -> ./build-release.sh ->
// verify the APK's version and signer -> copy to dist/ -> commit "Release vX.Y.Z",
// tag vX.Y.Z, push main + tag -> gh release create with notes and the APK.
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const FRONTEND = path.resolve(__dirname, '..');
const APP_JSON = path.join(FRONTEND, 'app.json');
const BUILT_APK = path.join(FRONTEND, 'android/app/build/outputs/apk/release/app-release.apk');
const VERSION_FILES = ['app.json', 'package.json', 'package-lock.json'];
const MIN_ANDROID = 'Android 7.0 (API 24)';

// ---------- pure helpers (unit tested) ----------

function parseVersion(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(v).trim());
  if (!m) throw new Error(`"${v}" is not a version like 2.0.0`);
  return m.slice(1).map(Number);
}

function bumpVersion(current, bump = 'patch') {
  if (/^\d+\.\d+\.\d+$/.test(bump)) return bump;
  const [major, minor, patch] = parseVersion(current);
  if (bump === 'major') return `${major + 1}.0.0`;
  if (bump === 'minor') return `${major}.${minor + 1}.0`;
  if (bump === 'patch') return `${major}.${minor}.${patch + 1}`;
  throw new Error(`Unknown bump "${bump}" (use patch, minor, major or X.Y.Z)`);
}

function versionCodeFor(version) {
  const [major, minor, patch] = parseVersion(version);
  if (minor > 99 || patch > 99) {
    throw new Error(`${version}: minor and patch must stay below 100 for the build code to keep rising`);
  }
  return major * 10000 + minor * 100 + patch;
}

/** YYYY-MM-DD in Sri Lanka time (Asia/Colombo, UTC+5:30), whatever the machine's zone */
function releaseDate(when) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(when);
}

function buildNotes({ version, versionCode, date, sha256, sizeMB, intro, changes }) {
  const lines = [
    `**EcoDash ${version}** · build ${versionCode} · ${date}`,
    '',
    `- APK: \`EcoDash-v${version}.apk\` (${sizeMB} MB), for ${MIN_ANDROID} and later`,
    `- SHA-256: \`${sha256}\``,
  ];
  if (intro && intro.trim()) lines.push('', intro.trim());
  if (changes && changes.length) lines.push('', '### Changes', '', ...changes.map((c) => `- ${c}`));
  return lines.join('\n') + '\n';
}

const FLAGS = { '--dry-run': 'dryRun', '--no-publish': 'noPublish', '--skip-build': 'skipBuild', '--no-changelog': 'noChangelog' };

function parseArgs(argv) {
  const opts = { bump: undefined, notesFile: null, dryRun: false, noPublish: false, skipBuild: false, noChangelog: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--notes-file') {
      opts.notesFile = argv[++i];
      if (!opts.notesFile || opts.notesFile.startsWith('--')) throw new Error('--notes-file needs a path');
    } else if (FLAGS[a]) {
      opts[FLAGS[a]] = true;
    } else if (a.startsWith('--')) {
      throw new Error(`Unknown option ${a}`);
    } else if (opts.bump) {
      throw new Error(`Only one version or bump is allowed (got ${opts.bump} and ${a})`);
    } else {
      opts.bump = a;
    }
  }
  return opts;
}

/** Paths (relative to frontend/) from `git status --porcelain` output, which must not be trimmed */
function changedFiles(porcelain) {
  return porcelain
    .split('\n')
    .filter(Boolean)
    .map((line) => line.slice(3).replace(/^"|"$/g, '').replace(/^frontend\//, ''));
}

// ---------- shell helpers ----------

const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { cwd: FRONTEND, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim();
const git = (...args) => run('git', args);
const fail = (msg) => {
  console.error(`\n❌ ${msg}`);
  process.exit(1);
};

function buildTool(name) {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(os.homedir(), 'Library/Android/sdk');
  const dir = path.join(sdk, 'build-tools');
  const versions = fs.existsSync(dir) ? fs.readdirSync(dir).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) : [];
  const tool = versions.length && path.join(dir, versions[versions.length - 1], name);
  if (!tool || !fs.existsSync(tool)) fail(`Can't find ${name} in ${dir}; set ANDROID_HOME`);
  return tool;
}

function repoSlug() {
  const url = git('remote', 'get-url', 'origin');
  const m = /[:/]([^/:]+\/[^/]+?)(?:\.git)?$/.exec(url);
  if (!m) fail(`Can't work out the GitHub repo from origin (${url})`);
  return m[1];
}

function ghEnv() {
  const user = process.env.GH_RELEASE_USER;
  if (!user) fail('Set GH_RELEASE_USER to a GitHub account with push access (logged in with `gh auth login`)');
  let token;
  try {
    token = run('gh', ['auth', 'token', '-u', user]);
  } catch {
    fail(`gh has no login for ${user}; run \`gh auth login\` for that account`);
  }
  return { ...process.env, GH_TOKEN: token };
}

// ---------- main ----------

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    fail(e.message);
  }
  const { bump, notesFile, dryRun, noPublish, skipBuild, noChangelog } = opts;

  const appJson = JSON.parse(fs.readFileSync(APP_JSON, 'utf8'));
  const current = appJson.expo.version;
  const version = skipBuild && !bump ? current : bumpVersion(current, bump || 'patch');
  const versionCode = versionCodeFor(version);
  const tag = `v${version}`;
  const slug = repoSlug();

  // --- checks, before anything changes ---
  if (git('rev-parse', '--abbrev-ref', 'HEAD') !== 'main') fail('Releases are made from main');
  const dirty = changedFiles(
    execFileSync('git', ['status', '--porcelain', '--', '.'], { cwd: FRONTEND, encoding: 'utf8' })
  );
  const allowedDirty = skipBuild ? VERSION_FILES : [];
  const blocking = dirty.filter((f) => !allowedDirty.includes(f));
  if (blocking.length) fail(`Commit or stash these first:\n  ${blocking.join('\n  ')}`);
  git('fetch', 'origin', 'main', '--tags');
  if (git('rev-list', '--count', 'main..origin/main') !== '0') fail('main is behind origin/main; pull first');
  if (git('tag', '-l', tag)) fail(`Tag ${tag} already exists`);
  if (skipBuild && version !== current) fail(`--skip-build releases the version already in app.json (${current})`);
  const env = dryRun || noPublish ? process.env : ghEnv();
  if (!dryRun && !noPublish) {
    const canPush = run('gh', ['api', `repos/${slug}`, '--jq', '.permissions.push'], { env });
    if (canPush !== 'true') fail(`${process.env.GH_RELEASE_USER} can't push to ${slug}`);
  }

  let previousTag = '';
  try {
    previousTag = git('describe', '--tags', '--abbrev=0', '--match', 'v*', 'HEAD');
  } catch {
    // first release
  }
  const changes = noChangelog
    ? []
    : git('log', '--no-merges', '--format=%s', ...(previousTag ? [`${previousTag}..HEAD`] : []), '--', '.')
        .split('\n')
        .filter((s) => s && !/^Release v\d/.test(s));
  const intro = notesFile ? fs.readFileSync(path.resolve(process.env.INIT_CWD || process.cwd(), notesFile), 'utf8') : '';

  console.log(`📦 EcoDash ${current} -> ${version} (build ${versionCode}), tag ${tag}, repo ${slug}`);
  console.log(`   changes since ${previousTag || 'the beginning'}: ${noChangelog ? 'not listed' : changes.length}`);
  if (dryRun) {
    console.log('\n--- release notes preview ---\n');
    console.log(buildNotes({ version, versionCode, date: '<date>', sha256: '<sha256>', sizeMB: '<size>', intro, changes }));
    return;
  }

  // --- version + build ---
  appJson.expo.version = version;
  appJson.expo.android = { ...appJson.expo.android, versionCode };
  appJson.expo.ios = { ...appJson.expo.ios, buildNumber: String(versionCode) };
  fs.writeFileSync(APP_JSON, JSON.stringify(appJson, null, 2) + '\n');
  run('npm', ['version', version, '--no-git-tag-version', '--allow-same-version']);

  if (!skipBuild) {
    console.log('🔨 Building (./build-release.sh)...');
    try {
      execFileSync('./build-release.sh', { cwd: FRONTEND, stdio: 'inherit' });
    } catch {
      git('checkout', '--', ...VERSION_FILES);
      fail('Build failed; version files restored');
    }
  }

  // --- verify the APK ---
  if (!fs.existsSync(BUILT_APK)) fail(`No APK at ${BUILT_APK}`);
  const badging = run(buildTool('aapt2'), ['dump', 'badging', BUILT_APK]).split('\n')[0];
  if (!badging.includes(`versionCode='${versionCode}'`) || !badging.includes(`versionName='${version}'`)) {
    fail(`The APK is not ${version} (build ${versionCode}): ${badging}`);
  }
  const certs = run(buildTool('apksigner'), ['verify', '--print-certs', BUILT_APK]);
  if (/CN=Android Debug/.test(certs)) fail('The APK is signed with the debug key');

  const distDir = path.join(FRONTEND, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  const asset = path.join(distDir, `EcoDash-${tag}.apk`);
  fs.copyFileSync(BUILT_APK, asset);
  const bytes = fs.readFileSync(asset);
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  const sizeMB = (bytes.length / 1024 / 1024).toFixed(1);
  console.log(`✅ ${path.relative(FRONTEND, asset)} (${sizeMB} MB) sha256 ${sha256}`);

  if (noPublish) {
    console.log(`\nNot published. Install and test it, then publish this same APK with:\n  GH_RELEASE_USER=<login> npm run release -- --skip-build${notesFile ? ` --notes-file ${notesFile}` : ''}${noChangelog ? ' --no-changelog' : ''}`);
    return;
  }

  // --- commit, tag, push ---
  git('add', '--', ...VERSION_FILES);
  git('commit', '-m', `Release ${tag} (build ${versionCode})`, '--', ...VERSION_FILES);
  git('tag', '-a', tag, '-m', `EcoDash ${version} (build ${versionCode})`);
  execFileSync('git', ['push', 'origin', 'main', tag], { cwd: FRONTEND, stdio: 'inherit' });

  // --- GitHub release ---
  const notesPath = path.join(os.tmpdir(), `ecodash-${tag}-notes.md`);
  const date = releaseDate(new Date());
  fs.writeFileSync(notesPath, buildNotes({ version, versionCode, date, sha256, sizeMB, intro, changes }));
  const ghArgs = ['release', 'create', tag, asset, '-R', slug, '--title', `EcoDash ${version}`, '--notes-file', notesPath, '--latest'];
  try {
    const url = run('gh', ghArgs, { env });
    console.log(`\n🎉 Released ${tag}: ${url}`);
  } catch (e) {
    console.error(String(e.stderr || e.message));
    fail(`Tag ${tag} is pushed but the GitHub release failed. Retry with:\n  GH_TOKEN=$(gh auth token -u $GH_RELEASE_USER) gh ${ghArgs.map((a) => (/\s/.test(a) ? JSON.stringify(a) : a)).join(' ')}`);
  }
}

if (require.main === module) main();

module.exports = { bumpVersion, versionCodeFor, buildNotes, parseVersion, parseArgs, changedFiles, releaseDate };

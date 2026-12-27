// Opens a finished .snplg and refuses it unless everything the tablet needs is inside.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [archive, projectRoot] = process.argv.slice(2).map((p) => resolve(p));
const list = (zip) => execFileSync('unzip', ['-Z1', zip], { maxBuffer: 1 << 26 }).toString().split('\n').filter(Boolean);
const problems = [];
const need = (ok, message) => ok || problems.push(message);

const source = JSON.parse(readFileSync(join(projectRoot, 'PluginConfig.json'), 'utf8'));
const appName = JSON.parse(readFileSync(join(projectRoot, 'app.json'), 'utf8')).name;
const sdkWanted = JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf8')).dependencies['sn-plugin-lib'];
const sdkInstalled = JSON.parse(readFileSync(join(projectRoot, 'node_modules/sn-plugin-lib/package.json'), 'utf8')).version;
const entries = list(archive);
const dir = mkdtempSync(join(tmpdir(), 'snplg-'));
try {
  execFileSync('unzip', ['-qo', archive, '-d', dir]);
  const has = (name) => entries.includes(name);

  need(has('PluginConfig.json'), 'PluginConfig.json is missing');
  const config = JSON.parse(readFileSync(join(dir, 'PluginConfig.json'), 'utf8'));
  need(config.pluginID === source.pluginID && /^[a-z0-9]{16}$/.test(config.pluginID), 'pluginID changed or malformed');
  need(config.pluginKey === appName, `pluginKey "${config.pluginKey}" must match app.json name "${appName}"`);
  need(/^[1-9]\d*$/.test(config.versionCode), 'versionCode must be a whole number in a string');
  // The official script drops permissions, and nobody should get one that the source does not ask for.
  const permissions = (c) => [...(c['uses-permissions'] ?? [])].sort().join(', ');
  need(permissions(config) === permissions(source) && permissions(source).includes('FILE:WRITE'), `the permissions are "${permissions(config)}" and not "${permissions(source)}"`);
  need(config.iconPath && has(config.iconPath.replace(/^\//, '')), 'the plugin icon is missing');

  for (const face of ['regular', 'bold', 'italic', 'bolditalic']) {
    need(entries.some((e) => e.endsWith(`archivonarrow${face}.ttf`)), `the ${face} font is missing`);
  }

  const bundle = `${appName}.bundle`;
  need(has(bundle), `${bundle} is missing`);
  if (has(bundle)) {
    const js = readFileSync(join(dir, bundle), 'utf8');
    need(js.length > 100_000, 'the JavaScript bundle is suspiciously small');
    need(js.includes(appName) && js.includes('InkCrossNative'), 'the bundle does not contain our code');
    // The tablet runs Hermes, which refuses some JavaScript that Node accepts, such as the v flag on regular expressions.
    const system = { linux: 'linux64-bin', darwin: 'osx-bin', win32: 'win64-bin' }[process.platform];
    const hermes = join(projectRoot, 'node_modules/react-native/sdks/hermesc', system, 'hermesc');
    const compiled = spawnSync(hermes, ['-w', '-O0', '-emit-binary', '-out', join(dir, 'check.hbc'), join(dir, bundle)], { maxBuffer: 1 << 26 });
    need(compiled.status === 0, `Hermes cannot read the bundle: ${compiled.error ?? compiled.stderr?.toString().slice(0, 1500)}`);
  }
  need(sdkInstalled === sdkWanted, `sn-plugin-lib ${sdkInstalled} is installed but ${sdkWanted} is pinned`);

  const wantPackage = 'com.inkcross.host.InkCrossNativePackage';
  need(config.nativeCodePackage === '/app.npk' && has('app.npk'), 'the native package app.npk is missing');
  need(config.reactPackages?.includes(wantPackage), `reactPackages does not list ${wantPackage}`);
  if (has('app.npk')) {
    const dex = list(join(dir, 'app.npk')).filter((e) => /^classes\d*\.dex$/.test(e));
    const inDex = dex.some((d) =>
      execFileSync('unzip', ['-p', join(dir, 'app.npk'), d], { maxBuffer: 1 << 28 }).includes('Lcom/inkcross/host/InkCrossNativeModule;'),
    );
    need(inDex, 'app.npk does not contain InkCrossNativeModule');
  }

  if (problems.length === 0) {
    console.log(`\n${config.name} ${config.versionName} (versionCode ${config.versionCode}), sn-plugin-lib ${sdkInstalled}`);
    console.log(entries.filter((e) => !e.endsWith('/')).map((e) => `  ${String(statSync(join(dir, e)).size).padStart(9)}  ${e}`).join('\n'));
    console.log(`Package verified: ${archive} (${(statSync(archive).size / 1e6).toFixed(1)} MB)`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
if (problems.length) {
  console.error(`Package REJECTED: ${archive}\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  process.exit(1);
}

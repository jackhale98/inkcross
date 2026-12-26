// `npm run build:spike`: builds apps/<name>/build/outputs/*.snplg, or fails loudly.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = process.argv[2];
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps', app ?? '');
if (!app || !existsSync(join(dir, 'buildPlugin.sh'))) {
  console.error('Usage: node tools/build-plugin.mjs <app folder under apps/>');
  process.exit(2);
}

const firstDir = (list) => list.find((p) => p && existsSync(p));
const env = { ...process.env };
env.ANDROID_HOME = firstDir([
  env.ANDROID_HOME,
  env.ANDROID_SDK_ROOT,
  join(homedir(), 'Library/Android/sdk'),
  join(homedir(), 'Android/Sdk'),
  '/opt/android-sdk',
]);
if (!env.ANDROID_HOME) {
  console.error('Android SDK not found. Install platform 35 and build tools 35.0.0, then set ANDROID_HOME.');
  process.exit(1);
}
const jdk17 = firstDir([env.JAVA_HOME, '/usr/lib/jvm/java-17-openjdk-amd64']);
if (jdk17) env.JAVA_HOME = jdk17;

const result = spawnSync('bash', ['buildPlugin.sh', dir], { cwd: dir, env, stdio: 'inherit' });
process.exit(result.status ?? 1);

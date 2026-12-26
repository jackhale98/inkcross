// Finds the Android SDK and JDK 17, wherever this computer keeps them.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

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

export { env };

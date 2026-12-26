// `npm run check:native`: the Kotlin page renderer, on real Android drawing code, without a tablet.
// Separate from `npm run check` because it needs the Android SDK and a first download of about 150 MB.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './android-env.mjs';

const app = process.argv[2];
const extra = process.argv.slice(3); // for example -Dinkcross.pages=/folder/of/page/json
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps', app, 'android');
const result = spawnSync('./gradlew', [':app:testDebugUnitTest', '--console=plain', '-q', ...extra], { cwd: dir, env, stdio: 'inherit' });
console.log(result.status === 0 ? 'pass  Kotlin page renderer' : 'FAIL  Kotlin page renderer');
process.exit(result.status ?? 1);

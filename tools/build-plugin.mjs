// `npm run build:app` and `npm run build:spike`: builds apps/<name>/build/outputs/*.snplg, or fails loudly.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './android-env.mjs';

const app = process.argv[2];
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps', app ?? '');
if (!app || !existsSync(join(dir, 'buildPlugin.sh'))) {
  console.error('Usage: node tools/build-plugin.mjs <app folder under apps/>');
  process.exit(2);
}

const result = spawnSync('bash', ['buildPlugin.sh', dir], { cwd: dir, env, stdio: 'inherit' });
process.exit(result.status ?? 1);

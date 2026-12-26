// Raises versionCode. The tablet only upgrades a plugin when it increases.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps', process.argv[2] ?? '', 'PluginConfig.json');
const config = JSON.parse(readFileSync(file, 'utf8'));
config.versionCode = String(Number(config.versionCode) + 1);
writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
console.log(`versionCode is now ${config.versionCode}`);

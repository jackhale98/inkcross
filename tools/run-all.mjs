// Runs every package's checks side by side: `npm run check`. With --install, `npm run setup`.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const packages = ['packages/core', 'tools', 'apps/spike', 'apps/supernote', 'apps/pwa'].filter((p) =>
  existsSync(join(root, p, 'package.json')),
);

function run(label, command, args, cwd) {
  return new Promise((resolve) => {
    const started = Date.now();
    let output = '';
    const child = spawn(command, args, { cwd, env: { ...process.env, CI: '1' } });
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    child.on('error', (e) => resolve({ label, ok: false, output: String(e), ms: Date.now() - started }));
    child.on('close', (code) => resolve({ label, ok: code === 0, output, ms: Date.now() - started }));
  });
}

const jobs = [];
if (process.argv.includes('--install')) {
  for (const p of packages) jobs.push(run(`${p}: npm ci`, 'npm', ['ci', '--no-audit', '--no-fund'], join(root, p)));
} else {
  jobs.push(run('docs: CLAUDE.md matches PLAN.md', 'node', ['tools/check-docs.mjs'], root));
  for (const p of packages) {
    const scripts = JSON.parse(readFileSync(join(root, p, 'package.json'), 'utf8')).scripts ?? {};
    for (const s of ['typecheck', 'lint', 'test']) {
      if (scripts[s]) jobs.push(run(`${p}: ${s}`, 'npm', ['run', '--silent', s], join(root, p)));
    }
  }
}

const results = await Promise.all(jobs);
for (const r of results) {
  console.log(`${r.ok ? 'pass' : 'FAIL'}  ${r.label}  (${(r.ms / 1000).toFixed(1)} s)`);
  if (!r.ok) console.log(r.output.trim().split('\n').map((l) => `      ${l}`).join('\n'));
}
if (results.some((r) => !r.ok)) process.exit(1);

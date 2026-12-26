// CLAUDE.md carries copies of two parts of PLAN.md. This fails when they drift apart.
// `node tools/check-docs.mjs --write` copies them across again.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const plan = readFileSync(join(root, 'PLAN.md'), 'utf8');
const file = join(root, 'CLAUDE.md');
let claude = readFileSync(file, 'utf8');

function between(text, start, end, what) {
  const a = text.indexOf(start);
  const b = text.indexOf(end, a + start.length);
  if (a < 0 || b < 0) throw new Error(`cannot find ${what}`);
  return text.slice(a + start.length, b).trim();
}

const copies = {
  rules: between(plan, '**For Claude Code: working rules**\n', '\nCopy these rules', 'the working rules in PLAN.md'),
  facts: between(plan, '## 3. What we know, and how well\n', '\n---', 'section 3 of PLAN.md'),
};

let stale = false;
for (const [name, text] of Object.entries(copies)) {
  const open = `<!-- copy:${name} -->\n`;
  const close = `\n<!-- /copy:${name} -->`;
  if (between(claude, open, close, `the "${name}" copy in CLAUDE.md`) === text) continue;
  stale = true;
  const a = claude.indexOf(open) + open.length;
  claude = claude.slice(0, a) + text + claude.slice(claude.indexOf(close, a));
}
if (stale && process.argv.includes('--write')) {
  writeFileSync(file, claude);
  console.log('CLAUDE.md updated from PLAN.md');
} else if (stale) {
  console.error('CLAUDE.md is out of date. Run: node tools/check-docs.mjs --write');
  process.exit(1);
}

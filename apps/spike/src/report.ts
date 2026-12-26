import {FileUtils} from 'sn-plugin-lib';

import {errorText, withTimeout} from './host';
import {nativeModule} from './native';

export interface Step {
  probe: string;
  name: string;
  /** Milliseconds since the test started. */
  at: number;
  ms: number;
  ok: boolean;
  value?: unknown;
  error?: string;
}

/** What the owner sends back. Nothing here identifies the tablet or names any other note. */
export interface Report {
  kind: 'inkcross-spike';
  schema: 1;
  plugin: string;
  startedAt: string;
  notePath?: string;
  reportPath: string;
  steps: Step[];
  /** Geometry of what was printed, so the strokes can be replayed off the device. */
  page?: unknown;
  marksShown: boolean;
  checks: unknown[];
  penLog: unknown[];
  answers: Record<string, string>;
}

let current: Report | null = null;
let startedMs = 0;
let progress: (step: Step) => void = () => undefined;
let changed: () => void = () => undefined;

export function report(): Report | null {
  return current;
}

export function onStep(listener: (step: Step) => void): void {
  progress = listener;
}

/** The view may stay loaded while hidden, so it has to be told when there is something new to show. */
export function onChange(listener: () => void): void {
  changed = listener;
}

export function tellView(): void {
  changed();
}

export function beginReport(root: string, plugin: string): Report {
  const now = new Date();
  startedMs = now.getTime();
  current = {
    kind: 'inkcross-spike',
    schema: 1,
    plugin,
    startedAt: now.toISOString(),
    reportPath: `${root}/Document/Crosswords/Debug/spike-${stamp(now)}.json`,
    steps: [],
    marksShown: false,
    checks: [],
    penLog: [],
    answers: {},
  };
  return current;
}

/** 2026-12-26-1530, in the tablet's own time. */
export function stamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

/** Runs one probe. A failure is a result: it is written down and the test carries on. */
export async function step<T>(
  probe: string,
  name: string,
  timeoutMs: number,
  run: () => Promise<T>,
  summarize: (value: T) => unknown = v => v,
): Promise<T | undefined> {
  const from = Date.now();
  const entry: Step = {probe, name, at: from - startedMs, ms: 0, ok: false};
  let value: T | undefined;
  try {
    value = await withTimeout(name, timeoutMs, run);
    entry.value = summarize(value);
    entry.ok = true;
  } catch (e) {
    value = undefined;
    entry.error = errorText(e);
  }
  entry.ms = Date.now() - from;
  current?.steps.push(entry);
  progress(entry);
  return value;
}

export function note(probe: string, name: string, value: unknown): void {
  const entry: Step = {probe, name, at: Date.now() - startedMs, ms: 0, ok: true, value};
  current?.steps.push(entry);
}

let privateDir = '';

/** The private copy lets a Check find its test after the plugin has been restarted. */
export function setPrivateDir(dir: string): void {
  privateDir = dir;
}

const privateCopy = () => `${privateDir}/current-test.json`;

export async function saveReport(): Promise<boolean> {
  if (!current) {
    return false;
  }
  const text = JSON.stringify(current);
  let shared = false;
  if (privateDir) {
    try {
      await withTimeout('private save', 10000, () => nativeModule().writeText(privateCopy(), text));
    } catch {
      // The shared copy below is the one that matters.
    }
  }
  try {
    await withTimeout('shared save', 10000, () => nativeModule().writeText(current!.reportPath, text));
    shared = true;
  } catch (e) {
    current.steps.push({
      probe: 'files',
      name: 'direct write to Document',
      at: Date.now() - startedMs,
      ms: 0,
      ok: false,
      error: errorText(e),
    });
    shared = await copyThroughSdk();
  }
  return shared;
}

/** If the host will not let our own code write to Document, its file API may still copy there. */
async function copyThroughSdk(): Promise<boolean> {
  try {
    const target = current!.reportPath;
    await withTimeout('private save', 10000, () => nativeModule().writeText(privateCopy(), JSON.stringify(current)));
    await withTimeout('make folder', 5000, () => FileUtils.makeDir(target.slice(0, target.lastIndexOf('/'))));
    return await withTimeout('copy to Document', 10000, () => FileUtils.copyFile(privateCopy(), target));
  } catch {
    return false;
  }
}

export async function restoreReport(): Promise<Report | null> {
  if (current || !privateDir) {
    return current;
  }
  try {
    const text = await withTimeout('restore', 5000, () => nativeModule().readText(privateCopy()));
    const saved = text ? (JSON.parse(text) as Report) : null;
    if (saved?.kind === 'inkcross-spike' && saved.schema === 1 && !current) {
      current = saved;
      startedMs = Date.parse(saved.startedAt);
    }
  } catch {
    // No earlier test, or it cannot be read. Starting again is always possible.
  }
  return current;
}

export function resetForTests(): void {
  current = null;
  privateDir = '';
}

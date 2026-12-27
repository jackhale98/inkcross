import {errorText, withTimeout} from './errors';
import {nativeModule} from './native';

/**
 * Some calls can make the tablet close the whole plugin, and no `catch` of ours sees it. So a line goes
 * into the plugin's private folder before and after every step. A step that began and never ended is the
 * one that was running. Steps are named by what they do, never by a puzzle's or a note's name.
 */
const KEEP = 60000;

let file = '';
let ready: Promise<void> | null = null;
let stopped: string[] = [];

/** The steps that were running the last time the plugin stopped, if this version did it. */
export function unfinished(text: string, version: string): string[] {
  const start = text.lastIndexOf('\n= ') + 1;
  const lines = text.slice(start).split('\n');
  if (lines[0]?.split(' ')[1] !== version) {
    return [];
  }
  const running = new Set<string>();
  for (const line of lines) {
    if (line.startsWith('> ')) {
      running.add(line.slice(2));
    } else if (/^[<!] /.test(line)) {
      running.delete(line.slice(2).split(' | ')[0]!);
    }
  }
  return [...running];
}

async function write(line: string): Promise<void> {
  if (!file) {
    return;
  }
  try {
    await nativeModule().appendText(file, `${line}\n`);
  } catch {
    // The work matters more than its log.
  }
}

/** Safe to call often: only the first call does anything. */
export function openLog(dir: string, version: string): Promise<void> {
  ready ??= (async () => {
    const path = `${dir}/log.txt`;
    const earlier = (await nativeModule().readText(path).catch(() => null)) ?? '';
    // The tablet may rightly end the plugin while another note opens, or while it asks for permission.
    stopped = unfinished(`\n${earlier}`, version).filter(s => !/^(open the note|close|permission)/.test(s));
    if (earlier.length > KEEP * 2) {
      await nativeModule().writeText(path, earlier.slice(-KEEP)).catch(() => 0);
    }
    file = path;
    await write(`= ${version} ${new Date().toISOString()}`);
  })();
  return ready;
}

/** What the tablet was doing when it last closed the plugin by itself. */
export const stoppedDuring = (): string[] => stopped;

export const note = (line: string): Promise<void> => write(`- ${line}`);

export async function readLog(): Promise<string> {
  return ((file && (await nativeModule().readText(file).catch(() => ''))) || '').slice(-KEEP);
}

/** Runs one call to the tablet, with a time limit and a line before and after. */
export async function step<T>(name: string, ms: number, run: () => Promise<T>): Promise<T> {
  await write(`> ${name}`);
  const start = Date.now();
  try {
    const value = await withTimeout(name, ms, run);
    await write(`< ${name} | ${Date.now() - start} ms`);
    return value;
  } catch (e) {
    await write(`! ${name} | ${Date.now() - start} ms, ${errorText(e).slice(0, 300)}`);
    throw e;
  }
}

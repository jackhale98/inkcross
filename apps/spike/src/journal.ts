import {withTimeout} from './host';
import {nativeModule} from './native';

/**
 * Some calls can make the tablet close the whole plugin, and no `catch` of ours sees it. So a line goes
 * into the plugin's private folder before and after every step. A step that began and never ended is the
 * one that was running, and the next test leaves it out.
 */
const KEEP = 20000;

let file = '';
let ready: Promise<void> | null = null;
let earlier = '';
let fatal = new Set<string>();

/** The steps that were running when the plugin last stopped, for each time it was loaded. */
export function unfinished(text: string, version: string): string[] {
  const found = new Set<string>();
  let running = new Set<string>();
  let same = false;
  const close = () => {
    if (same) {
      running.forEach(k => found.add(k));
    }
    running = new Set();
  };
  for (const line of text.split('\n')) {
    const rest = line.slice(2);
    if (line.startsWith('= ')) {
      close();
      // Another version may have mended the step, so its history does not count.
      same = rest.split(' ')[0] === version;
    } else if (line.startsWith('> ')) {
      running.add(rest);
    } else if (line.startsWith('< ')) {
      running.delete(rest);
    }
  }
  close();
  return [...found];
}

async function write(line: string): Promise<void> {
  if (!file) {
    return;
  }
  try {
    await withTimeout('journal', 3000, () => nativeModule().appendText(file, `${line}\n`));
  } catch {
    // The test matters more than its journal.
  }
}

/** Reads what earlier loads left behind. Safe to call often: only the first call does anything. */
export function openJournal(dir: string, version: string): Promise<void> {
  ready ??= (async () => {
    const path = `${dir}/journal-${version}.txt`;
    try {
      earlier = (await withTimeout('journal', 5000, () => nativeModule().readText(path))) ?? '';
    } catch {
      earlier = '';
    }
    fatal = new Set(unfinished(earlier, version));
    file = path;
    await write(`= ${version} ${new Date().toISOString()}`);
  })();
  return ready;
}

/** The plugin may rightly end here: the owner is being asked something, or our note is taking its place. */
const mayEndHere = (key: string) => /permission |message box|openFile/.test(key);

export const stoppedHere = (key: string): boolean => fatal.has(key) && !mayEndHere(key);

/** What to tell the owner, and what to leave out next. */
export const stoppedSteps = (): string[] => [...fatal].filter(k => !mayEndHere(k));

export const earlierRuns = (): string => earlier.slice(-KEEP);

export const begins = (key: string): Promise<void> => write(`> ${key}`);
export const ends = (key: string): Promise<void> => write(`< ${key}`);

import {nativeModule} from './native';

export class HostError extends Error {
  constructor(readonly code: number | string, message: string) {
    super(message);
    this.name = 'HostError';
  }
}

/** The SDK answers `{success, result, error}` from most calls and a bare value from a few. */
export function unwrap<T>(answer: unknown): T {
  if (answer === null || answer === undefined) {
    throw new HostError('no-answer', 'The tablet gave no answer.');
  }
  if (typeof answer === 'object' && 'success' in answer) {
    const r = answer as {success: boolean; result?: unknown; error?: {code?: number; message?: string} | null};
    if (!r.success) {
      throw new HostError(r.error?.code ?? 'unknown', r.error?.message ?? 'The tablet refused without a reason.');
    }
    return r.result as T;
  }
  return answer as T;
}

/**
 * Gives up after `ms`. The wait is native, because JavaScript timers are reported to stall while the
 * plugin view is closed.
 */
export async function withTimeout<T>(what: string, ms: number, run: () => Promise<T>): Promise<T> {
  let late: Promise<never>;
  try {
    late = nativeModule()
      .delay(ms)
      .then(() => {
        throw new HostError('timeout', `${what} did not finish in ${ms} ms.`);
      });
  } catch {
    late = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new HostError('timeout', `${what} did not finish in ${ms} ms.`)), ms),
    );
  }
  // Whichever loses the race must not surface later as an unhandled rejection.
  late.catch(() => undefined);
  const work = run();
  work.catch(() => undefined);
  return Promise.race([work, late]);
}

export function errorText(e: unknown): string {
  if (e instanceof HostError) {
    return `[${e.code}] ${e.message}`;
  }
  if (e && typeof e === 'object') {
    const x = e as {code?: unknown; message?: unknown};
    const message = x.message === undefined ? JSON.stringify(e) : String(x.message);
    return x.code === undefined ? message : `[${String(x.code)}] ${message}`;
  }
  return String(e);
}

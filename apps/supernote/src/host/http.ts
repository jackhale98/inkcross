import {base64Decode, SourceError, type HttpClient, type SourceErrorCode} from '@inkcross/core';

import {HostError} from './errors';
import {step} from './log';
import {nativeModule} from './native';

/** Says honestly who is asking. Never a browser's name. */
const USER_AGENT = 'InkCross/0.1 (personal crossword app)';
/** For making the connection and for each wait after that. The Kotlin side also ends a download that takes three times as long. */
const LIMIT = 15000;
const MAX_BYTES = 5 * 1024 * 1024;

/** The Kotlin module names the exception it met. */
function reason(e: unknown): SourceError {
  const code = String((e as {code?: unknown} | null)?.code ?? '');
  const is = (c: SourceErrorCode, text?: string) => new SourceError(c, text);
  if (/Timeout/i.test(code) || (e instanceof HostError && e.code === 'timeout')) {
    return is('timeout');
  }
  if (/^SSL(Handshake|PeerUnverified)|Certificate/.test(code)) {
    return is('site-down', 'The tablet could not make a safe connection to the site. Check that its date and time are right.');
  }
  if (code === 'IllegalArgumentException') {
    return is('too-large');
  }
  // Everything else is a connection that was not there or did not last.
  return is('offline');
}

let count = 0;

export const tabletHttp: HttpClient = {
  async get({url, headers = {}, maxBytes = MAX_BYTES}) {
    try {
      // Two can run at once, so each has a name of its own in the log. The address stays out of it.
      const r = await step(`download ${++count}`, LIMIT * 4, () => nativeModule().download(url, {'User-Agent': USER_AGENT, ...headers}, LIMIT, maxBytes));
      return {status: r.status, finalUrl: r.finalUrl, headers: r.headers, bytes: base64Decode(r.base64)};
    } catch (e) {
      throw reason(e);
    }
  },
};

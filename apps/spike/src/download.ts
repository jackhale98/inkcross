import {sha256Hex} from '@inkcross/core';

import {HostError} from './host';
import {nativeModule} from './native';
import {step} from './report';

/** A small, fixed, public file: a package on the npm registry, whose files never change. */
export const DOWNLOAD = {
  url: 'https://registry.npmjs.org/kleur/-/kleur-4.1.5.tgz',
  bytes: 6153,
  sha256: '0d99562acf82fca4afce2a57b687289a524ac6755dcaf1fdf82a147473091469',
};

export const USER_AGENT = 'InkCross/0.1 (personal crossword app)';

function xhrBytes(url: string, timeoutMs: number): Promise<{status: number; bytes: Uint8Array}> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url);
    xhr.responseType = 'arraybuffer';
    xhr.timeout = timeoutMs;
    xhr.setRequestHeader('User-Agent', USER_AGENT);
    xhr.onload = () => resolve({status: xhr.status, bytes: new Uint8Array(xhr.response as ArrayBuffer)});
    xhr.onerror = () => reject(new HostError('offline', 'The request failed. Wi-Fi may be off.'));
    xhr.ontimeout = () => reject(new HostError('timeout', 'The site did not answer in time.'));
    xhr.send();
  });
}

/** S9. Returns true when at least one route delivered every byte. */
export async function probeDownload(): Promise<boolean> {
  const viaJs = await step('S9', 'download with XMLHttpRequest', 25000, async () => {
    const r = await xhrBytes(DOWNLOAD.url, 20000);
    const sha256 = sha256Hex(r.bytes);
    return {status: r.status, size: r.bytes.length, sha256, intact: sha256 === DOWNLOAD.sha256};
  });
  const viaKotlin = await step('S9', 'download with Kotlin', 25000, async () => {
    const r = await nativeModule().download(DOWNLOAD.url, {'User-Agent': USER_AGENT}, 20000, 5000000);
    return {status: r.status, size: r.size, sha256: r.sha256, intact: r.sha256 === DOWNLOAD.sha256};
  });
  return viaJs?.intact === true || viaKotlin?.intact === true;
}

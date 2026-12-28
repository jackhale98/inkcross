import { datedUrlSource, pageLinkSource, singleLink } from './builders';
import { DATE_PARTS, fillDate, hasDate } from './days';
import type { PuzzleSource, SourceInfo } from './types';
import { parseAddress } from './url';

/** A source the owner typed in. */
export interface OwnSource {
  id: string;
  /** With "{yyyy}" and so on, or the address of a page or a feed. */
  address: string;
}

export const OWN_LIMIT = 5;

export type AddressKind = 'puzzle' | 'dated' | 'page';

/** What an address is good for, or why it cannot be used. */
export function lookAt(address: string): { kind: AddressKind } | { problem: string } {
  const unknown = /\{(\w*)\}?/g;
  for (let m = unknown.exec(address); m; m = unknown.exec(address)) {
    if (!m[0].endsWith('}') || !(DATE_PARTS as readonly string[]).includes(m[1]!)) return { problem: `InkCross does not know ${m[0]}. Use {yyyy} or {yy}, {MM} and {dd}.` };
  }
  if (/^http:/i.test(address)) return { problem: 'The address has to begin with https://. The tablet does not allow http://.' };
  const real = parseAddress(fillDate(address, '2026-12-27'));
  // Where the puzzle comes from must not depend on the date.
  if (!real || address.slice(8).split('/')[0]!.includes('{')) return { problem: 'This is not a complete web address.' };
  if (/\{/.test(address)) return hasDate(address) ? { kind: 'dated' } : { problem: 'An address with a date in it needs at least a month and a day, such as {MM} and {dd}.' };
  return { kind: /\.(i?puz|zip)$/i.test(real.path) ? 'puzzle' : 'page' };
}

export function ownSource(own: OwnSource): PuzzleSource | null {
  const what = lookAt(own.address);
  if ('problem' in what) return null;
  const { host, origin } = parseAddress(fillDate(own.address, '2026-12-27'))!;
  const info: SourceInfo = {
    id: own.id,
    name: host.replace(/^www\./, ''),
    homepage: `${origin}/`,
    about: 'Added by you.',
    kind: 'regular',
    hosting: 'user',
    enabledByDefault: false,
  };
  switch (what.kind) {
    case 'puzzle':
      return singleLink(info, own.address);
    case 'dated':
      return datedUrlSource({ info, urlTemplate: own.address });
    case 'page':
      return pageLinkSource({ info, page: n => (n === 1 ? own.address : undefined), match: /\.(i?puz|zip)$/i, hosts: 'any' });
  }
}

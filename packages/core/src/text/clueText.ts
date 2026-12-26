/**
 * Clue text arrives from strangers, sometimes with HTML in it. It leaves here as plain text whose only
 * markup is balanced `<i>`…`</i>`.
 */
const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', bull: '•', middot: '·', deg: '°',
  frac12: '½', frac14: '¼', frac34: '¾', times: '×', divide: '÷', cent: '¢', pound: '£', euro: '€', yen: '¥',
  copy: '©', reg: '®', trade: '™', sect: '§', iexcl: '¡', iquest: '¿',
  Agrave: 'À', Aacute: 'Á', Acirc: 'Â', Atilde: 'Ã', Auml: 'Ä', Aring: 'Å', AElig: 'Æ', Ccedil: 'Ç',
  Egrave: 'È', Eacute: 'É', Ecirc: 'Ê', Euml: 'Ë', Iacute: 'Í', Icirc: 'Î', Iuml: 'Ï', Ntilde: 'Ñ',
  Oacute: 'Ó', Ocirc: 'Ô', Ouml: 'Ö', Oslash: 'Ø', Uacute: 'Ú', Uuml: 'Ü',
  agrave: 'à', aacute: 'á', acirc: 'â', atilde: 'ã', auml: 'ä', aring: 'å', aelig: 'æ', ccedil: 'ç',
  egrave: 'è', eacute: 'é', ecirc: 'ê', euml: 'ë', igrave: 'ì', iacute: 'í', icirc: 'î', iuml: 'ï', ntilde: 'ñ',
  ograve: 'ò', oacute: 'ó', ocirc: 'ô', otilde: 'õ', ouml: 'ö', oslash: 'ø', szlig: 'ß',
  ugrave: 'ù', uacute: 'ú', ucirc: 'û', uuml: 'ü', yacute: 'ý', yuml: 'ÿ',
};

const ITALIC = ['i', 'em', 'cite'];
const SPACING = ['br', 'p', 'div', 'li', 'tr'];
/** Tags whose contents are code, not words. */
const SILENT = ['script', 'style'];

export const MAX_CLUE = 1000;
export const MAX_NOTES = 5000;

export interface TextRun {
  text: string;
  italic: boolean;
}

function decodeEntity(raw: string, at: number): { text: string; end: number } | null {
  const length = raw.slice(at, at + 12).indexOf(';');
  if (length < 0) return null;
  const semi = at + length;
  const name = raw.slice(at + 1, semi);
  if (name[0] === '#') {
    const hex = name[1] === 'x' || name[1] === 'X';
    const digits = name.slice(hex ? 2 : 1);
    if (!(hex ? /^[0-9a-f]+$/i : /^[0-9]+$/).test(digits)) return null;
    const cp = parseInt(digits, hex ? 16 : 10);
    if (cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return null;
    return { text: String.fromCodePoint(cp), end: semi + 1 };
  }
  const text = Object.prototype.hasOwnProperty.call(NAMED, name) ? NAMED[name] : undefined;
  return text === undefined ? null : { text, end: semi + 1 };
}

/** Control characters, zero-width characters and text-direction overrides have no place in a clue. */
function isHidden(code: number): boolean {
  return (
    code < 0x20 ||
    (code >= 0x7f && code < 0xa0) ||
    code === 0xad ||
    (code >= 0x200b && code <= 0x200f) ||
    (code >= 0x2028 && code <= 0x202e) ||
    (code >= 0x2060 && code <= 0x206f) ||
    code === 0xfeff ||
    code === 0xfffe ||
    code === 0xffff
  );
}

/** One pass, left to right. Every search looks only a short way ahead, so hostile text cannot stall it. */
function parse(input: string, keepLines: boolean, max: number): TextRun[] {
  const raw = input.slice(0, max * 20);
  const runs: TextRun[] = [];
  let depth = 0;
  let buffer = '';
  let length = 0;
  let pending = '';
  let lower = '';
  const flush = () => {
    if (buffer) runs.push({ text: buffer, italic: depth > 0 });
    buffer = '';
  };
  const put = (text: string) => {
    for (const ch of text) {
      const code = ch.codePointAt(0)!;
      if (ch === '\n' || ch === '\r' || ch === '\t' || ch === ' ' || code === 0xa0 || code === 0x2028 || code === 0x2029) {
        if (keepLines && (ch === '\n' || ch === '\r')) pending = '\n';
        else if (!pending) pending = ' ';
      } else if (!isHidden(code)) {
        if (pending && length > 0) {
          buffer += pending;
          length++;
        }
        pending = '';
        buffer += ch;
        length++;
      }
    }
  };
  let i = 0;
  while (i < raw.length && length < max) {
    const ch = raw[i]!;
    if (ch === '&') {
      const entity = decodeEntity(raw, i);
      if (entity) {
        put(entity.text);
        i = entity.end;
        continue;
      }
    } else if (ch === '<') {
      const next = raw[i + 1] ?? '';
      const length = /[a-z/!?]/i.test(next) ? raw.slice(i, i + 500).indexOf('>') : -1;
      // Without a closing bracket nearby this is a literal "<", as in "1 <x".
      if (length > 0) {
        const end = i + length;
        const closing = next === '/';
        const name = (/^[a-z][a-z0-9]*/i.exec(raw.slice(i + (closing ? 2 : 1), i + 14))?.[0] ?? '').toLowerCase();
        i = end + 1;
        if (ITALIC.includes(name)) {
          flush();
          depth = Math.max(0, depth + (closing ? -1 : 1));
        } else if (SPACING.includes(name)) {
          put(keepLines ? '\n' : ' ');
        } else if (SILENT.includes(name) && !closing) {
          lower = lower || raw.toLowerCase();
          const stop = lower.indexOf(`</${name}`, i);
          i = stop < 0 ? raw.length : stop;
        }
        continue;
      }
    }
    const cp = raw.codePointAt(i)!;
    put(String.fromCodePoint(cp));
    i += cp > 0xffff ? 2 : 1;
  }
  flush();
  if ((i < raw.length || raw.length < input.length) && runs.length) runs[runs.length - 1]!.text += '…';
  return runs;
}

/** For clues: plain text with balanced `<i>`…`</i>`. */
export function cleanClue(raw: string): string {
  let out = '';
  for (const run of parse(raw, false, MAX_CLUE)) {
    // Text that merely looks like our own markup must not become markup.
    const text = run.text.replace(/<(?=\/?i>)/gi, '‹');
    if (!run.italic || !text.trim()) {
      out += text;
      continue;
    }
    const lead = text.length - text.trimStart().length;
    out += `${text.slice(0, lead)}<i>${text.slice(lead)}</i>`;
  }
  return out.replace(/<\/i>( ?)<i>/g, '$1').trim();
}

/** For titles, authors and copyright lines. */
export function cleanLine(raw: string): string {
  return parse(raw, false, MAX_CLUE).map(r => r.text).join('').trim();
}

/** For notes, which may have several lines. */
export function cleanNotes(raw: string): string {
  return parse(raw, true, MAX_NOTES).map(r => r.text).join('').trim();
}

/** Splits a cleaned clue into styled pieces. */
export function textRuns(clue: string): TextRun[] {
  const runs: TextRun[] = [];
  let italic = false;
  for (const part of clue.split(/(<\/?i>)/)) {
    if (part === '<i>') italic = true;
    else if (part === '</i>') italic = false;
    else if (part) runs.push({ text: part, italic });
  }
  return runs;
}

export function plainText(clue: string): string {
  return clue.replace(/<\/?i>/g, '');
}

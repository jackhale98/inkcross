/** What the owner chose about the app itself. */
import { cleanName, isHidden } from './names';

export const TEXT_SIZES = ['small', 'medium', 'large'] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

export interface Settings {
  /** Of the app's own screens, not of the printed pages. */
  text: TextSize;
  /** Where new notes go: a folder inside Note, or '' for Note itself. On an SD card, a folder on the card. */
  folder: string;
  /** The name that Android gives to the SD card, such as "1A2B-3C4D". Left out for the tablet's own storage. */
  card?: string;
  /** The full path of the folder, or the .zip, that puzzle files were last chosen from. */
  from?: string;
}

export const defaultSettings = (): Settings => ({ text: 'medium', folder: 'Crosswords' });

/** Notes are looked for ten folders deep, so they must not go deeper. */
const DEEPEST = 8;

/** A folder on the tablet may have any name, but nothing that leads out of Note or is hidden from us. */
export function soundFolder(folder: string): boolean {
  if (folder === '') return true;
  const parts = folder.split('/');
  return folder.length <= 300 && parts.length <= DEEPEST && parts.every(p => p !== '' && !p.startsWith('.') && ![...p].some(ch => ch === '\\' || isHidden(ch)));
}

/** It becomes part of a path, so nothing else will do. "emulated" and "self" are the tablet itself. */
export const soundCard = (card: string): boolean => /^[0-9A-Za-z][0-9A-Za-z_-]{0,63}$/.test(card) && card !== 'emulated' && card !== 'self';

/** Whether it is a place that a plugin may read is for the app to say. */
const soundPath = (path: string): boolean =>
  path.startsWith('/storage/') && path.length <= 1000 && path.slice(1).split('/').every(p => p !== '' && !p.startsWith('.') && ![...p].some(isHidden));

/** A folder name as somebody typed it, or '' when nothing of it can be used. */
export const cleanFolderName = (text: string): string => cleanName(text, 40);

/** Anything that is missing or makes no sense becomes the usual choice. Null when this is no settings file. */
export function readSettings(text: string): Settings | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const { text: size, folder, card, from } = data as Record<string, unknown>;
  const usual = defaultSettings();
  return {
    text: TEXT_SIZES.find(s => s === size) ?? usual.text,
    folder: typeof folder === 'string' && soundFolder(folder) ? folder : usual.folder,
    ...(typeof card === 'string' && soundCard(card) ? { card } : {}),
    ...(typeof from === 'string' && soundPath(from) ? { from } : {}),
  };
}

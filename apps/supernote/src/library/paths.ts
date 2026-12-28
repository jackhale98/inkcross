import type {Settings} from '@inkcross/core';

export const STORAGE = '/storage/emulated/0';

export const NOTES = `${STORAGE}/Note`;
/** Where the tablet's settings look for plugins. */
export const MY_STYLE = `${STORAGE}/MyStyle`;
export const OUR_FOLDER = `${STORAGE}/Document/Crosswords`;
/** A second copy of the library, because the plugin's own folder may not survive an uninstall. */
export const COPY = `${OUR_FOLDER}/Backup`;
/** Only if notes cannot take pictures from the plugin's own folder. */
export const SHARED_PAGES = `${OUR_FOLDER}/Pages`;
export const REPORT = `${OUR_FOLDER}/InkCross report.txt`;

/** Where puzzle files are looked for, and how many folders deep. */
export const PUZZLE_PLACES: readonly [folder: string, depth: number][] = [
  [OUR_FOLDER, 4],
  [`${STORAGE}/INBOX`, 2],
  [`${STORAGE}/Document`, 0],
  [`${STORAGE}/EXPORT`, 0],
];

/** A folder inside Note, or one on an SD card. */
export type Place = Pick<Settings, 'folder' | 'card'>;

/** All notes on the tablet itself, or everything on a card. */
export const rootOf = (card?: string) => (card ? `/storage/${card}` : NOTES);

/** The card that a path is on. Undefined for the tablet's own storage. */
export function cardOf(path: string): string | undefined {
  const [, id] = /^\/storage\/([^/]+)/.exec(path) ?? [];
  return id === 'emulated' ? undefined : id;
}

/** Where new notes go. */
export const notesIn = ({folder, card}: Place) => (folder ? `${rootOf(card)}/${folder}` : rootOf(card));

/** A folder inside the right one counts too, because somebody sorted that note on purpose. */
export const isIn = (path: string, place: Place) =>
  place.folder ? path.startsWith(`${notesIn(place)}/`) : path.slice(0, path.lastIndexOf('/')) === rootOf(place.card);

/** For messages: the way the tablet's own file list shows it. */
export const shown = (path: string) => (cardOf(path) ? path.replace(/^\/storage\/[^/]+/, 'SD card') : path.replace(`${STORAGE}/`, ''));

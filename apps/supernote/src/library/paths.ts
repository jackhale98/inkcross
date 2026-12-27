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

/** Where new notes go. `folder` is inside Note, and '' is Note itself. */
export const notesIn = (folder: string) => (folder ? `${NOTES}/${folder}` : NOTES);

/** A folder inside the right one counts too, because somebody sorted that note on purpose. */
export const isIn = (path: string, folder: string) =>
  folder ? path.startsWith(`${notesIn(folder)}/`) : path.slice(0, path.lastIndexOf('/')) === NOTES;

/** For messages: the way the tablet's own file list shows it. */
export const shown = (path: string) => path.replace(`${STORAGE}/`, '');

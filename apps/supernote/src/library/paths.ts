export const STORAGE = '/storage/emulated/0';

export const NOTES = `${STORAGE}/Note`;
export const OUR_NOTES = `${NOTES}/Crosswords`;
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

/** For messages: the way the tablet's own file list shows it. */
export const shown = (path: string) => path.replace(`${STORAGE}/`, '');

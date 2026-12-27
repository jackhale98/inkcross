export interface PageSize {
  width: number;
  height: number;
}

/** The only door to sn-plugin-lib. Tests put __tests__/fakeTablet.ts behind it. Phase 4 adds reading ink and drawing marks. */
export interface NoteHost {
  /** The plugin's own folder. Needs no permission. It is not known to survive an uninstall. */
  privateDir(): Promise<string>;
  mayUseFiles(): Promise<boolean>;
  /** Shows the tablet's own questions if they have not been answered with "always". */
  askToUseFiles(): Promise<boolean>;
  pageSize(): Promise<PageSize>;
  /** One picture for each page. Fails if a note is already there. */
  createNote(path: string, pagePngs: string[]): Promise<void>;
  /** Null if the tablet cannot read the note. */
  pageCount(path: string): Promise<number | null>;
  /** Does the note show this picture on this page, pixel for pixel? */
  pageShows(path: string, page: number, png: string, scratch: string): Promise<boolean>;
  /** For a note of ours that came out wrong and has nothing written in it. It is renamed, never deleted. */
  setAside(path: string): Promise<void>;
  /**
   * Saves the note that is open now, opens this one and closes the plugin's view. If it is open already,
   * only the view closes, unless the note was `justMade` and so cannot be what is on the screen.
   */
  openNote(path: string, page: number, justMade: boolean): Promise<void>;
  close(): Promise<void>;
}

# InkCross for Supernote

A library of crossword files on the tablet. Each puzzle is printed into a note of its own, and you solve it with the pen like any other note.

## Steps for the owner

1. Copy `InkCross.snplg` to the Nomad's `MyStyle` folder, and any `.puz` or `.ipuz` file to `INBOX` or `Document/Crosswords`.
2. On the Nomad, open **Settings → Apps → Plugins → Add Plugin** and select InkCross.
3. Open any note and tap **InkCross** in the toolbar.
4. Tap **Add puzzles**. Choose **Always allow** each time it asks.
5. Tap a puzzle in the list. After a few seconds its note opens, with the grid and the clues printed in it.
6. Write some letters in the grid.
7. Open another note, tap **InkCross**, and tap the same puzzle. The same note should open with your writing in it.
8. Restart the tablet and do step 7 again.

If something goes wrong, tap **InkCross**, **More**, **Save a report**, and send back `Document/Crosswords/InkCross report.txt`. It has no puzzle titles, note names or handwriting in it.

## Where things are

| What | Where |
|---|---|
| Your notes | `Note/Crosswords`, named like `2026-12-26 Universal [xw-7f3a2c].note`. Move or rename them as you like, but keep the `xw-…` code. |
| Puzzle files | `Document/Crosswords` and `INBOX`, with their subfolders, and the top level of `Document` and `EXPORT`. InkCross only reads them. |
| The library | The plugin's private folder: `library/library.json`, and one file for each puzzle in `library/puzzles`. |
| A second copy | `Document/Crosswords/Backup`, laid out the same. It is kept up to date, and read back when the library is new or damaged. |

InkCross never deletes a note or a puzzle file, and never prints over a note that exists. A note that came out wrong before it was ever opened is renamed `InkCross unfinished …`.

## How the code is arranged

- `index.js` registers the toolbar button and the life listener, outside React.
- `src/host` is the only code that talks to `sn-plugin-lib` and to the Kotlin module in `packages/host-android`. Every call has a time limit and leaves a line in the log.
- `src/library` holds what the app does, with no screen code: saving, importing and printing.
- `src/screens` and `App.tsx` are the screens. Lists turn pages, because e-ink does not scroll cleanly.
- `__tests__/fakeTablet.ts` is a pretend tablet that runs all of it. It does not show how a real one behaves.
- `src/library/samples.ts` and `assets/icon.png` are made by `npm run fixtures`, and by `npm run icons` in `tools`.

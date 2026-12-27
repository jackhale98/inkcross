# InkCross for Supernote

A library of crossword files on the tablet. Each puzzle is printed into a note of its own, and you solve it with the pen like any other note.

## Steps for the owner

1. Copy `InkCross.snplg` to the Nomad's `MyStyle` folder, and any `.puz` or `.ipuz` file to `INBOX` or `Document/Crosswords`.
2. On the Nomad, open **Settings → Apps → Plugins → Add Plugin** and select InkCross. If you had an earlier build, restart the tablet.
3. Open any note, tap **InkCross** in the toolbar and then **Teach it**. The letter sheet opens. Choose **Always allow** if the tablet asks.
4. Write the alphabet in the squares, once or up to three times. Tap **Check** in the toolbar.
5. Tap **InkCross**, then **Add puzzles**, then a puzzle. Its note opens with the grid and the clues printed in it.
6. Solve. Tap **Check** whenever you like, on the page with the grid, and keep the pen up until the result appears. A triangle means wrong, and a "?" means InkCross could not read the letter.
7. In the message that follows, tap **Go through them** to say what you wrote. InkCross learns from every answer.
8. To check only a few squares, draw a lasso around them and tap **Check these**.

If something goes wrong, tap **InkCross**, **More**, **Save a report**, and send back `Document/Crosswords/InkCross report.txt`. It has no puzzle titles, note names or handwriting in it.

## Where things are

| What | Where |
|---|---|
| Your notes | `Note/Crosswords`, named like `2026-12-26 Universal [xw-7f3a2c].note`. Move or rename them as you like, but keep the `xw-…` code. |
| Puzzle files | `Document/Crosswords` and `INBOX`, with their subfolders, and the top level of `Document` and `EXPORT`. InkCross only reads them. |
| The library | The plugin's private folder: `library/library.json`, and one file for each puzzle in `library/puzzles`. |
| Your letters | `library/letters.json` in the same place. **More → Forget my letters** removes them, also from the second copy. InkCross sends them nowhere, but a tablet that syncs its `Document` folder takes the second copy along. |
| A second copy | `Document/Crosswords/Backup`, laid out the same. It is kept up to date, and read back when the library is new or damaged. |

InkCross never changes or removes anything you wrote. Its marks go on a layer of their own, called InkCross, and that layer is the only thing it ever clears. If you write on that layer, Check stops and says so.

One moment to know about: to show its marks, InkCross has the tablet save the note and then draw the page again. A stroke that you finish exactly between those two is not in the saved note, so it would be gone. If you write earlier in a check, InkCross notices, keeps your stroke and marks nothing.

It never deletes a note or a puzzle file, and never prints over a note that exists. A note that came out wrong before it was ever opened is renamed `InkCross unfinished …`.

## How the code is arranged

- `index.js` registers the buttons and the listeners, outside React.
- `src/host` is the only code that talks to `sn-plugin-lib` and to the Kotlin module in `packages/host-android`. Every call has a time limit and leaves a line in the log.
- `src/library` holds what the app does, with no screen code: saving, importing and printing.
- `src/check` reads the page, compares and marks. It only sees the page through `src/host/PageHost.ts`, which offers no way to change handwriting.
- `src/screens` and `App.tsx` are the screens. Lists turn pages, because e-ink does not scroll cleanly.
- `__tests__/fakeTablet.ts` is a pretend tablet that runs all of it. It does not show how a real one behaves.
- `src/library/samples.ts` and `assets/icon.png` are made by `npm run fixtures`, and by `npm run icons` in `tools`. The letter network comes from `tools/letter-model`.

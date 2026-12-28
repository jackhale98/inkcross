# InkCross for Supernote

A library of crossword files on the tablet. Each puzzle is printed into a note of its own, and you solve it with the pen like any other note.

## Steps for the owner

1. Copy `InkCross.snplg` to the Nomad's `MyStyle` folder.
2. On the Nomad, open **Settings → Apps → Plugins → Add Plugin** and select InkCross. If you had an earlier build, restart the tablet.
3. Open any note, tap **InkCross** in the toolbar and then **Teach it**. The letter sheet opens. Choose **Always allow** if the tablet asks.
4. Write the alphabet in the squares, once or up to three times. Tap **Check** in the toolbar. If a letter looks like another one, InkCross says which, and puts a thick frame around its square. Rewrite it and check again, or leave it if InkCross says that it knows every letter.
5. Tap **InkCross**, then **Sites**, and turn on the sites you want. Tap **Get today’s puzzles**, and choose **Always allow** when the tablet asks about the internet. For puzzle files of your own, copy them to any folder of the tablet, such as `INBOX`, and tap **Add my files**.
6. Tap a puzzle. Its note opens with the grid and the clues printed in it.
7. Solve. Tap **Check** whenever you like, on the page with the grid, and keep the pen up until the result appears. A triangle means wrong, and a "?" means InkCross could not read the letter.
8. In the message that follows, tap **Go through them** to say what you wrote. InkCross learns from every answer.
9. To check only a few squares, draw a lasso around them and tap **Check these**.
10. **More** has the text size, the folder for your notes, also on an SD card, and new versions of InkCross. **Edit**, beside each puzzle, has its tags, and archives or deletes it.

If something goes wrong, tap **InkCross**, **More**, **Save a report**, and send back `Document/Crosswords/InkCross report.txt`. It has no puzzle titles, note names, handwriting or web addresses you typed in it.

## Puzzle files of your own

**Add my files** finds `.puz` and `.ipuz` files in `Document`, `EXPORT`, `INBOX`, `MyStyle`, `Note` and `SCREENSHOT`, in every folder inside them, and anywhere on an SD card. It also looks inside `.zip` files, so a pack of puzzles needs no unpacking. Supernote lets a plugin read nothing else, so move files from any other folder into one of these.

With more than 30 new files, InkCross shows the folders first. Tap **Add** beside the ones you want, or **Add them all**. It copies the puzzles, and leaves your files as they are.

## Finding a puzzle again

- **Calendar** shows which days have puzzles. Tap a day to see them. Black days have something left to solve.
- **Edit**, beside each puzzle, is for its difficulty and up to six words of your own.
- **Filter** shows only the puzzles you have not started, the hard ones, those from one site, those with a certain tag, or the archived ones. **Show all** ends it.

InkCross does not guess how hard a puzzle is, because the files do not say.

## Archive and delete

Both are under **Edit**. To do it for many at once, set a **Filter**, for example **Solved**, and tap **Archive** or **Delete** there.

- **Archive** takes a puzzle out of the list and the calendar, and keeps everything else. To see it again, tap **Filter** and then **Archived**. **Put back** returns it to the list.
- **Delete** makes InkCross forget the puzzle, its tags and how far you got. This cannot be undone. Your note and your puzzle file stay, because InkCross never deletes either. It tells you where the note is, so that you can remove it in the tablet's own file list.

A deleted puzzle does not come back by itself. If its file is still in your folders, **Add my files** asks whether you want it again. Typing its address under **Sites** also brings it back.

## Squares with more than one letter

Some puzzles have a rebus: a square that holds a whole word. Write the word small, with a little room between the letters, or write only its first letter. Both count. If InkCross shows a "?", tap **Go through them** and type what you wrote.

## Where your notes go

New notes go to `Note/Crosswords`. **More → Change** picks another folder in `Note`, or makes a new one. InkCross then offers to move the notes you already have, with everything you wrote. It leaves the note that is open where it is, and never replaces another note. **Move notes** under **More** brings the rest later.

**On an SD card.** With a card in the tablet, **More → Change** also offers the card. Your existing notes stay where they are. To put them on the card, move them in the tablet's own file list. InkCross finds them again by the `xw-…` code. While the card is out, InkCross says so when you tap one of its puzzles, and prints nothing new until the card is back or you choose another folder. Only notes go to the card. The library and its second copy stay on the tablet.

## New versions

**More → Look for one** asks GitHub for the newest InkCross. If there is one, InkCross downloads it to `MyStyle` and tells you what to tap: a plugin cannot install itself, so the last step is **Settings → Apps → Plugins → Add Plugin**. It keeps the file only if it is exactly the one on the Releases page. Your puzzles are copied to `Document/Crosswords/Backup` first.

InkCross also asks once a day by itself, when you get puzzles. It sends nothing about you or your puzzles.

## Downloads

InkCross goes online only when you tap **Get today’s puzzles**, **Get more**, **Try it** or **Look for one**. Every site is off until you turn it on.

| Site | What there is |
|---|---|
| Brendan Emmett Quigley | New crosswords on Mondays and Thursdays, and nearly 2,000 older ones |
| The Puzzle Pit | A new crossword on Mondays, and over 100 older ones |
| Canuck Crosswords | A new crossword with Canadian answers on Fridays, since November 2026 |
| Cru Cryptics | Over 230 cryptic crosswords |
| Steve Weyer | Over 350 crosswords, many of them small |
| Kegler's Kryptics | About 90 cryptic crosswords |
| Muller Monthly Music Meta | A music crossword for each month since 2023. Each hides one more answer |

**Get today’s puzzles** also brings what you missed in the last week, and asks first if that is more than three. Each puzzle is downloaded once and saved as soon as it arrives. If the Wi-Fi goes, tap again later and the rest comes.

**Get more**, beside each site, is for the older ones. Choose 5, 10 or 25, and InkCross takes the newest that you do not have yet. The next time it goes on from there. The site does not have to be on for this. To see what came from one site, use **Filter**.

**Sites → Type an address** takes any `https` address of:

- one `.puz`, `.ipuz` or zipped puzzle file
- a page or a feed with links to puzzle files
- a file with the date in its name, such as `https://example.com/puz/{yyyy}{MM}{dd}.puz`

InkCross keeps such an address only if a puzzle really came from it.

The puzzles belong to the people who made them. They are for your own solving, so please do not pass the files on. InkCross does not work with the New York Times or anything behind a login, and it says who it is to every site.

## Where things are

| What | Where |
|---|---|
| Your notes | `Note/Crosswords` or the folder you chose, perhaps on an SD card, named like `2026-12-26 Universal [xw-7f3a2c].note`. Move or rename them as you like, but keep the `xw-…` code. |
| Puzzle files | Anywhere in `Document`, `EXPORT`, `INBOX`, `MyStyle`, `Note` or `SCREENSHOT`, or on an SD card. InkCross only reads them. |
| The library | The plugin's private folder: `library/library.json`, and one file for each puzzle in `library/puzzles`. |
| Your sites | `library/sources.json` in the same place: what you turned on, the addresses you typed, and which puzzles came already. |
| Your letters | `library/letters.json` in the same place. **More → Forget my letters** removes them, also from the second copy. InkCross sends them nowhere, but a tablet that syncs its `Document` folder takes the second copy along. |
| Your settings | `library/settings.json` in the same place: the text size and the folder for notes. |
| New versions | `MyStyle/InkCross-<build>.snplg`. You can delete it once it is installed. |
| A second copy | `Document/Crosswords/Backup`, laid out the same. It is kept up to date, and read back when the library is new or damaged. |

InkCross never changes or removes anything you wrote. Its marks go on a layer of their own, called InkCross, and that layer is the only thing it ever clears. If you write on that layer, Check stops and says so.

One moment to know about: to show its marks, InkCross has the tablet save the note and then draw the page again. A stroke that you finish exactly between those two is not in the saved note, so it would be gone. If you write earlier in a check, InkCross notices, keeps your stroke and marks nothing.

It never deletes a note or a puzzle file, and never prints over a note that exists. A note that came out wrong before it was ever opened is renamed `InkCross unfinished …`.

## How the code is arranged

- `index.js` registers the buttons and the listeners, outside React.
- `src/host` is the only code that talks to `sn-plugin-lib` and to the Kotlin module in `packages/host-android`. Every call has a time limit and leaves a line in the log.
- `src/library` holds what the app does, with no screen code: saving, importing, downloading and printing. The sites themselves are in `packages/core/src/sources`.
- `src/check` reads the page, compares and marks. It only sees the page through `src/host/PageHost.ts`, which offers no way to change handwriting.
- `src/screens` and `App.tsx` are the screens. Lists turn pages, because e-ink does not scroll cleanly.
- `__tests__/fakeTablet.ts` is a pretend tablet that runs all of it. It does not show how a real one behaves.
- `src/library/samples.ts` and `assets/icon.png` are made by `npm run fixtures`, and by `npm run icons` in `tools`. The letter network comes from `tools/letter-model`.

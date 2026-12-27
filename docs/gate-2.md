# Gate 2: the app on the owner's Nomad

Tried on 27 December 2026 with InkCross 0.1.0, versionCode 1.

**Outcome:** passed. The owner followed the eight steps in `apps/supernote/README.md` and none of them had a problem: adding a `.puz` file, printing it, writing in it, and reopening the note with the writing intact, also after restarting the tablet.

## What the owner said

- The tablet's page number covers the bottom of the page, so the bottom needs a margin like the top.

## Decisions

1. **The bottom 100 px of every page stay blank**, from versionCode 2. The height of the page number was not measured. 100 is the same as at the top.
2. **The copyright line moved beside the title.** With a line of its own at the foot, the clues would have lost about 3% of their room. Now the sample puzzle keeps its 26 px text, and clues of up to about 34 characters on average still share the page with the grid. It was about 35 before.

Notes that were printed earlier keep their old page. The library remembers where the grid is on each of them.

## Still open

- Whether 100 px is enough at the bottom, or more than it takes. Every pixel given back goes to the clues.
- Whether 24–27 px clue text is comfortable. The owner had no complaint, but did not say.
- Whether the library in the plugin's private folder survives an update. If it does not, the app says "Brought back …" the first time it opens.
- Which folder the page pictures came from. The report under **More** tells.

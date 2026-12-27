# Gate 1: results from the owner's Nomad

Measured on 27 December 2026 with the spike plugin, versionCode 3, on firmware Chauvet.E103.2612031001.2605 (Android API 30). The raw file holds the owner's handwriting, so it is not in this repository.

**Outcome:** printing, writing, reading strokes, marking and downloading all work. Letter reading is not good enough yet. The owner confirmed the choice of letter reader the same day, and it gets built in Phase 4.

## Answers

| Probe | Result |
|---|---|
| S1 device | Page 1404 × 1872 px, 300 ppi, device type 4, 192 MB of memory for the plugin. `sn-plugin-lib` 0.2.5 works. |
| S2 background | `createNote` takes our PNG in 0.08 s. The page matches it pixel for pixel, and keeps it after the file is moved away. The owner says it is sharp. |
| S3 extra pages | `insertNotePage` takes our PNG in 0.12 s, also pixel for pixel. Drawing a page takes 0.8–0.9 s. Laying out the 15×15 took 1.1 s. |
| S4 Check | Runs from the toolbar button. Save 0.02 s, list 142 strokes 0.2–0.3 s, read every point 0.4–0.8 s, reload 0.3–0.6 s. Not settled: whether timers stall with the view closed. |
| S5 alignment | Strokes are in the squares they were written in. The corner crosses are within a few pixels. No correction needed. |
| S6 tablet's reader | Words: 4 of 5 right, about 0.5 s each. Single letters: about 0.4 s each and unreliable (G as 6, I as l, O as 0). |
| S6 our reader | 18 of 24 and 17 of 25 letters right with 25 to 50 samples, 48 ms a letter. |
| S7 marks | A layer of our own works, and clearing it left all 142 strokes unchanged. The second time, `insertLayer` failed with error 805 because the layer was still there. |
| S8 erase and undo | Erased and undone strokes are gone from the saved page. |
| S9 download | Intact both ways: 0.45 s in JavaScript, 0.13 s in Kotlin. |

The plugin did not close by itself. versionCode 2 had, right after the permission questions. The call we suspected needs an Android activity, and the spike now reports that a plugin has none.

## What the owner said

- The top row of the page is hidden by the tablet's bar, so nothing should be printed there.
- The smallest squares are fine (62 px, 5.2 mm).
- The clues should be on the same page as the puzzle, so there is no turning back and forth.

## Decisions

1. **The top 100 px of every page stay blank.** 100 is worked out from the hidden title (44–76 px) and the highest ink (93 px). The bar itself was not measured.
2. **One page is the default.** Squares are at least 62 px and clue text is at least 24 px. To fit, the print changed from Liberation Sans to Archivo Narrow. Puzzles with long clues still use a second page, and Sunday grids use three.
3. **Marks go on layer 1**, using the layer again if it is there.
4. **Downloads and heavy arithmetic go in the Kotlin module.**

Still to confirm on the tablet: that the 24–27 px clue text is comfortable to read, and that 100 px clears the bar. versionCode 4 prints the new page for that.

## Reading letters

The owner wrote 75 letters. Each grid of 25 was read using the other two as samples, except where the table says otherwise. This was replayed on a computer, not on the tablet.

| Method | Right | Confidently wrong |
|---|---|---|
| Our matcher, owner's letters only | 59 (79%) | 3 |
| Our matcher, starter letters and the owner's | 68 (91%) | 1 |
| Our matcher, 60 public writers and the owner's | 68 (91%) | 1 |
| Small network, never saw the owner's writing | 70 (93%) | 1 |
| Small network and one sample of each letter | 68 (91%) | 3 |
| Small network and two samples of each letter | 72 (96%) | 2 |
| **Target** | **97%** | **under 1%** |

How far to trust this:

- 75 letters is few. One letter is 1.3 points, so 91% and 96% are not clearly different.
- The network is a first try, trained for a minute and a half on the public UJI Pen Characters set. The owner's letters were never used to train it or tune it.
- On 12 writers it had not seen, it read 96.0%. With one sample from each writer it read 98.1%, but the strength of the samples was chosen on those same letters, so expect a little less.
- With the owner's samples added it became too sure of itself. The confidence needs fixing before it may mark anything wrong.
- Its speed on the tablet has not been measured. It needs about 720,000 multiplications a letter.

**Recommendation:** use the small network together with the owner's samples, run in the Kotlin module. Use the tablet's own reader only for a second opinion on whole words. Ask the owner about unsure letters rather than guessing, and keep the confirmed ones as samples.

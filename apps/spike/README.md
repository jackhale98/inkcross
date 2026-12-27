# InkCross Spike

A probe plugin for the Supernote Nomad. It makes its own test note, asks you to write in it, and saves what it measured. It never reads or changes any other note.

## Steps for the owner

1. Copy `InkCrossSpike.snplg` to the Nomad's `MyStyle` folder.
2. On the Nomad, open **Settings → Apps → Plugins → Add Plugin** and select it.
3. Turn Wi-Fi on and open any note. Tap **InkCross Spike** in the toolbar, then **Start**. Choose **Always allow** each time it asks.
4. After about a minute a test page opens. Do steps 1 to 6 printed on it.
5. Turn to page 2 for a look at a whole crossword on one page, then go back to page 1.
6. Tap **Spike Check** in the toolbar and leave the page alone until a message appears. This can take two minutes.
7. Look for small triangles in A, M and Y of grid 1, and question marks in F and L of grid 2.
8. Tap **Spike Check** again. The marks should go, and your writing should stay.
9. Answer the five short questions that open. If they don't, tap **InkCross Spike**.
10. Send back the newest `spike-….json` from `Document/Crosswords/Debug`.

If the plugin closes by itself, open it again and tap **Start**. It names the step that was running and leaves it out. If tapping the button does nothing, close the note, open it again and retry. When you cannot get further, send the newest file, and a photo of the screen if there is no file.

## What is in the file

Your strokes from the test page, a picture of that page, timings, the tablet's model and firmware, why the plugin system last stopped, and your answers. It has no serial number and no names of your other notes. Your handwriting is in it, so it stays out of the repository.

## Probes

| Probe | Where |
|---|---|
| S1 device and page size, S2 page background, S3 extra pages | `src/start.ts`, `src/samplePages.ts` |
| S4 timings, S5 alignment, S6 recognition, S7 marks, S8 erase and undo | `src/check.ts` |
| S6 also: our own letter reader, taught from one grid and tested on the next | `src/ownReader.ts` |
| S9 download | `src/download.ts` |

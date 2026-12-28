# InkCross

A handwriting-first crossword app. `PLAN.md` is the full plan. Read the section for the phase you are on before changing anything.

## Working rules

<!-- copy:rules -->
- Work one phase at a time. A phase is done only when its "Done when" list passes. Commit at the end of each phase.
- **Stop at every gate.** You cannot see or run the Nomad. Never report device behaviour as working until the owner confirms it.
- Do not guess SDK behaviour. Read `node_modules/sn-plugin-lib/src` first, then https://docs.supernote.com/llms.txt. If neither answers, add a probe to the spike plugin.
- Keep the evidence labels in section 3 current. When a gate settles an assumption, update this file.
- Never commit real published puzzles, cookies or credentials. Write your own test puzzles.
- Pushing, publishing, or contacting a site owner needs the owner's explicit yes.
<!-- /copy:rules -->

Two more hard rules, from sections 5 and 8 of the plan:

- **Honest checking.** Never pass the solution to a letter recogniser, and never use it to break ties.
- **Honest downloads.** HTTPS only, an honest user agent, no New York Times, no paywalled, blocked or obfuscated sources.

## Commands

Run these from the repository root.

| Command | What it does |
|---|---|
| `npm run setup` | Installs every package from its own lockfile |
| `npm run check` | Type checks, lint and tests for every package, side by side, plus the check that this file matches the plan |
| `npm run check:native` | Tests the Kotlin module on real Android drawing code, without a tablet |
| `npm run build:app` | Builds `apps/supernote/build/outputs/InkCross.snplg` and inspects what is inside |
| `npm run bump:app` | Raises `versionCode`. Do this before every build given to the owner. |
| `npm run build:spike`, `npm run bump:spike` | The same for the probe plugin in `apps/spike` |
| `npm run build:try-out` | Builds the browser page in `apps/try-out/build`, for trying the handwriting without a tablet |
| `npm run fixtures` | Rewrites the test puzzles in `packages/core/test/fixtures`, and the samples inside the plugins |
| `npm run sample` | Draws the sample pages into `docs/sample` |
| `npm run sources:check` | Tries every download source against the real sites. By hand only, never in a build. |
| `node tools/check-docs.mjs --write` | Copies the rules and facts below from `PLAN.md` |

Needs Node 18 or later, JDK 17, and the Android SDK with platform 35 and build tools 35.0.0. The first build also downloads the NDK. The apps were created with:

```bash
npx @react-native-community/cli init spike \
  --template @supernote-plugin/sn-plugin-template --version 0.79.2
```

## Layout

- `packages/core` is plain TypeScript with no dependencies and no React, Node, DOM or SDK imports. Lint enforces that.
- `packages/host-android` is the Kotlin module both plugins compile. Raise `API` in it, and `NEEDED` in `apps/supernote/src/host/native.ts`, whenever a method changes.
- `apps/supernote` is the app. Only `src/host` may touch `sn-plugin-lib`. Its README says how the code is arranged.
- `tools/letter-model` trains the letter network, by hand and off the tablet. Its picture-making is written three times, in Python, TypeScript and Kotlin. Change all three together. The tests compare them.
- `apps/spike` is the Gate 1 probe plugin, kept for future probes. Both `buildPlugin.sh` files are the official script with changes marked `InkCross:`.
- `docs/sample` is drawn by `npm run sample`. The pictures in `docs/screens` were made by hand from the app's screens in the tests, with the versionCode 8 layout.
- `apps/try-out` is a browser page that runs the real core. It says nothing about how the tablet behaves.
- `.github/workflows/build.yml` checks every push. On `main` it releases the app as `build-<versionCode>`, and skips a number that is already out. So raise the number with `npm run bump:app` whenever the plugin changes.
- Each package has its own lockfile. Never hoist, because the official build script scans the app's own `node_modules`.

## Where the project is

versionCode 9 is the newest release. The table at the top of `PLAN.md` has the state of each phase.

- **Confirmed on the Nomad, step by step:** printing, writing and reopening notes (Gates 1 and 2, `docs/gate-1.md` and `docs/gate-2.md`).
- **"Works well", in the owner's words, but without single answers:** Check, the letter sheet and downloads in versionCode 4, and versionCode 8 as a whole. That confirms no single fact, so the open questions stay in `docs/gate-3.md`. Do not report them as working.
- **Not started:** revealing answers, solving time and statistics (Phase 6), and the PWA (Phase 7).

What each document is for: `README.md` is the front page, `apps/supernote/README.md` the guide for people who use InkCross, `docs/gate-*.md` what came back from the Nomad. When something visible changes, change the guide too. The release notes are its **First steps** section, taken by its heading in `.github/workflows/build.yml`.

## What we know, and how well

This is section 3 of `PLAN.md`. Change it there.

<!-- copy:facts -->
**SDK** = read in the SDK or template source. **DOC** = official docs. **FIELD** = reported by other plugin authors on real devices. **GATE 1** = measured on the owner's Nomad on 27 December 2026, see `docs/gate-1.md`. **GATE 2** = confirmed there the same day with the app itself, see `docs/gate-2.md`. What the owner said about versionCode 4 and 8 is in `docs/gate-3.md`: that they work well, without answers to the single questions. **ASSUMED** = must be tested.

| # | Fact | Basis | What it means |
|---|---|---|---|
| 1 | Plugins must use React Native 0.79.2 exactly. | DOC | Pin it. Do not upgrade. |
| 2 | The template asks for `sn-plugin-lib` `^0.1.19`, which never resolves to 0.2.x. Version 0.2.5 works on the Nomad. | SDK, GATE 1 | Set it to `0.2.5`. |
| 3 | Coordinates are page pixels in versions after 0.1.65. Strokes land in the square they were written in. | DOC, GATE 1 | Do not use `PointUtils`. Get the size from `getPageSize`. |
| 4 | Some pen-up events have carried digitiser units instead of pixels, about 8.45 per pixel. | FIELD | If a point lies outside any possible page, rescale it and log it. |
| 5 | `event_pen_up` delivers an array of strokes. Fast strokes may arrive together. | SDK, FIELD | Always handle the whole array. |
| 6 | JavaScript timers stall while the plugin view is closed. The spike's timers ran on time during Check, but it could not prove the view was closed. | FIELD | No debounce timers and no overnight downloads. React to buttons and pen events only. |
| 7 | Listeners inside React components die when the view closes. | FIELD | Register them in `index.js`. |
| 8 | Reading a page means saving it first, and that clears the user's undo history. | FIELD | Never save during solving. Only on Check. |
| 9 | Each element added to a note costs about 60–85 ms on a Manta. | FIELD | Print the grid as one background image, not hundreds of lines. |
| 10 | `createNote` accepts a path to our own PNG of 1404 × 1872 and shows it pixel for pixel, in about 0.1 s. The page keeps it after the file is moved away. | DOC, GATE 1 | This is how the grid gets on the page. |
| 11 | The SDK has no general file-writing function. | SDK, FIELD | Ship a small Kotlin module. |
| 12 | Files outside the plugin's private folder need permission. Only `Document`, `EXPORT`, `INBOX`, `MyStyle`, `Note` and `SCREENSHOT` are covered. | DOC | Declare permissions in `PluginConfig.json` under `uses-permissions`. The build script's generated config omits them. |
| 13 | Plain `http://` requests are refused by the plugin host. | FIELD | HTTPS sources only. |
| 14 | `showType: 1` opens the plugin view. `showType: 0` runs without one. | FIELD | Library uses 1. Check uses 0. |
| 15 | If the Android build fails, the official `buildPlugin.sh` still produces a package, without the native code. | SDK | Patch the script to exit with an error. |
| 16 | The Nomad page is 1404 × 1872 px at 300 ppi. | GATE 1 | Still ask `getPageSize`. Never hard-code it. |
| 17 | `insertNotePage` also accepts a path to our own PNG, pixel for pixel, in about 0.12 s. | GATE 1 | Clue pages work the same way as the first page. No fallback needed. |
| 18 | Recognition language follows the device setting. The API has no language option. | SDK, FIELD | Another reason to own the A–Z recogniser. |
| 19 | `pluginKey`, the `app.json` name and the `registerComponent` name must be the same. The `package.json` name names the bundle and the package. | SDK | All of them are `InkCross` in the app and `InkCrossSpike` in the spike. The package check enforces it. |
| 20 | Files bundled with `require` land in the plugin folder, and fonts land in its `raw/` subfolder with flattened names. | SDK | Find the font through `getPluginDirPath`, and fall back to a system font with a warning. |
| 21 | `getElements` reads the saved file, not the screen, and new elements show only after `saveCurrentNote` and `reloadFile`. For 142 strokes: save 0.02 s, list 0.2–0.3 s, read every point 0.4–0.8 s, reload 0.3–0.6 s. | FIELD (Manta, SDK 0.2.3), GATE 1 | Check is: save, read, draw, save, reload. Reading letters is the slow part, not this. |
| 22 | Rectangles must be whole numbers, geometry pens must be at least 100 wide, and elements must come from `createElement`. | SDK | Round before calling. |
| 23 | An ordinary React Native `ReactPackage` works in the plugin host when `PluginConfig.json` lists it under `reactPackages`. | FIELD | Our Kotlin module uses that form. |
| 24 | An event subscription's id is the current millisecond, so two registrations in the same millisecond collide. | SDK | Register one pen listener, and do it once. |
| 25 | `requestPermission` answers 0 for deny, 1 for once, 2 for always and -1 for cancelled. Reading or writing without permission gives errors 1503 and 1501. | DOC | Treat anything above 0 as granted. |
| 26 | Device type 4 is the Nomad and 5 is the Manta. Layer 0 is the main layer, -1 the background, and 1 to 3 are custom. Marks on layer 1 can be drawn, and cleared with `clearLayerElements`, without changing a stroke. | SDK, DOC, GATE 1 | Marks go on layer 1. |
| 27 | The spike builds on JDK 17 with Gradle 8.13, although the docs ask for JDK 19 or later. | SDK (built here, 26 Dec 2026) | Use JDK 17. |
| 28 | The spike runs from start to finish on the owner's Nomad without closing. | GATE 1 (versionCode 3) | The approach works. |
| 29 | A plugin has no Android activity: `hasActivity` is false. versionCode 2 called `getExternalDirPath` and closed right after the permission questions. versionCode 3 leaves it out and does not close. | GATE 1 | Fits fact 30, although the crash itself was never caught in a log. |
| 30 | `getExternalDirPath`, `getFileList`, `getImageList` and the file selector use `getCurrentActivity()` with no check. If there is no activity they throw on the native thread, where no `catch` of ours sees it. | SDK | Do not call them. Tests in both plugins enforce it. |
| 31 | An uncaught native exception goes to the tablet's handler for the whole plugin. | SDK (React Native 0.79 source) | Write a line to the private folder before every risky call, so the step can be named and left out next time. |
| 32 | The tablet's bar covers the top of the page. It hid a title at 44–76 px, and the owner's pen wrote from 93 px down. | GATE 1 | Print nothing in the top 100 px of any page. |
| 33 | Clearing our mark layer leaves the layer there, and `insertLayer` then fails with error 805. | GATE 1 | Look in `getLayers` first and use the layer that is there. |
| 34 | Erased and undone strokes are gone from the saved page, with no hidden leftovers. Stroke numbers then have gaps. | GATE 1 | Trust the page as read. Never treat `numInPage` as a position in a list. |
| 35 | `recognizeElements` reads five-letter words well (4 of 5) in about 0.5 s. Single letters take about 0.4 s and are unreliable, and rows of unrelated letters are poor. | GATE 1 | Use it only as a second opinion on whole words. |
| 36 | JavaScript arithmetic is about 200 times slower on the Nomad than on the build machine. Our letter reader takes 48 ms a letter. | GATE 1 | Run anything heavier in the Kotlin module. |
| 37 | HTTPS downloads arrive intact by `XMLHttpRequest` (0.45 s) and by the Kotlin module (0.13 s). | GATE 1 | Either works. Use Kotlin, which writes straight to a file. |
| 38 | A life listener gets `{state}`: 2 is in front, 3 is hidden. The spike looked for `data.state`, which is why it never saw a change. | SDK | Refresh the library when state 2 follows state 3. |
| 39 | The private folder is `files/plugins/<pluginID>` inside the plugin host. It survives a restart of the tablet. Whether it survives an update or an uninstall is not documented. | DOC, GATE 2, rest ASSUMED lost | Keep a second copy of the library in `Document/Crosswords/Backup`, and read it back. |
| 40 | After an update the tablet may keep the old Kotlin code in memory until it restarts. | ASSUMED | The module carries a number. If it is too low, the app asks for a restart. |
| 41 | The docs do not say whether `openFile` saves the note that is open. | DOC (silent) | Call `saveCurrentNote` first. |
| 42 | `createNote` takes a picture from the plugin's private folder, so nothing needs to be left in `Document`. At Gate 1 the pictures were in `Document`. Printing worked at Gate 2, but we did not learn which folder it used. | ASSUMED | The first print compares the page with the picture. If it differs, printing uses `Document/Crosswords/Pages` from then on. |
| 43 | The tablet's page number covers the bottom of the page. It hid print that ended 30 px from the edge. | GATE 2 | Print nothing in the bottom 100 px of any page. 100 is a guess, copied from the top. |
| 44 | A library in the plugin view, one note for each puzzle, and reopening that note with its ink all work on the Nomad, also after a restart. | GATE 2 (versionCode 1) | The approach works. |
| 45 | A button registered with type 2 and `editDataTypes: [0]` shows up in the lasso toolbar, and `getLassoRect` then gives the selection in page pixels. | DOC, ASSUMED on the Nomad | **Check these** picks the squares whose middle is in that box. |
| 46 | `showRattaDialog` answers true for the right button. At Gate 1 it answered true twice, but not which button was pressed. | ASSUMED | The right button is **Go through them**. If the left one also says true, the review opens when it should not. |
| 47 | `clearLayerElements` changes the saved file and not the screen, and `reloadFile` shows the file and drops what was not saved. | FIELD, fits GATE 1 | Always save right before a reload, and reload between clearing and the next save. The pretend tablet in the tests behaves this way. A stroke that ends between that save and the reload is lost, and a plugin cannot prevent it. So Check asks for the pen to stay up, and does not touch the page at all if a pen was used since it started. |
| 48 | The internet needs `plugin.permission.INTERNET` in `PluginConfig.json`, which InkCross first declares in versionCode 4. An update from a build without it is asked about it like a new install. | DOC, second part ASSUMED | Asked for at the first download, and separate from the question about files. |
| 49 | An ordinary React Native `TextInput` brings up the tablet's own keyboard in a plugin view. Two published plugins use one. SuperFun moves its fields up by the keyboard's height, and by 42% of the screen on an older tablet that reports no height. The official docs do not mention it. | FIELD | Use `TextInput`, and keep what matters in the upper half of the screen. |
| 50 | The SDK has no call that installs or updates a plugin. The documented way is a package in `MyStyle`, then **Settings → Apps → Plugins → Add Plugin**. | SDK, DOC | InkCross can fetch its own next version into `MyStyle`. The last tap is the owner's. |
| 51 | `renameToFile` replaces a file that has the new name already, without a word. `makeDir` makes the folders above it too. | SDK | Look first, and never move onto a name that is taken. |
| 52 | A plugin can move a note that is not open, and the tablet shows and opens it in its new folder. | ASSUMED | **Move notes** leaves the open note where it is, and looks for every other one by its code afterwards. |
| 53 | **Add Plugin** takes a package called `InkCross-5.snplg` as an update of InkCross, because the plugin's ID counts and not the file's name. | ASSUMED | A failed download never harms an older package. If the name matters, save as `InkCross.snplg`. |
| 54 | React Native text grows with the tablet's own font size unless `allowFontScaling` is false. The owner found the text of build 4 very large. Whether that was the reason is not known. | SDK (React Native 0.79 source), cause ASSUMED | All text goes through `Words` in `src/screens/ui.tsx`, which ignores the tablet's size and has three of its own. |
| 55 | SD cards and other removable storage are covered by the same file permissions as `Note`, and "the plugin … does not need to handle this differently". | DOC | Nothing more to ask the owner. |
| 56 | Android's `StorageManager` names the card in the tablet without needing an activity, and its folder is `/storage/<name>`. The SDK's own call for this needs an activity (fact 30). | DOC (Android), ASSUMED on the Nomad | `Cards.kt` looks for cards. If it finds none, the folder screen shows only the tablet. |
| 57 | `createNote`, `openFile`, Check and the letter sheet work with a note on an SD card. The docs only ask for a "note file path". The tablet's own change log says that notes keep working on a card. | ASSUMED | The first print to a card is the test. |
| 58 | A file cannot be renamed from the tablet's storage to a card, because they are two file systems. | DOC (Android) | InkCross moves notes only within one storage. The owner moves the others in the tablet's file list, and InkCross finds them by their code. |
| 59 | A rename inside the shared folders works with only the read and write permissions. The spike saved its report that way. Whether `plugin.permission.FILE:DELETE` is ever needed for a move is not documented. | GATE 1 for `Document` | InkCross does not ask for it, and deletes nothing. |
| 60 | The six shared folders and SD cards are all a plugin may read. `Download` and other folders outside them are not covered by any permission. | DOC (fact 12, fact 55) | **Add my files** shows these and nothing else. A file anywhere else has to be moved into one. |
| 61 | Looking through all of those folders with **Look everywhere**, up to 12 levels deep, takes little time on a full tablet or card. Listing has a limit of one minute for each. | ASSUMED | The owner had no complaint about versionCode 8, and nobody has timed it. |
<!-- /copy:facts -->

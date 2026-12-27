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
| `npm run check:native` | Runs the Kotlin page renderer on real Android drawing code, without a tablet |
| `npm run build:spike` | Builds `apps/spike/build/outputs/InkCrossSpike.snplg` and inspects what is inside |
| `npm run bump:spike` | Raises `versionCode`. Do this before every build given to the owner. |
| `npm run build:try-out` | Builds the browser page in `apps/try-out/build`, for trying the handwriting without a tablet |
| `npm run fixtures` | Rewrites the test puzzles in `packages/core/test/fixtures`, and the sample inside the spike |
| `npm run sample` | Draws the sample pages into `docs/sample` |
| `node tools/check-docs.mjs --write` | Copies the rules and facts below from `PLAN.md` |

Needs Node 18 or later, JDK 17, and the Android SDK with platform 35 and build tools 35.0.0. The first build also downloads the NDK. The apps were created with:

```bash
npx @react-native-community/cli init spike \
  --template @supernote-plugin/sn-plugin-template --version 0.79.2
```

## Layout

- `packages/core` is plain TypeScript with no dependencies and no React, Node, DOM or SDK imports. Lint enforces that.
- `apps/spike` is the Gate 1 probe plugin. Its `buildPlugin.sh` is the official script with changes marked `InkCross:`.
- `apps/try-out` is a browser page that runs the real core. It says nothing about how the tablet behaves.
- `.github/workflows/build.yml` checks every push. On `main` it releases the plugin as `spike-<versionCode>`, and skips a number that is already out. So raise the number with `npm run bump:spike` whenever the plugin changes.
- Each package has its own lockfile. Never hoist, because the official build script scans the app's own `node_modules`.

## Where the project is

Phases 0 to 2 are written. **Gate 1 is waiting for the owner's results from the Nomad.** Nothing about device behaviour is confirmed until then.

## What we know, and how well

This is section 3 of `PLAN.md`. Change it there.

<!-- copy:facts -->
**SDK** = read in the SDK or template source. **DOC** = official docs. **FIELD** = reported by other plugin authors on real devices. **ASSUMED** = must be tested.

| # | Fact | Basis | What it means |
|---|---|---|---|
| 1 | Plugins must use React Native 0.79.2 exactly. | DOC | Pin it. Do not upgrade. |
| 2 | The template asks for `sn-plugin-lib` `^0.1.19`, which never resolves to 0.2.x. | SDK | Set it to `0.2.5`. If the Nomad's firmware rejects it, try 0.2.3, which several published plugins use. |
| 3 | Coordinates are page pixels in versions after 0.1.65. | DOC | Do not use `PointUtils`. Get the size from `getPageSize`. |
| 4 | Some pen-up events have carried digitiser units instead of pixels, about 8.45 per pixel. | FIELD | If a point lies outside any possible page, rescale it and log it. |
| 5 | `event_pen_up` delivers an array of strokes. Fast strokes may arrive together. | SDK, FIELD | Always handle the whole array. |
| 6 | JavaScript timers stall while the plugin view is closed. | FIELD | No debounce timers and no overnight downloads. React to buttons and pen events only. |
| 7 | Listeners inside React components die when the view closes. | FIELD | Register them in `index.js`. |
| 8 | Reading a page means saving it first, and that clears the user's undo history. | FIELD | Never save during solving. Only on Check. |
| 9 | Each element added to a note costs about 60–85 ms on a Manta. | FIELD | Print the grid as one background image, not hundreds of lines. |
| 10 | `createNote` accepts a path to a custom template image. | DOC | This is how the grid gets on the page. The required image size is undocumented. |
| 11 | The SDK has no general file-writing function. | SDK, FIELD | Ship a small Kotlin module. |
| 12 | Files outside the plugin's private folder need permission. Only `Document`, `EXPORT`, `INBOX`, `MyStyle`, `Note` and `SCREENSHOT` are covered. | DOC | Declare permissions in `PluginConfig.json` under `uses-permissions`. The build script's generated config omits them. |
| 13 | Plain `http://` requests are refused by the plugin host. | FIELD | HTTPS sources only. |
| 14 | `showType: 1` opens the plugin view. `showType: 0` runs without one. | FIELD | Library uses 1. Check uses 0. |
| 15 | If the Android build fails, the official `buildPlugin.sh` still produces a package, without the native code. | SDK | Patch the script to exit with an error. |
| 16 | The Nomad page is 1404 × 1872 px at 300 ppi. | ASSUMED | Confirm with `getPageSize`. Never hard-code it. |
| 17 | `insertNotePage` also accepts a custom image path. | ASSUMED | The docs only say "template name". Needed for clue pages. Fallback in Phase 3. |
| 18 | Recognition language follows the device setting. The API has no language option. | SDK, FIELD | Another reason to own the A–Z recogniser. |
| 19 | `pluginKey`, the `app.json` name and the `registerComponent` name must be the same. The `package.json` name names the bundle and the package. | SDK | All of them are `InkCrossSpike` in the spike. The package check enforces it. |
| 20 | Files bundled with `require` land in the plugin folder, and fonts land in its `raw/` subfolder with flattened names. | SDK | Find the font through `getPluginDirPath`, and fall back to a system font with a warning. |
| 21 | `getElements` reads the saved file, not the screen, and new elements show only after `saveCurrentNote` and `reloadFile`. | FIELD (Manta, SDK 0.2.3) | Check is: save, read, draw, save, reload. S4 times each step. |
| 22 | Rectangles must be whole numbers, geometry pens must be at least 100 wide, and elements must come from `createElement`. | SDK | Round before calling. |
| 23 | An ordinary React Native `ReactPackage` works in the plugin host when `PluginConfig.json` lists it under `reactPackages`. | FIELD | Our Kotlin module uses that form. |
| 24 | An event subscription's id is the current millisecond, so two registrations in the same millisecond collide. | SDK | Register one pen listener, and do it once. |
| 25 | `requestPermission` answers 0 for deny, 1 for once, 2 for always and -1 for cancelled. Reading or writing without permission gives errors 1503 and 1501. | DOC | Treat anything above 0 as granted. |
| 26 | Device type 4 is the Nomad and 5 is the Manta. Layer 0 is the main layer, -1 the background, and 1 to 3 are custom. | SDK, DOC | Marks go on a custom layer if S7 allows it. |
| 27 | The spike builds on JDK 17 with Gradle 8.13, although the docs ask for JDK 19 or later. | SDK (built here, 26 Dec 2026) | Use JDK 17. |
| 28 | On the owner's Nomad the plugin installs, opens and asks for permissions. | FIELD (owner, 27 Dec 2026, versionCode 2) | SDK 0.2.5 is accepted that far. |
| 29 | That build closed by itself right after the permission questions. The likely cause is `getExternalDirPath`. | ASSUMED | versionCode 3 leaves it out, and reports `hasActivity` to settle it. |
| 30 | `getExternalDirPath`, `getFileList`, `getImageList` and the file selector use `getCurrentActivity()` with no check. If there is no activity they throw on the native thread, where no `catch` of ours sees it. | SDK | Do not call them. A test in the spike enforces it. |
| 31 | An uncaught native exception goes to the tablet's handler for the whole plugin. | SDK (React Native 0.79 source) | Write a line to the private folder before every risky call, so the step can be named and left out next time. |
<!-- /copy:facts -->

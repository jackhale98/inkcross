# InkCross

A handwriting-first crossword app for the Supernote Nomad. The crossword is a note page: you write letters in the squares with the normal pen, and tap **Check** when you want feedback.

It is at an early stage. What exists so far is a test plugin that measures how the tablet behaves, and the shared code that reads puzzles, lays out pages, reads handwriting and checks answers. [PLAN.md](PLAN.md) has the whole plan.

## Install the test plugin

**[Download InkCrossSpike.snplg](../../releases/latest/download/InkCrossSpike.snplg)**, copy it to the Nomad's `MyStyle` folder, then open **Settings → Apps → Plugins → Add Plugin** on the Nomad and select it. The [test steps](apps/spike/README.md#steps-for-the-owner) say what to do next.

GitHub builds the plugin on every push to `main`. Each new build number appears on the [Releases page](../../releases).

## Work on it

Needs Node 18 or later. Building the plugin also needs JDK 17 and the Android SDK.

```bash
npm run setup          # install every package
npm run check          # type checks, lint and tests
npm run build:spike    # the plugin
npm run build:try-out  # a page for trying the handwriting in a browser
```

[CLAUDE.md](CLAUDE.md) lists the other commands and the working rules.

## Licence

MIT. [THIRD_PARTY.md](THIRD_PARTY.md) lists what else is inside. All puzzles here were written for this project.

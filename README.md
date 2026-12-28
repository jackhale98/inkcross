# InkCross

A handwriting-first crossword app for the Supernote Nomad. The crossword is a note page: you write letters in the squares with the normal pen, and tap **Check** when you want feedback.

It is at an early stage. The plugin downloads crosswords from a few free sites, with nearly 3,000 older ones, or takes files of your own from anywhere it may look, prints each one into a note, and checks what you wrote. It reads capitals and small letters, and gets better once you have filled in its letter sheet, which takes about two minutes. Rebus squares work too. You can browse your puzzles by date, difficulty and your own tags, archive the ones you are done with, and keep the notes on an SD card. [PLAN.md](PLAN.md) has the whole plan.

## Install it

**[Download InkCross.snplg](../../releases/latest/download/InkCross.snplg)**, copy it to the Nomad's `MyStyle` folder, then open **Settings → Apps → Plugins → Add Plugin** on the Nomad and select it. The [first steps](apps/supernote/README.md#steps-for-the-owner) say what to do next.

GitHub builds the plugin on every push to `main`. Each new build number appears on the [Releases page](../../releases). From build 5 on, InkCross can fetch the next one itself: tap **More** and then **Look for one**.

## Work on it

Needs Node 18 or later. Building the plugin also needs JDK 17 and the Android SDK.

```bash
npm run setup          # install every package
npm run check          # type checks, lint and tests
npm run build:app      # the plugin
npm run build:try-out  # a page for trying the handwriting in a browser
```

[CLAUDE.md](CLAUDE.md) lists the other commands and the working rules.

## Licence

MIT. [THIRD_PARTY.md](THIRD_PARTY.md) lists what else is inside. All puzzles here were written for this project.

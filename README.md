# InkCross

Crosswords you solve with the pen, on a Supernote Nomad.

Each puzzle is printed into a note of its own. You write in the squares as you would on paper, and tap **Check** when you want to know how you are doing. Nothing pops up while you solve.

| Your puzzles | A printed page | Where they come from |
|---|---|---|
| <img src="docs/screens/library.png" width="260" alt="A list of crosswords with their dates, tags and progress"> | <img src="docs/sample/15x15-page-1.png" width="260" alt="A 15 by 15 grid with every clue on the same page"> | <img src="docs/screens/sites.png" width="260" alt="A list of sites, each with buttons to get puzzles"> |

*These pictures were made on a computer from the app's own code, with made-up puzzles. On the tablet the lettering looks a little different.*

## What it does

- **Finds puzzles.** It downloads from seven free sites, with nearly 3,000 older puzzles between them. You can also choose `.puz` and `.ipuz` files of your own, from the tablet, an SD card or a `.zip`.
- **Prints them.** A weekday puzzle usually fits on one page with all its clues. Large ones take up to three.
- **Reads your writing.** Check puts a small triangle on a wrong letter, and a "?" where it cannot tell what you wrote. It never looks at the answer to guess your letter.
- **Learns your hand.** Fill in the letter sheet once, which takes about two minutes. It reads capitals and small letters, and whole words in rebus squares.
- **Keeps your puzzles in order.** Browse by date, progress, difficulty or your own tags. Archive the ones you are done with. Choose the folder for your notes, also on an SD card.

## Install it

1. **[Download InkCross.snplg](../../releases/latest/download/InkCross.snplg)** and copy it to the Nomad's `MyStyle` folder.
2. On the Nomad, open **Settings → Apps → Plugins → Add Plugin** and select it.
3. Open any note and tap **InkCross** in the toolbar.

The [guide](apps/supernote/README.md) goes on from there. For later versions, tap **More** and then **Look for one**. All of them are on the [Releases page](../../releases).

## Good to know

- InkCross is at an early stage. We have tried it on one Nomad, and not on a Manta or any other model.
- It does not reveal answers, time you or keep statistics yet, and it cannot read `.jpz` files.
- A puzzle that comes with locked answers, or with none, can be solved but not checked.
- It does not work with the New York Times, or with anything behind a login or a paywall.
- The puzzles belong to the people who made them. Please keep them for your own solving.

## Privacy

There is no account and no tracking. Your writing is read on the tablet, and InkCross sends it nowhere. It goes online only when you tap a button: to the sites you choose, and to GitHub for new versions.

InkCross keeps a second copy of its library in `Document/Crosswords/Backup`, with the letters it learned from you. If your tablet syncs its `Document` folder, that copy goes along.

## Documents

| Document | For |
|---|---|
| [Guide](apps/supernote/README.md) | Using InkCross, and what to do when something goes wrong |
| [PLAN.md](PLAN.md) | The whole plan: what is built, what is next, and what we know about the tablet |
| [CLAUDE.md](CLAUDE.md) | Working rules and every command |
| [Gate 1](docs/gate-1.md), [Gate 2](docs/gate-2.md), [Gate 3](docs/gate-3.md) | What came out of trying it on the Nomad |
| [The letter network](tools/letter-model/README.md) | How the letter reader is trained, and how well it reads |
| [The probe plugin](apps/spike/README.md) | Measuring what a Supernote does |

## Work on it

You need Node 18 or later. Building the plugin also takes JDK 17 and the Android SDK.

```bash
npm run setup          # install every package
npm run check          # type checks, lint and tests
npm run build:app      # the plugin
npm run build:try-out  # a page for trying the handwriting in a browser
```

GitHub runs the same checks on every push to `main`, and releases each new build number.

## Licence

MIT. [THIRD_PARTY.md](THIRD_PARTY.md) lists what else is inside. All puzzles in this repository were written for it.

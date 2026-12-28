import { pageLinkSource } from './builders';
import { addDays } from './days';
import type { PuzzleSource } from './types';

/**
 * The sources InkCross comes with. All are off until the owner turns them on. Adding one takes an entry
 * here, after looking at the site's robots.txt and terms: see section 5 of PLAN.md. Left out on purpose:
 * the Universal mirror and Crosshare, whose robots rules turn away apps, and everything behind a paywall.
 */
export const SOURCES: readonly PuzzleSource[] = [
  pageLinkSource({
    info: {
      id: 'quigley',
      name: 'Brendan Emmett Quigley',
      homepage: 'https://brendanemmettquigley.com/',
      about: 'New crosswords on Mondays and Thursdays.',
      kind: 'regular',
      hosting: 'publisher',
      enabledByDefault: false,
    },
    pageUrl: 'https://brendanemmettquigley.com/feed/',
  }),
  pageLinkSource({
    info: {
      id: 'puzzle-pit',
      name: 'The Puzzle Pit',
      homepage: 'https://thepuzzlepit.com/',
      about: 'A new crossword on Mondays, often about metal music.',
      kind: 'regular',
      hosting: 'publisher',
      enabledByDefault: false,
    },
    pageUrl: 'https://thepuzzlepit.com/feed/',
    match: /\.(zip|i?puz)$/i,
  }),
  pageLinkSource({
    info: {
      id: 'canuck',
      name: 'Canuck Crosswords',
      homepage: 'https://ronammirante.github.io/Canuck_Crosswords/',
      about: 'A new crossword with Canadian answers on Fridays, by Ron Ammirante.',
      kind: 'regular',
      hosting: 'publisher',
      enabledByDefault: false,
    },
    pageUrl: 'https://ronammirante.github.io/Canuck_Crosswords/',
  }),
  pageLinkSource({
    info: {
      id: 'kegler',
      name: 'Kegler’s Kryptics',
      homepage: 'https://kegler.gitlab.io/',
      about: 'A collection of cryptic crosswords by Ron Sweet.',
      kind: 'collection',
      hosting: 'publisher',
      enabledByDefault: false,
    },
    pageUrl: 'https://kegler.gitlab.io/Block_style/',
  }),
  pageLinkSource({
    info: {
      id: 'muller',
      name: 'Muller Monthly Music Meta',
      homepage: 'https://pmxwords.com/',
      about: 'This year’s music crosswords by Pete Muller, one a month. Each hides one more answer to find.',
      kind: 'collection',
      hosting: 'publisher',
      enabledByDefault: false,
    },
    // There is a page for each year, and a new one starts with the first puzzle in the course of January.
    pageUrl: today => `https://pmxwords.com/${addDays(today, -31).slice(0, 4)}-puzzles/`,
  }),
];

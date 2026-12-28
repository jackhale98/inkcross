import { pageLinkSource } from './builders';
import { addDays } from './days';
import type { PuzzleSource } from './types';

/** For WordPress sites, whose feed has a page for every ten puzzles. */
const feedPages = (feed: string) => (n: number) => (n === 1 ? feed : `${feed}?paged=${n}`);
const onePage = (url: string) => (n: number) => (n === 1 ? url : undefined);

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
      about: 'New crosswords on Mondays and Thursdays, and nearly 2,000 older ones.',
      kind: 'regular',
      hosting: 'publisher',
      enabledByDefault: false,
    },
    page: feedPages('https://brendanemmettquigley.com/feed/'),
    // The files of before 2023 or so. The site itself links there.
    hosts: ['beq.crosswordnexus.com'],
  }),
  pageLinkSource({
    info: {
      id: 'puzzle-pit',
      name: 'The Puzzle Pit',
      homepage: 'https://thepuzzlepit.com/',
      about: 'A new crossword on Mondays, often about metal music, and over 100 older ones.',
      kind: 'regular',
      hosting: 'publisher',
      enabledByDefault: false,
    },
    page: feedPages('https://thepuzzlepit.com/feed/'),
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
    page: onePage('https://ronammirante.github.io/Canuck_Crosswords/'),
  }),
  pageLinkSource({
    info: {
      id: 'cru',
      name: 'Cru Cryptics',
      homepage: 'https://www.fleetingimage.com/wij/puzzles/cru/',
      about: 'Over 230 cryptic crosswords that members of a puzzle forum made for each other, kept by Will Johnston.',
      kind: 'collection',
      hosting: 'publisher',
      enabledByDefault: false,
    },
    page: onePage('https://www.fleetingimage.com/wij/puzzles/cru/'),
  }),
  pageLinkSource({
    info: {
      id: 'weyer',
      name: 'Steve Weyer',
      homepage: 'https://communicrossings.com/crosswords-weyer',
      about: 'Over 350 crosswords of all sizes, many of them small.',
      kind: 'collection',
      hosting: 'publisher',
      enabledByDefault: false,
    },
    // This year has no number in its address. The page of 2022 also has everything before it.
    page: (n, today) => {
      const year = Number(today.slice(0, 4)) + 1 - n;
      return n === 1 ? 'https://communicrossings.com/crosswords-weyer' : year >= 2022 ? `https://communicrossings.com/crosswords-weyer-${year}` : undefined;
    },
  }),
  pageLinkSource({
    info: {
      id: 'kegler',
      name: 'Kegler’s Kryptics',
      homepage: 'https://kegler.gitlab.io/',
      about: 'About 90 cryptic crosswords by Ron Sweet.',
      kind: 'collection',
      hosting: 'publisher',
      enabledByDefault: false,
    },
    page: onePage('https://kegler.gitlab.io/Block_style/'),
  }),
  pageLinkSource({
    info: {
      id: 'muller',
      name: 'Muller Monthly Music Meta',
      homepage: 'https://pmxwords.com/',
      about: 'Music crosswords by Pete Muller, one a month since 2023. Each hides one more answer to find.',
      kind: 'collection',
      hosting: 'publisher',
      enabledByDefault: false,
    },
    // There is a page for each year, and a new one starts with the first puzzle in the course of January.
    page: (n, today) => {
      const year = Number(addDays(today, -31).slice(0, 4)) + 1 - n;
      return year >= 2023 ? `https://pmxwords.com/${year}-puzzles/` : undefined;
    },
  }),
];

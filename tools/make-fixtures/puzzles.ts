// Original puzzles, written for InkCross. The grids were filled from common words by a small search
// program, and every clue was written for this project. MIT, like the rest of the repository.
import { buildFromRows } from '../../packages/core/test/grids';
import { random } from '../../packages/core/test/helpers';
import type { Puzzle } from '../../packages/core/src';

function make(title: string, rows: string[], across: string[], down: string[], extra: Partial<Puzzle> = {}): Puzzle {
  const find = (list: string[], n: number, word: string) => {
    const head = `${n} ${word}: `;
    const line = list.find(l => l.startsWith(head));
    if (!line) throw new Error(`${title}: no clue for ${head}`);
    return line.slice(head.length);
  };
  const puzzle = buildFromRows(rows, (n, dir, word) => find(dir === 'across' ? across : down, n, word), {
    title,
    author: 'InkCross',
    copyright: '© 2026 InkCross contributors, MIT licence',
    ...extra,
  });
  if (puzzle.clues.length !== across.length + down.length) throw new Error(`${title}: some clues have no word`);
  return puzzle;
}

export const five = make(
  'Tiny One',
  ['CAMP#', 'ALERT', 'RATIO', 'ERROR', '#MORE'],
  ['1 CAMP: Sleep under canvas', '5 ALERT: Wide awake', '7 RATIO: Two to one, for example', '8 ERROR: Slip', '9 MORE: What Oliver Twist asked for'],
  ['1 CARE: Look after, with “for”', '2 ALARM: Morning noise', '3 METRO: Paris underground', '4 PRIOR: Earlier', '6 TORE: Ripped'],
);

export const nine = make(
  'Lunch Break',
  ['CHIP##ASK', 'HONOR#BON', 'ANGLE#ONE', '###IMMUNE', '#SOCIETY#', 'CEMENT###', 'ATE#DRAMA', 'RUG#SEVEN', 'SPA##SEND'],
  [
    '1 CHIP: Small piece of silicon',
    '5 ASK: Pop the question',
    '8 HONOR: Keep, as a promise',
    '10 BON: “___ voyage!”',
    '11 ANGLE: Go fishing',
    '12 ONE: Number of players in solitaire',
    '13 IMMUNE: Not going to catch it',
    '15 SOCIETY: It may be high or secret',
    '17 CEMENT: Make permanent',
    '18 ATE: Had lunch',
    '19 DRAMA: Stage work, or office trouble',
    '23 RUG: Floor covering',
    '24 SEVEN: Number of ancient wonders',
    '25 SPA: Place to be pampered',
    '26 SEND: Email button',
  ],
  [
    '1 CHA: Dance step, often said three times',
    '2 HON: Sweetie',
    '3 ING: Ending for walk or talk',
    '4 POLICE: They answer emergency calls',
    '5 ABOUT: More or less',
    '6 SONNY: Cher’s singing partner',
    '7 KNEE: Joint above the shin',
    '9 REMINDS: Jogs the memory of',
    '14 METRES: A hundred of them make a sprint',
    '15 SETUP: Arrangement',
    '16 OMEGA: Last of the Greek letters',
    '17 CARS: Traffic, mostly',
    '20 AVE: St. crosser, on a map',
    '21 MEN: Chess pieces',
    '22 AND: Plus',
  ],
);

export const fifteen = make(
  'First Page',
  [
    'TOFU#CARB##AWAY',
    'OPEN#ALOE#SLOPE',
    'PULL#MEAL#PLOTS',
    '#SLIDE#DISH####',
    '###KEROSENE#AND',
    'SIDEBAR#FORESEE',
    'TOO#TSAR#WEASEL',
    'ODOR##LED##RUDE',
    'LIMITS#DIME#MET',
    'ENEMIES#CONCEDE',
    'NED#PRESERVE###',
    '####PART#TYLER#',
    'PASTE#MAYA#EYED',
    'ASKED#OVER#BREE',
    'SKIN##NETS#SELF',
  ],
  [
    '1 TOFU: Block of bean curd',
    '5 CARB: Bread or pasta, to a dieter',
    '9 AWAY: Not playing at home',
    '13 OPEN: Ready for customers',
    '14 ALOE: Plant that soothes a sunburn',
    '15 SLOPE: Place for a skier',
    '16 PULL: Sign on a door that people push anyway',
    '17 MEAL: Breakfast, lunch or dinner',
    '18 PLOTS: Gardeners’ patches, or novelists’ plans',
    '19 SLIDE: Playground ride that needs no batteries',
    '21 DISH: Something for the sink after supper',
    '23 KEROSENE: Fuel for a camping lantern',
    '25 AND: Word between salt and pepper',
    '28 SIDEBAR: Private chat between a judge and the lawyers',
    '31 FORESEE: Predict',
    '33 TOO: As well',
    '34 TSAR: Ivan the Terrible, for one',
    '36 WEASEL: It goes “pop” in a nursery rhyme',
    '37 ODOR: Reason to open a window',
    '39 LED: Was in front',
    '41 RUDE: Likely to talk with a full mouth',
    '42 LIMITS: Speed signs show them',
    '45 DIME: Coin smaller than a nickel but worth twice as much',
    '48 MET: Came across',
    '49 ENEMIES: Cats and dogs, in most cartoons',
    '51 CONCEDE: Admit defeat',
    '53 NED: Flanders who lives next door to Homer Simpson',
    '54 PRESERVE: Turn cucumbers into pickles, say',
    '56 PART: Role in a play, or line in a hairdo',
    '57 TYLER: John who became the tenth US president',
    '60 PASTE: What follows “copy” on a computer',
    '64 MAYA: Poet Angelou',
    '66 EYED: Looked over',
    '68 ASKED: Put a question to',
    '69 OVER: Finished',
    '70 BREE: Town with the Prancing Pony inn, in <i>The Lord of the Rings</i>',
    '71 SKIN: The body’s largest organ',
    '72 NETS: Goalkeepers stand in front of them',
    '73 SELF: Word before service or esteem',
  ],
  [
    '1 TOP: Toy that spins until it falls over',
    '2 OPUS: Numbered work by a composer',
    '3 FELL: Took a tumble',
    '4 UNLIKE: Take back a thumbs-up online',
    '5 CAMERAS: Most phones have two or three of them',
    '6 ALE: Pub pint',
    '7 ROADS: They all lead to Rome, it is said',
    '8 BELIEF: Something held, but not in the hand',
    '9 ALL: The whole lot',
    '10 WOO: Try to win with flowers and poetry',
    '11 APT: Suitable',
    '12 YES: “I do,” in other words',
    '15 SPHERE: Ball or globe',
    '20 DEBT: What a borrower is in',
    '22 SNOW: Flakes that fall without a sound',
    '24 ORAL: Kind of exam with nothing to write down',
    '25 ASSUME: Take for granted',
    '26 NEEDED: Could not do without',
    '27 DELETE: Key for getting rid of a mistake',
    '28 STOLEN: Like some bases in baseball',
    '29 IODINE: Element often added to table salt',
    '30 DOOMED: Certain to end badly',
    '32 EAR: Place for a carpenter’s pencil when both hands are full',
    '35 RED: Color of a stop sign',
    '38 RIM: Edge of a glass',
    '40 DICE: A pair of them can show anything from two to twelve',
    '43 TIPPED: Left a little extra for the waiter',
    '44 SERA: Evening in Italy',
    '46 MORTARS: Partners of pestles',
    '47 ENVY: Green-eyed feeling',
    '50 SERMON: Talk given from a pulpit',
    '52 CELEBS: People that gossip magazines write about',
    '55 STAVE: Five lines for writing music on',
    '58 EYRE: Jane who fell for Mr. Rochester',
    '59 REEL: Angler’s winder',
    '60 PAS: Ballet steps',
    '61 ASK: Inquire',
    '62 SKI: One of a pair on a chairlift',
    '63 TEN: Number of pins in a bowling lane',
    '65 YET: So far',
    '67 DEF: Letters on the number 3 of a phone',
  ],
);

/** The letters mean nothing here. It has the size, word count and clue lengths of a Sunday puzzle. */
export function synthetic(pattern: string[], seed: number): Puzzle {
  const rnd = random(seed);
  const letters = 'EEEEAAAIIOOTTTNNNSSSRRRLLDDHHCCMMPPUUGGBBFYWKVXZJQ';
  const rows = pattern.map(r => r.replace(/\./g, () => letters[Math.floor(rnd() * letters.length)]!));
  const texts = [...fifteen.clues, ...nine.clues].map(c => c.text);
  return buildFromRows(rows, () => texts[Math.floor(rnd() * texts.length)]!, { title: `Synthetic ${rows[0]!.length}×${rows.length}`, author: 'InkCross' });
}

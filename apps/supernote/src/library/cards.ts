import {nativeModule, type Card} from '../host/native';
import {cardOf} from './paths';

/** The SD cards and USB drives that are in the tablet now. */
export const cards = (): Promise<Card[]> =>
  nativeModule()
    .listCards()
    .catch(() => []);

/** True when this is on a card that is not in the tablet. A path on the tablet itself is never out. */
export async function isOut(path: string): Promise<boolean> {
  const card = cardOf(path);
  return card !== undefined && !(await cards()).some(c => c.id === card);
}

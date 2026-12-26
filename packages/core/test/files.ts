import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { parsePuzzle, type ParsedPuzzle } from '../src';

const folder = join(__dirname, 'fixtures');
export const fixtureNames = readdirSync(folder).sort();
export const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(join(folder, name)));
export const open = (name: string): ParsedPuzzle => parsePuzzle(fixture(name), { sourceId: 'test' });

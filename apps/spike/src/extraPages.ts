import type {PageDrawing} from '@inkcross/core';

import type {FontPaths} from './native';

/** Pages 2 and on: what a real puzzle would look like. */
export async function extraPages(width: number, height: number, _fonts: FontPaths): Promise<PageDrawing[]> {
  return [
    {
      width,
      height,
      items: [
        {kind: 'text', x: 60, y: 120, size: 44, text: 'Page 2', bold: true, gray: 0},
        {kind: 'text', x: 60, y: 180, size: 30, text: 'If you can read this, clue pages can be added.', gray: 0},
      ],
    },
  ];
}

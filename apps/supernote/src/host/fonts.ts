import {Image} from 'react-native';

import {nativeModule, type FontPaths} from './native';

/**
 * Naming the files here is what puts them in the package. Android bundles place them in `raw/` with
 * flattened names, and `resolveAssetSource` says where this build expects to find each one.
 */
const FILES = {
  regular: require('../../assets/fonts/ArchivoNarrow-Regular.ttf'),
  bold: require('../../assets/fonts/ArchivoNarrow-Bold.ttf'),
  italic: require('../../assets/fonts/ArchivoNarrow-Italic.ttf'),
  boldItalic: require('../../assets/fonts/ArchivoNarrow-BoldItalic.ttf'),
} as const;

/** An empty path makes the renderer fall back to the tablet's own font, and say so. */
export async function findFonts(dir: string): Promise<FontPaths> {
  const find = async (face: keyof typeof FILES): Promise<string> => {
    const uri = Image.resolveAssetSource(FILES[face])?.uri ?? '';
    const options = [`${dir}/raw/assets_fonts_archivonarrow${face.toLowerCase()}.ttf`, uri.replace(/^file:\/\//, '')];
    for (const path of options) {
      if (path.startsWith('/') && (await nativeModule().exists(path))) {
        return path;
      }
    }
    return '';
  };
  return {regular: await find('regular'), bold: await find('bold'), italic: await find('italic'), boldItalic: await find('boldItalic')};
}

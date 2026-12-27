import {Image} from 'react-native';

/**
 * Naming the files here is what puts them in the package. Android bundles place them in `raw/` with
 * flattened names, and `resolveAssetSource` says where this build expects to find each one.
 */
const FILES = {
  Regular: require('../assets/fonts/ArchivoNarrow-Regular.ttf'),
  Bold: require('../assets/fonts/ArchivoNarrow-Bold.ttf'),
  Italic: require('../assets/fonts/ArchivoNarrow-Italic.ttf'),
  BoldItalic: require('../assets/fonts/ArchivoNarrow-BoldItalic.ttf'),
} as const;

export type Face = keyof typeof FILES;

export function expectedFontPath(face: Face): string {
  const uri = Image.resolveAssetSource(FILES[face])?.uri ?? '';
  return uri.startsWith('file://') ? uri.slice('file://'.length) : uri;
}

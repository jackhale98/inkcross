import {NativeModules} from 'react-native';

export interface FontPaths {
  regular: string;
  bold: string;
  italic: string;
  boldItalic: string;
}

export interface FoundFile {
  path: string;
  name: string;
  size: number;
  /** Milliseconds since 1970. */
  modified: number;
}

export interface Card {
  /** The name of its folder in /storage. */
  id: string;
  /** What the tablet calls it. */
  name: string;
}

export interface ImageMatch {
  sameSize: boolean;
  fractionOver64?: number;
}

export interface NativeDownload {
  /** Any status is an answer, also 404. */
  status: number;
  finalUrl: string;
  /** Only content-type, etag, last-modified and retry-after. */
  headers: Record<string, string>;
  base64: string;
}

/** The parts of packages/host-android/src/main/java/com/inkcross/host/InkCrossNativeModule.kt used here. */
export interface HostNative {
  API?: number;
  exists(path: string): Promise<boolean>;
  /** Null when there is no such file. */
  readText(path: string): Promise<string | null>;
  /** Base64. Refuses files larger than `maxBytes`. */
  readFile(path: string, maxBytes: number): Promise<string>;
  /** All or nothing: a crash never leaves half a file. Makes the folder if needed. */
  writeText(path: string, text: string): Promise<number>;
  appendText(path: string, text: string): Promise<number>;
  /** Also looks into .zip files. What is in one has a path such as "/…/pack.zip!/a.puz", which `readFile` understands. */
  listFiles(root: string, depth: number, endings: string[], limit: number): Promise<FoundFile[]>;
  /** Names of the folders directly in `root`. */
  listFolders(root: string, limit: number): Promise<string[]>;
  /** What is in the tablet now. Uses no activity, unlike the SDK's own call. */
  listCards(): Promise<Card[]>;
  /** Only ever deletes page pictures in the plugin's own `print` folder. */
  clearPrints(dir: string): Promise<number>;
  renderPng(pageJson: string, fontsJson: string, path: string): Promise<{fontProblems?: string}>;
  measureText(texts: string[], size: number, bold: boolean, italic: boolean, fontsJson: string): Promise<number[]>;
  compareImages(pathA: string, pathB: string): Promise<ImageMatch>;
  /** For each letter, the network's scores and then its features. Null for a dot. */
  readLetters(net: string, letters: number[][][]): Promise<(number[] | null)[]>;
  /** HTTPS only. Rejects when no answer came, with the name of the exception as its code. */
  download(url: string, headers: Record<string, string>, timeoutMs: number, maxBytes: number): Promise<NativeDownload>;
  /** The same into a file, which appears only if its hash is right. Rejects for any status but 200. */
  downloadTo(url: string, headers: Record<string, string>, timeoutMs: number, maxBytes: number, sha256: string, path: string): Promise<number>;
  toast(message: string): Promise<boolean>;
  deviceInfo(): Promise<Record<string, unknown>>;
  delay(ms: number): Promise<boolean>;
}

/** What the Kotlin side must at least offer. See API in InkCrossNativeModule.kt. */
const NEEDED = 7;

export function nativeModule(): HostNative {
  const found = NativeModules.InkCrossNative as HostNative | undefined;
  if (!found) {
    throw new Error('Part of InkCross did not load. Restart the tablet, then install InkCross again if that does not help.');
  }
  if ((found.API ?? 1) < NEEDED) {
    // The tablet can keep the code of an earlier version in memory after an update.
    throw new Error('InkCross was updated. Restart the tablet to finish.');
  }
  return found;
}

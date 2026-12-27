import {NativeModules} from 'react-native';

export interface FontPaths {
  regular: string;
  bold: string;
  italic: string;
  boldItalic: string;
}

export interface NativeDownload {
  status: number;
  finalUrl: string;
  sha256: string;
  size: number;
  base64: string;
}

export interface ImageMatch {
  widthA: number;
  heightA: number;
  widthB: number;
  heightB: number;
  sameSize: boolean;
  fractionOver8?: number;
  fractionOver64?: number;
  worst?: number;
}

/** See android/app/src/main/java/com/inkcross/host/InkCrossNativeModule.kt. */
export interface InkCrossNative {
  deviceInfo(): Promise<Record<string, unknown>>;
  lastExits(): Promise<Record<string, unknown>[]>;
  readText(path: string): Promise<string | null>;
  readBase64(path: string): Promise<string | null>;
  writeText(path: string, text: string): Promise<number>;
  appendText(path: string, text: string): Promise<number>;
  writeBase64(path: string, base64: string): Promise<number>;
  sha256Base64(base64: string): Promise<string>;
  renderPng(pageJson: string, fontsJson: string, path: string): Promise<Record<string, unknown>>;
  measureText(texts: string[], size: number, bold: boolean, italic: boolean, fontsJson: string): Promise<number[]>;
  compareImages(pathA: string, pathB: string): Promise<ImageMatch>;
  download(url: string, headers: Record<string, string>, timeoutMs: number, maxBytes: number): Promise<NativeDownload>;
  delay(ms: number): Promise<boolean>;
  toast(message: string): Promise<boolean>;
}

export function nativeModule(): InkCrossNative {
  const found = NativeModules.InkCrossNative as InkCrossNative | undefined;
  if (!found) {
    throw new Error('The native part of the plugin did not load.');
  }
  return found;
}

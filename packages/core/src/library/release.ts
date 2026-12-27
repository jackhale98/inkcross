/** Reads what GitHub says about the newest build. See .github/workflows/build.yml for how one gets there. */

export interface Release {
  build: number;
  url: string;
  size: number;
  /** Lower case hex. GitHub works it out when the file is uploaded. */
  sha256: string;
}

export const REPOSITORY = 'jackhale98/inkcross';
export const NEWEST_RELEASE = `https://api.github.com/repos/${REPOSITORY}/releases/latest`;
const PACKAGE = 'InkCross.snplg';
/** It passes through the tablet's memory. The package is about 7 MB. */
export const MAX_PACKAGE = 30 * 1024 * 1024;

/** Null when this does not describe a build of ours, with everything needed to check the download. */
export function readRelease(text: string): Release | null {
  let data: { tag_name?: unknown; assets?: unknown } | null;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const build = /^build-(\d{1,6})$/.exec(String(data?.tag_name))?.[1];
  const assets: unknown[] = Array.isArray(data?.assets) ? (data!.assets as unknown[]) : [];
  const file = assets.find(a => (a as { name?: unknown } | null)?.name === PACKAGE) as Record<string, unknown> | undefined;
  const sha256 = /^sha256:([0-9a-f]{64})$/i.exec(String(file?.digest))?.[1]?.toLowerCase();
  const url = `https://github.com/${REPOSITORY}/releases/download/build-${build}/${PACKAGE}`;
  const size = file?.size;
  if (!build || !sha256 || file?.browser_download_url !== url) return null;
  if (typeof size !== 'number' || !(size > 0 && size <= MAX_PACKAGE)) return null;
  return { build: Number(build), url, size, sha256 };
}

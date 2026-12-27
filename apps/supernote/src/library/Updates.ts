import {MAX_PACKAGE, NEWEST_RELEASE, readRelease, SourceError, utf8Decode, type HttpClient, type Release} from '@inkcross/core';

import {errorText} from '../host/errors';
import {tabletHttp, tabletSave} from '../host/http';
import {note} from '../host/log';
import {MY_STYLE} from './paths';

/**
 * Newer builds from the project's own page on GitHub. The tablet has no way for a plugin to install
 * anything, so this only puts the package where the tablet's settings look for it.
 */
export class Updates {
  /** The newest one we have heard of, if it is newer than this one. */
  newer: Release | null = null;
  private asked = '';

  constructor(private readonly build: number, private readonly http: HttpClient = tabletHttp) {}

  /** Null when there is nothing newer. */
  async look(): Promise<Release | null> {
    const {status, bytes} = await this.http.get({url: NEWEST_RELEASE, headers: {Accept: 'application/vnd.github+json'}, maxBytes: 1024 * 1024});
    if (status === 403 || status === 429) {
      throw new SourceError('rate-limited', 'GitHub asks apps to wait. Try again in an hour.');
    }
    // 404 is a project without any release.
    const release = status === 200 ? readRelease(utf8Decode(bytes) ?? '') : null;
    if (!release && status !== 404) {
      throw new SourceError('layout-changed', 'GitHub gave an answer that InkCross does not understand. You can still download a new version by hand.');
    }
    this.newer = release && release.build > this.build ? release : null;
    return this.newer;
  }

  /** While the owner is getting puzzles anyway, and at most once a day. Trouble is not worth a message. */
  async glance(day: string): Promise<Release | null> {
    if (this.asked !== day) {
      this.asked = day;
      await this.look().catch(e => note(`looking for a new version failed: ${errorText(e)}`));
    }
    return this.newer;
  }

  /** Returns where the package is. It has a name of its own, so nothing is ever replaced. */
  async fetch({url, sha256, build}: Release): Promise<string> {
    const path = `${MY_STYLE}/InkCross-${build}.snplg`;
    await tabletSave(url, sha256, MAX_PACKAGE, path);
    return path;
  }
}

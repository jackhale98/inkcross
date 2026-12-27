import {defaultSettings, readSettings, type Settings} from '@inkcross/core';

import {nativeModule} from '../host/native';

const FILE = 'settings.json';

/** What the owner chose: in the plugin's folder, with a second copy next to the copy of the library. */
export class Preferences {
  settings: Settings = defaultSettings();
  /** Nothing was chosen on this install yet, so an earlier one may still have a say. */
  private fresh = true;
  private merged = false;

  constructor(private readonly dir: string, private readonly copyDir: string) {}

  private read = async (folder: string): Promise<Settings | null> => {
    const text = await nativeModule()
      .readText(`${folder}/${FILE}`)
      .catch(() => null);
    return text ? readSettings(text) : null;
  };
  private save = () => nativeModule().writeText(`${this.dir}/${FILE}`, JSON.stringify(this.settings));

  async load(): Promise<void> {
    const saved = await this.read(this.dir);
    this.settings = saved ?? this.settings;
    this.fresh = !saved;
  }

  /** Once files may be read: takes in what an earlier install left behind. */
  async merge(): Promise<void> {
    if (this.merged) {
      return;
    }
    this.merged = true;
    const copy = this.fresh ? await this.read(this.copyDir) : null;
    if (copy) {
      await this.set(copy);
    }
  }

  async set(change: Partial<Settings>): Promise<void> {
    this.settings = {...this.settings, ...change};
    this.fresh = false;
    await this.save();
  }

  /** Only after `merge`, or the copy could lose something. */
  async writeCopy(): Promise<void> {
    if (this.merged && !this.fresh) {
      await nativeModule().writeText(`${this.copyDir}/${FILE}`, JSON.stringify(this.settings));
    }
  }
}

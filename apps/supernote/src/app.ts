import config from '../PluginConfig.json';
import {Checker} from './check/Checker';
import {SupernoteHost} from './host/SupernoteHost';
import {SupernotePage} from './host/SupernotePage';
import {LibraryApp} from './library/LibraryApp';

/** One of each for as long as the plugin runs, however often its view opens. */
export const app = new LibraryApp(new SupernoteHost(), `${config.versionName}-${config.versionCode}`);
export const checker = new Checker(app, new SupernotePage());

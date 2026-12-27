/**
 * Buttons and listeners live here, at module scope: listeners inside React components die when the
 * plugin view closes.
 *
 * @format
 */
import {AppRegistry, Image} from 'react-native';
import {PluginManager} from 'sn-plugin-lib';

import App from './App';
import {name as appName} from './app.json';
import {viewState} from './src/screens/shown';

AppRegistry.registerComponent(appName, () => App);

PluginManager.init();

const LIBRARY = 7201;

PluginManager.registerButton(1, ['NOTE'], {
  id: LIBRARY,
  name: 'InkCross',
  icon: Image.resolveAssetSource(require('./assets/icon.png')).uri,
  showType: 1,
}).catch(e => console.warn(`InkCross button: ${e}`));

PluginManager.registerPluginLifeListener({
  onMsg(message) {
    viewState(message?.state);
  },
});

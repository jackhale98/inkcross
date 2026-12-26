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
import {check, onPenUp, onViewState} from './src/check';

AppRegistry.registerComponent(appName, () => App);

PluginManager.init();

const OPEN = 7101;
const CHECK = 7102;

const button = (id, name, icon, showType) =>
  PluginManager.registerButton(1, ['NOTE'], {
    id,
    name,
    icon: Image.resolveAssetSource(icon).uri,
    showType,
  }).catch(e => console.warn(`${name}: ${e}`));

button(OPEN, 'InkCross Spike', require('./assets/icon.png'), 1);
button(CHECK, 'Spike Check', require('./assets/check.png'), 0);

PluginManager.registerButtonListener({
  onButtonPress(event) {
    if (event?.id === CHECK) {
      check('toolbar');
    }
  },
});

PluginManager.registerPluginLifeListener({
  onMsg(message) {
    onViewState(message?.data?.state);
  },
});

PluginManager.registerEventListener('event_pen_up', 1, {
  onMsg(elements) {
    onPenUp(elements);
  },
});

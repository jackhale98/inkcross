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
import {checker} from './src/app';
import {penUp} from './src/host/SupernotePage';
import {viewState} from './src/screens/shown';

AppRegistry.registerComponent(appName, () => App);

PluginManager.init();

const LIBRARY = 7201;
const CHECK = 7202;
const CHECK_THESE = 7203;
const TOOLBAR = 1;
const LASSO = 2;

const button = (where, id, name, icon, more) =>
  PluginManager.registerButton(where, ['NOTE'], {id, name, icon: Image.resolveAssetSource(icon).uri, ...more}).catch(e =>
    console.warn(`${name}: ${e}`),
  );

button(TOOLBAR, LIBRARY, 'InkCross', require('./assets/icon.png'), {showType: 1});
button(TOOLBAR, CHECK, 'Check', require('./assets/check.png'), {showType: 0});
// 0 is handwriting: the button only shows when there is some in the lasso.
button(LASSO, CHECK_THESE, 'Check these', require('./assets/check.png'), {showType: 0, editDataTypes: [0]});

PluginManager.registerButtonListener({
  onButtonPress(event) {
    if (event?.id === CHECK || event?.id === CHECK_THESE) {
      checker.check(event.id === CHECK_THESE);
    }
  },
});

// Only counted, never kept: it tells Check that somebody wrote while it was busy.
PluginManager.registerEventListener('event_pen_up', 1, {onMsg: penUp});

PluginManager.registerPluginLifeListener({
  onMsg(message) {
    viewState(message?.state);
  },
});

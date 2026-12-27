const path = require('path');
const {getDefaultConfig, mergeConfig} = require('@react-native/metro-config');

const core = path.resolve(__dirname, '../../packages/core');

/**
 * Core is read straight from its TypeScript source. It has no runtime dependencies, so every bare
 * import (including Babel's helpers) resolves from this app's own node_modules.
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const config = {
  watchFolders: [path.join(core, 'src')],
  resolver: {
    useWatchman: !process.env.CI,
    nodeModulesPaths: [path.join(__dirname, 'node_modules')],
    extraNodeModules: {'@inkcross/core': path.join(core, 'src')},
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);

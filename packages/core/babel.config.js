// Used by Jest only. The apps compile core with their own Babel presets.
module.exports = {
  presets: [
    ['@babel/preset-env', {targets: {node: '18'}}],
    '@babel/preset-typescript',
  ],
};

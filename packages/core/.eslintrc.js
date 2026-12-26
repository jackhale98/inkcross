module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  plugins: ['@typescript-eslint'],
  extends: ['eslint:recommended', 'plugin:@typescript-eslint/recommended'],
  env: {es2020: true},
  overrides: [
    {
      files: ['src/**/*.ts'],
      rules: {
        // Core stays pure: no React, Node, DOM or SDK imports. (tsconfig also withholds their types.)
        'no-restricted-syntax': ['error', {selector: 'ImportDeclaration[source.value=/^[^.]/]', message: 'packages/core has no runtime dependencies.'}],
        'no-restricted-globals': ['error', 'window', 'document', 'process', 'Buffer', 'require', 'setTimeout', 'fetch', 'TextDecoder'],
      },
    },
    {files: ['test/**/*.ts'], env: {node: true, jest: true}},
  ],
  rules: {
    '@typescript-eslint/no-non-null-assertion': 'off',
  },
};

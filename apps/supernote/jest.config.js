module.exports = {
  preset: 'react-native',
  // The first test loads all of React Native, which is slow on a busy machine with an empty cache.
  testTimeout: 60000,
  testMatch: ['<rootDir>/__tests__/**/*.test.ts?(x)'],
  moduleNameMapper: {
    '\\.ttf$': '<rootDir>/__tests__/font.js',
    '^@inkcross/core$': '<rootDir>/../../packages/core/src',
    '^@babel/runtime/(.*)$': '<rootDir>/node_modules/@babel/runtime/$1',
  },
};

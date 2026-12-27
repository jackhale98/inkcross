module.exports = {
  preset: 'react-native',
  testMatch: ['<rootDir>/__tests__/**/*.test.ts?(x)'],
  moduleNameMapper: {
    '\\.ttf$': '<rootDir>/__tests__/font.js',
    '^@inkcross/core$': '<rootDir>/../../packages/core/src',
    '^@babel/runtime/(.*)$': '<rootDir>/node_modules/@babel/runtime/$1',
  },
};

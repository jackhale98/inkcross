import React from 'react';
import renderer, {act, type ReactTestInstance, type ReactTestRenderer} from 'react-test-renderer';

import {FakeTablet} from './fakeTablet';

/** The real screens on a pretend tablet. Call `jest.resetModules()` through this for a fresh plugin. */
export async function openApp(tablet: FakeTablet): Promise<ReactTestRenderer> {
  jest.resetModules();
  jest.doMock('sn-plugin-lib', () => tablet.sdk);
  // The renderer and the screens have to share one copy of React.
  jest.doMock('react', () => React);
  require('react-native').NativeModules.InkCrossNative = tablet.native;
  const App = require('../App').default;
  let r!: ReactTestRenderer;
  await act(async () => {
    r = renderer.create(React.createElement(App));
  });
  await settle(r);
  return r;
}

/** Lets everything that is waiting finish, and gives the list its size, as the tablet would. */
export async function settle(r: ReactTestRenderer, height = 600): Promise<void> {
  for (let i = 0; i < 8; i++) {
    await act(async () => {
      await new Promise(resolve => setImmediate(resolve));
    });
    const list = r.root.findAll(n => typeof n.type === 'string' && n.props.onLayout && n.props.style?.overflow === 'hidden');
    act(() => list.forEach(n => n.props.onLayout({nativeEvent: {layout: {height}}})));
  }
}

const text = (n: ReactTestInstance): string => n.children.map(c => (typeof c === 'string' ? c : text(c))).join('');
export const allText = (r: ReactTestRenderer) =>
  r.root.findAll(n => (n.type as unknown) === 'Text').map(text);
const touchables = (r: ReactTestRenderer) => r.root.findAll(n => typeof n.type !== 'string' && n.props.accessibilityRole === 'button' && !!n.props.onPress);
export const buttons = (r: ReactTestRenderer) => [...new Set(touchables(r).filter(n => !n.props.disabled).map(text))];

/** `nth` is for buttons with the same words, from the top. */
export async function press(r: ReactTestRenderer, label: string | RegExp, nth = 0): Promise<void> {
  const fits = touchables(r).filter(n => !n.props.disabled && (typeof label === 'string' ? text(n) === label : label.test(text(n))));
  // A button is made of several parts that all look like one.
  const found = [...new Map(fits.reverse().map(n => [n.props.onPress, n] as const)).values()].reverse()[nth];
  if (!found) {
    throw new Error(`no button ${label}, only ${buttons(r).join(' | ')}`);
  }
  await act(async () => {
    found.props.onPress();
  });
  await settle(r);
}

const box = (r: ReactTestRenderer) => r.root.find(n => typeof n.type !== 'string' && !!n.props.onChangeText && (n.type as {name?: string}).name === 'Box');
export const typed = (r: ReactTestRenderer): string => box(r).props.value;
/** What the box holds after typing, and where the cursor is then. */
export async function typeText(r: ReactTestRenderer, value: string, cursor = value.length): Promise<void> {
  await act(async () => {
    box(r).props.onChangeText(value);
    box(r).props.onSelectionChange?.({nativeEvent: {selection: {start: cursor, end: cursor}}});
  });
}

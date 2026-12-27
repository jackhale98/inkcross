import React from 'react';
import {TouchableOpacity} from 'react-native';
import renderer, {act, type ReactTestRenderer} from 'react-test-renderer';

const mockReport = {current: null as any};
jest.mock('sn-plugin-lib', () => ({PluginManager: {closePluginView: () => Promise.resolve(true)}}));
jest.mock('../src/check', () => ({check: jest.fn(), setViewOpen: jest.fn()}));
jest.mock('../src/download', () => ({probeDownload: jest.fn()}));
jest.mock('../src/start', () => ({
  findPrivateDir: () => Promise.resolve('/data'),
  openTestNote: jest.fn(() => Promise.resolve(true)),
  startTest: jest.fn(() => Promise.resolve({ok: true, message: 'The test page is ready.'})),
}));
const mockStopped: string[] = [];
jest.mock('../src/journal', () => ({stoppedSteps: () => mockStopped}));
jest.mock('../src/report', () => ({
  onChange: jest.fn(),
  onStep: jest.fn(),
  report: () => mockReport.current,
  restoreReport: () => Promise.resolve(mockReport.current),
  saveReport: () => Promise.resolve(true),
}));

import App from '../App';

const labels = (r: ReactTestRenderer) =>
  r.root.findAllByType(TouchableOpacity).map(b => b.findByProps({accessibilityRole: 'button'}) && textOf(b));
const textOf = (node: any): string =>
  typeof node === 'string' ? node : (node.children ?? []).map(textOf).join('');
const press = (r: ReactTestRenderer, label: string) =>
  act(async () => {
    r.root.findAllByType(TouchableOpacity).find(b => textOf(b) === label)!.props.onPress();
  });
async function mount() {
  let r!: ReactTestRenderer;
  await act(async () => {
    r = renderer.create(<App />);
  });
  return r;
}

test('Start leads to the test page', async () => {
  mockReport.current = null;
  const r = await mount();
  expect(labels(r)).toEqual(['Start', 'Close']);
  await press(r, 'Start');
  expect(labels(r)[0]).toBe('Open the test page');
  expect(jest.requireMock('../src/start').openTestNote).toHaveBeenCalledTimes(1);
});

test('after both checks the questions come up, and the last answer finishes the test', async () => {
  mockReport.current = {
    notePath: '/n.note',
    reportPath: '/storage/emulated/0/Document/Crosswords/Debug/spike-x.json',
    answers: {checksDone: 'both'},
  };
  const r = await mount();
  for (const answer of ['Yes', 'Yes', 'Triangles and question marks', 'Yes', 'Grid 2 (medium)']) {
    await press(r, answer);
  }
  expect(mockReport.current.answers).toMatchObject({sharp: 'Yes', cleared: 'Yes', size: 'Grid 2 (medium)'});
  expect(textOf(r.toJSON())).toContain('Document/Crosswords/Debug/spike-x.json');
  expect(labels(r)).toEqual(['Close']);
});

test('after the tablet closed the plugin, the screen says where and Start is still there', async () => {
  mockReport.current = null;
  mockStopped.push('S2 createNote with our picture');
  const r = await mount();
  mockStopped.pop();
  expect(textOf(r.toJSON())).toContain('closed the plugin during: S2 createNote with our picture');
  expect(labels(r)[0]).toBe('Start');
});

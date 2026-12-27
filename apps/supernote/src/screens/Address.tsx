import {fillDate, lookAt} from '@inkcross/core';
import React, {useState} from 'react';
import {StyleSheet, Text, View} from 'react-native';

import {Button, Key, Lines, mm, TOUCH} from './ui';

const START = 'https://';
const ROWS = ['1234567890', 'qwertyuiop', 'asdfghjkl-', 'zxcvbnm._/', ':?=&%~+,@#'];
const PIECES = ['www.', '.com', '.org', '.net', '/feed/', '.puz'];
const DATES = ['{yyyy}', '{yy}', '{MMMM}', '{MM}', '{M}', '{dd}', '{d}'];
const LONGEST = 300;

interface Props {
  /** What was typed before, when it did not work. */
  start?: string;
  lines: string[];
  today: string;
  onTry: (address: string) => void;
}

/** Our own keys: nothing says that the tablet has a keyboard for plugins. */
export function Address({start, lines, today, onTry}: Props) {
  /** One entry for each tap, so that Undo takes back a whole ".com". */
  const [parts, setParts] = useState([start ?? START]);
  const [capitals, setCapitals] = useState(false);
  const address = parts.join('');
  const what = lookAt(address);
  const begun = address !== START;
  const type = (piece: string) => address.length + piece.length <= LONGEST && setParts([...parts, piece]);
  const undo = () => {
    const last = parts[parts.length - 1]!;
    // The first part can be a whole address from the last try.
    setParts(parts.length === 1 ? [last.slice(0, -1)] : parts.slice(0, -1));
  };
  const hint =
    'problem' in what
      ? begun
        ? what.problem
        : 'Type the address of a puzzle file, a page with links to puzzles, or a feed. For an address with the date in it, use the date keys.'
      : what.kind === 'dated'
      ? `For today: ${fillDate(address, today)}`
      : what.kind === 'puzzle'
      ? 'This is one puzzle. InkCross will download it.'
      : 'InkCross will look for puzzles on this page.';

  const keys = (labels: readonly string[], wide?: boolean) => (
    <View style={styles.keys}>
      {labels.map(k => (
        <Key key={k} label={k} width={`${100 / labels.length}%`} small={wide} height={TOUCH} onPress={() => type(k)} />
      ))}
    </View>
  );
  return (
    <View style={styles.page}>
      <Text style={styles.big}>Type an address</Text>
      <View style={styles.box}>
        <Text style={styles.address}>{`${address}▏`}</Text>
      </View>
      <View style={styles.hint}>
        <Lines lines={lines.length > 0 && address === start ? lines : [hint]} />
      </View>
      {ROWS.map(row => (
        <View key={row}>{keys([...(capitals ? row.toUpperCase() : row)])}</View>
      ))}
      <View style={styles.gap}>{keys(PIECES, true)}</View>
      {keys(DATES, true)}
      <View style={styles.choices}>
        <Button main label="Try it" off={'problem' in what} onPress={() => onTry(address)} />
        <View style={styles.space} />
        <Button label="Undo" off={address === ''} onPress={undo} />
        <View style={styles.space} />
        <Button label="Start over" off={!begun} onPress={() => setParts([START])} />
        <View style={styles.space} />
        <Button main={capitals} label="Capitals" onPress={() => setCapitals(!capitals)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {flex: 1, paddingTop: mm(4)},
  big: {fontFamily: 'serif', fontSize: mm(5.4), fontWeight: 'bold', color: '#000', marginTop: mm(1), marginBottom: mm(2)},
  box: {borderWidth: 2, borderColor: '#000', paddingHorizontal: mm(2.5), paddingVertical: mm(1.5), minHeight: mm(13.5)},
  address: {fontSize: mm(3.8), lineHeight: mm(5.4), color: '#000'},
  hint: {minHeight: mm(9.4), marginTop: mm(2), marginBottom: mm(1.5)},
  keys: {flexDirection: 'row'},
  gap: {marginTop: mm(2)},
  choices: {flexDirection: 'row', marginTop: mm(4)},
  space: {width: mm(3)},
});

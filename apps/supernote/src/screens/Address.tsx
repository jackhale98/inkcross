import {fillDate, lookAt} from '@inkcross/core';
import React, {useState} from 'react';
import {StyleSheet, Text, TextInput, View} from 'react-native';

import {Button, Key, Lines, mm} from './ui';

const START = 'https://';
/** Awkward to type, so they have keys of their own. */
const DATES = ['{yyyy}', '{yy}', '{MMMM}', '{MM}', '{M}', '{dd}', '{d}'];
const LONGEST = 300;

interface Props {
  /** What was typed before, when it did not work. */
  start?: string;
  lines: string[];
  today: string;
  onTry: (address: string) => void;
}

/** Everything is in the upper half, because the tablet's keyboard covers the lower one. */
export function Address({start, lines, today, onTry}: Props) {
  const [address, setAddress] = useState(start ?? START);
  const [cursor, setCursor] = useState(address.length);
  const what = lookAt(address);
  const good = !('problem' in what);
  const begun = address !== START;
  const change = (text: string) => setAddress(text.replace(/\s/g, '').slice(0, LONGEST));
  const insert = (code: string) => {
    change(address.slice(0, cursor) + code + address.slice(cursor));
    setCursor(cursor + code.length);
  };
  const hint =
    'problem' in what
      ? begun
        ? what.problem
        : 'Tap the box and type the address of a puzzle file, a page with links to puzzles, or a feed. If the address has a date in it, use the keys below for the date.'
      : what.kind === 'dated'
      ? `For today: ${fillDate(address, today)}`
      : what.kind === 'puzzle'
      ? 'This is one puzzle. InkCross will download it.'
      : 'InkCross will look for puzzles on this page.';

  return (
    <View style={styles.page}>
      <Text style={styles.big}>Type an address</Text>
      <TextInput
        style={styles.box}
        value={address}
        onChangeText={change}
        onSelectionChange={e => setCursor(e.nativeEvent.selection.end)}
        onSubmitEditing={() => good && onTry(address)}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        returnKeyType="go"
        maxLength={LONGEST}
      />
      <View style={styles.choices}>
        <Button main label="Try it" off={!good} onPress={() => onTry(address)} />
        <View style={styles.space} />
        <Button label="Start over" off={!begun} onPress={() => change(START)} />
      </View>
      <View style={styles.hint}>
        <Lines lines={lines.length > 0 && address === start ? lines : [hint]} />
      </View>
      <View style={styles.keys}>
        {DATES.map(k => (
          <Key key={k} label={k} width={`${100 / DATES.length}%`} small onPress={() => insert(k)} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {flex: 1, paddingTop: mm(4)},
  big: {fontFamily: 'serif', fontSize: mm(5.4), fontWeight: 'bold', color: '#000', marginTop: mm(1), marginBottom: mm(3)},
  box: {borderWidth: 2, borderColor: '#000', borderRadius: mm(1.2), paddingHorizontal: mm(3), paddingVertical: mm(2), minHeight: mm(11), fontSize: mm(3.7), color: '#000'},
  choices: {flexDirection: 'row', marginTop: mm(3)},
  hint: {minHeight: mm(14.1), marginTop: mm(3), marginBottom: mm(1)},
  keys: {flexDirection: 'row'},
  space: {width: mm(3)},
});

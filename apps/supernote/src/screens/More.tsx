import {REPOSITORY, TEXT_SIZES, type Release, type Settings} from '@inkcross/core';
import React from 'react';
import {StyleSheet, View} from 'react-native';

import {COPY, notesIn, shown} from '../library/paths';
import {Button, Choices, Gap, Heading, Item, mm, Notice, Words} from './ui';

const LABELS = {small: 'Small', medium: 'Medium', large: 'Large'};

interface Props {
  settings: Settings;
  lines: string[];
  /** How many of the 26 letters InkCross knows in the owner's hand. */
  letters: number;
  version: string;
  build: string;
  newer: Release | null;
  onText: (text: Settings['text']) => void;
  /** Notes of ours that are somewhere else. */
  strays: number;
  onFolder: () => void;
  onMove: () => void;
  onTeach: () => void;
  onForget: () => void;
  onCopy: () => void;
  onUpdate: () => void;
  onReport: () => void;
}

/** The settings, and everything that is not needed every day. */
export function More(p: Props) {
  return (
    <View style={styles.page}>
      <Heading>Settings</Heading>
      <Notice lines={p.lines} />
      <Item name="Text size" about="Of these screens. The printed pages stay as they are.">
        <View style={styles.sizes}>
          <Choices of={TEXT_SIZES.map(id => ({id, label: LABELS[id]}))} on={id => p.settings.text === id} onPress={p.onText} />
        </View>
      </Item>
      <Item name="Where new notes go" about={shown(notesIn(p.settings.folder))}>
        {p.strays > 0 && (
          <>
            <Button label="Move notes" onPress={p.onMove} />
            <Gap />
          </>
        )}
        <Button label="Change" onPress={p.onFolder} />
      </Item>
      <Item
        name="Your handwriting"
        about={
          p.letters
            ? `InkCross knows ${p.letters} of the 26 letters in your writing. To teach it more, write on the letter sheet and tap Check there.`
            : 'InkCross reads better once it has seen your letters. Write the alphabet on the letter sheet and tap Check there.'
        }>
        {p.letters > 0 && (
          <>
            <Button label="Forget" onPress={p.onForget} />
            <Gap />
          </>
        )}
        <Button label="Letter sheet" onPress={p.onTeach} />
      </Item>
      <Item name="Copy of your puzzles" about={`InkCross keeps one in ${shown(COPY)}, and uses it if you ever have to install the plugin again.`}>
        <Button label="Copy now" onPress={p.onCopy} />
      </Item>
      <Item name="New versions" about={p.newer ? `Build ${p.newer.build} is out. You have build ${p.build}.` : `You have build ${p.build}. New ones come from github.com/${REPOSITORY}.`}>
        <Button main={!!p.newer} label={p.newer ? `Get build ${p.newer.build}` : 'Look for one'} onPress={p.onUpdate} />
      </Item>
      <Item name="Something went wrong?" about="A report says what InkCross did and how long it took. It has no puzzle titles, note names or handwriting in it.">
        <Button label="Save a report" onPress={p.onReport} />
      </Item>
      <Words style={styles.version}>{`InkCross ${p.version}, build ${p.build}`}</Words>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {flex: 1},
  // The choices bring a margin of their own on the right and below.
  sizes: {marginRight: mm(-2.5), marginBottom: mm(-2.5)},
  version: {fontSize: mm(2.7), color: '#333', marginTop: mm(5)},
});

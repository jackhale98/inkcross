import {cleanTag, LEVELS, MOST_TAGS, MOST_TAGS_IN_ALL, ownTags, toggleTag, type Library, type LibraryEntry} from '@inkcross/core';
import React, {useState} from 'react';
import {StyleSheet, View} from 'react-native';

import {aboutPuzzle} from './Library';
import {Box, Button, Choices, Gap, Heading, Lines, mm, Words} from './ui';

interface Props {
  library: Library;
  entry: LibraryEntry;
  year: number;
  onTags: (tags: string[]) => void;
  onDone: () => void;
  onArchive: () => void;
  onDelete: () => void;
}

/** What the owner calls one puzzle, and putting it away. The box is high up, because the tablet's keyboard covers the lower half. */
export function Edit({library, entry, year, onTags, onDone, onArchive, onDelete}: Props) {
  const [text, setText] = useState('');
  const tags = entry.tags ?? [];
  const known = ownTags(library.entries).map(t => t.tag);
  const fresh = cleanTag(text);
  const has = (tag: string) => tags.some(t => t.toLowerCase() === tag.toLowerCase());
  const full = tags.filter(t => !LEVELS.includes(t)).length >= MOST_TAGS;
  const crowded = known.length >= MOST_TAGS_IN_ALL && !known.some(t => t.toLowerCase() === fresh.toLowerCase());
  const toggle = (tag: string) => {
    if (has(tag) || !full || LEVELS.includes(tag)) {
      onTags(toggleTag(tags, tag));
    }
  };
  const add = () => {
    if (fresh && !has(fresh) && !full && !crowded) {
      // The same tag in other letters is still the same tag.
      onTags(toggleTag(tags, known.find(t => t.toLowerCase() === fresh.toLowerCase()) ?? fresh));
    }
    setText('');
  };
  return (
    <View style={styles.page}>
      <Heading>{entry.title}</Heading>
      <Words style={styles.about} numberOfLines={1}>
        {aboutPuzzle(entry, year)}
      </Words>
      <Heading>Difficulty</Heading>
      <Choices of={LEVELS.map(l => ({id: l, label: l}))} on={has} onPress={toggle} />
      <Heading>Your tags</Heading>
      <View style={styles.type}>
        <View style={styles.box}>
          <Box value={text} onChangeText={setText} onSubmitEditing={add} placeholder="A new tag" placeholderTextColor="#777" returnKeyType="done" maxLength={40} />
        </View>
        <Gap />
        <Button label="Add" off={!fresh || full || crowded} onPress={add} />
      </View>
      <Choices of={known.map(t => ({id: t, label: t}))} on={has} onPress={toggle} />
      {full && <Lines lines={[`A puzzle can have ${MOST_TAGS} tags besides its difficulty.`]} />}
      {crowded && fresh !== '' && <Lines lines={[`You can have ${MOST_TAGS_IN_ALL} different tags. Take one off every puzzle that has it to make room.`]} />}
      <View style={styles.choices}>
        <Button main label="Done" onPress={onDone} />
        <Gap />
        <Button label={entry.archived ? 'Put back' : 'Archive'} onPress={onArchive} />
        <Gap />
        <Button label="Delete" onPress={onDelete} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {flex: 1},
  about: {fontSize: mm(3.2), color: '#333'},
  type: {flexDirection: 'row', alignItems: 'center', marginBottom: mm(4)},
  box: {flex: 1},
  choices: {flexDirection: 'row', marginTop: mm(5)},
});

import {cleanFolderName, soundCard, soundFolder} from '@inkcross/core';
import React, {useEffect, useState} from 'react';
import {StyleSheet, TouchableOpacity, View} from 'react-native';

import type {Card} from '../host/native';
import {notesIn, shown, type Place} from '../library/paths';
import {Box, Button, Choices, Gap, Heading, Lines, mm, Pager, touchable, useScale, Words} from './ui';

const PER_PAGE = 6;
/** Not a name that a card can have. */
const TABLET = '';

interface Props {
  /** The folder in use. */
  start: Place;
  onCards: () => Promise<Card[]>;
  onList: (place: Place) => Promise<{names: string[]} | {problem: string}>;
  onUse: (place: Place) => void;
}

/** Chooses a folder inside Note, or one on an SD card. A new one is only made when the first note goes into it. */
export function Folder({start, onCards, onList, onUse}: Props) {
  const [card, setCard] = useState(start.card);
  const [cards, setCards] = useState<Card[]>([]);
  const [folder, setFolder] = useState(start.folder);
  const [found, setFound] = useState<{names: string[]} | {problem: string} | null>(null);
  const [wanted, setPage] = useState(0);
  const [text, setText] = useState('');
  const height = touchable(11, useScale());

  useEffect(() => {
    let here = true;
    onCards().then(c => here && setCards(c.filter(({id}) => soundCard(id))));
    return () => {
      here = false;
    };
  }, [onCards]);

  useEffect(() => {
    let here = true;
    setFound(null);
    setPage(0);
    onList({card, folder}).then(f => here && setFound(f));
    return () => {
      here = false;
    };
  }, [card, folder, onList]);

  const storages = [{id: TABLET, label: 'This tablet'}, ...cards.map(({id, name}) => ({id, label: name || 'SD card'}))];
  if (card && !cards.some(c => c.id === card)) {
    storages.push({id: card, label: 'SD card'});
  }
  const names = found && 'names' in found ? found.names : [];
  const problem = found && 'problem' in found ? found.problem : undefined;
  const pages = Math.max(1, Math.ceil(names.length / PER_PAGE));
  const page = Math.min(wanted, pages - 1);
  const inside = (name: string) => (folder ? `${folder}/${name}` : name);
  const fresh = cleanFolderName(text);
  const canAdd = fresh !== '' && soundFolder(inside(fresh));
  const add = () => {
    if (canAdd) {
      setFolder(inside(fresh));
      setText('');
    }
  };
  return (
    <View style={styles.page}>
      <Heading>Where new notes go</Heading>
      {storages.length > 1 && (
        <Choices
          of={storages}
          on={id => id === (card ?? TABLET)}
          onPress={id => {
            setCard(id || undefined);
            // Each has folders of its own.
            setFolder('');
          }}
        />
      )}
      <Words style={styles.path}>{shown(notesIn({card, folder}))}</Words>
      <View style={styles.choices}>
        <Button main label="Use this folder" off={problem !== undefined} onPress={() => onUse({card, folder})} />
        <Gap />
        <Button label="Up" off={folder === ''} onPress={() => setFolder(folder.includes('/') ? folder.slice(0, folder.lastIndexOf('/')) : '')} />
      </View>
      <View style={styles.type}>
        <View style={styles.box}>
          <Box value={text} onChangeText={setText} onSubmitEditing={add} placeholder="A new folder in here" placeholderTextColor="#777" returnKeyType="done" maxLength={60} />
        </View>
        <Gap />
        <Button label="Add" off={!canAdd} onPress={add} />
      </View>
      {problem !== undefined && <Lines lines={[problem]} />}
      {names.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map(name => (
        <TouchableOpacity key={name} activeOpacity={1} accessibilityRole="button" disabled={!soundFolder(inside(name))} style={[styles.row, {height}]} onPress={() => setFolder(inside(name))}>
          <Words style={styles.name} numberOfLines={1}>
            {name}
          </Words>
          <Words style={styles.name}>›</Words>
        </TouchableOpacity>
      ))}
      <Pager page={page} pages={pages} onPage={setPage} />
      <View style={styles.hint}>
        <Lines
          lines={[
            card
              ? 'Notes on a card can only be opened while the card is in the tablet. InkCross leaves the notes you already have where they are.'
              : 'InkCross then offers to move the notes you already have. You can also move them yourself, because InkCross finds them anywhere in Note.',
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {flex: 1},
  path: {fontSize: mm(4), fontWeight: 'bold', color: '#000'},
  choices: {flexDirection: 'row', marginTop: mm(4)},
  type: {flexDirection: 'row', alignItems: 'center', marginTop: mm(4), marginBottom: mm(3)},
  box: {flex: 1},
  row: {flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: '#000'},
  name: {fontSize: mm(3.6), color: '#000', flexShrink: 1, flexGrow: 0, marginRight: mm(3)},
  hint: {marginTop: mm(5)},
});

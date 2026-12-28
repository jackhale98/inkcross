import type {Library} from '@inkcross/core';
import React, {useMemo, useState} from 'react';
import {StyleSheet, TouchableOpacity, View, type LayoutChangeEvent} from 'react-native';

import type {FoundFile} from '../host/native';
import {AT_ONCE} from '../library/importer';
import {shown} from '../library/paths';
import {nameIn, statesOf, type FileState, type Shelf} from '../library/picker';
import {Box, Button, Gap, Heading, Lines, mm, Notice, Pager, touchable, useScale, Words} from './ui';

/** Room for a name and one line about it. */
const ROW = 12.5;
/** Longer lists can be searched. */
const LONG = 40;

const ABOUT: Record<FileState, string> = {
  new: '',
  here: 'In your library',
  archived: 'In your archive',
  deleted: 'You deleted this puzzle',
  failed: 'Could not be read',
  read: 'Added or looked at before',
};
/** What a tap does. Nothing for puzzles that are here already. */
const DOES: Record<FileState, string> = {new: 'Add', here: '', archived: '', deleted: 'Add again', failed: 'Try again', read: 'Add'};

interface Props {
  shelf: Shelf;
  library: Library;
  lines: string[];
  page: number;
  /** Part of a name, to make a long list shorter. */
  find: string;
  onPage: (page: number) => void;
  onFind: (find: string) => void;
  /** Opens a folder or a .zip. '' is the list of all places. */
  onOpen: (path: string) => void;
  onAdd: (file: FoundFile) => void;
  onAll: (files: FoundFile[]) => void;
  onEverywhere: () => void;
}

/** Choosing puzzle files, folder by folder. */
export function Picker({shelf, library, lines, page: wanted, find, onPage, onFind, onOpen, onAdd, onAll, onEverywhere}: Props) {
  const [height, setHeight] = useState(0);
  const [text, setText] = useState(find);
  const states = useMemo(() => statesOf(library, shelf.files), [library, shelf]);
  const fits = (name: string) => !find || name.toLowerCase().includes(find.toLowerCase());
  const folders = shelf.folders.filter(f => fits(f.name));
  const files = shelf.files.filter(f => fits(nameIn(f)));
  const fresh = files.filter(f => states.get(f.path) === 'new');
  const rows = [
    ...folders.map(({path, name, files: n}) => ({path, name, about: n === undefined ? '' : n === 1 ? '1 puzzle' : `${n} puzzles`, does: '›', go: () => onOpen(path)})),
    ...files.map(f => {
      const state = states.get(f.path)!;
      return {path: f.path, name: nameIn(f), about: ABOUT[state], does: DOES[state], go: () => onAdd(f)};
    }),
  ];
  const row = touchable(ROW, useScale());
  const perPage = Math.max(1, Math.floor(height / row));
  const pages = Math.max(1, Math.ceil(rows.length / perPage));
  const page = Math.min(wanted, pages - 1);
  const top = shelf.path === '';
  const search = () => onFind(text.trim() === find ? '' : text.trim());
  const hint = top
    ? 'The tablet lets InkCross read these places and no others.'
    : rows.length
    ? shelf.cut && 'There is more in this folder than InkCross can show.'
    : find
    ? `Nothing here has “${find}” in its name.`
    : 'No puzzle files here. InkCross reads .puz and .ipuz files, and .zip files with puzzles in them. Tap Up for the other folders.';
  return (
    <View style={styles.page}>
      <Heading>Choose puzzle files</Heading>
      <Words style={styles.path}>{top ? 'This tablet' : shown(shelf.path)}</Words>
      <View style={styles.choices}>
        {fresh.length > 1 && (
          <>
            <Button main label={fresh.length > AT_ONCE ? `Add ${AT_ONCE} of ${fresh.length}` : `Add all ${fresh.length}`} onPress={() => onAll(fresh)} />
            <Gap />
          </>
        )}
        <Button label="Up" off={shelf.up === undefined} onPress={() => onOpen(shelf.up!)} />
        <Gap />
        <Button label="Look everywhere" onPress={onEverywhere} />
      </View>
      {shelf.folders.length + shelf.files.length > LONG && (
        <View style={styles.find}>
          <View style={styles.box}>
            <Box value={text} onChangeText={setText} onSubmitEditing={search} placeholder="Part of a name, such as 2025" placeholderTextColor="#777" autoCapitalize="none" autoCorrect={false} returnKeyType="search" maxLength={60} />
          </View>
          <Gap />
          <Button label={find && text.trim() === find ? 'Show all' : 'Find'} off={!find && !text.trim()} onPress={search} />
        </View>
      )}
      <Notice lines={lines} />
      {!!hint && (
        <View style={styles.hint}>
          <Lines lines={[hint]} />
        </View>
      )}
      <View style={styles.list} onLayout={(e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height)}>
        {rows.slice(page * perPage, (page + 1) * perPage).map(({path, name, about, does, go}) => (
          <TouchableOpacity key={path} activeOpacity={1} accessibilityRole="button" disabled={!does} style={[styles.row, {height: row}]} onPress={go}>
            <View style={styles.words}>
              <Words style={[styles.name, !!does && styles.open]} numberOfLines={1} ellipsizeMode="middle">
                {name}
              </Words>
              {!!about && (
                <Words style={styles.about} numberOfLines={1}>
                  {about}
                </Words>
              )}
            </View>
            {!!does && (
              <View style={does === '›' ? styles.into : styles.does}>
                <Words style={does === '›' ? styles.arrow : styles.label}>{does}</Words>
              </View>
            )}
          </TouchableOpacity>
        ))}
      </View>
      <Pager page={page} pages={pages} onPage={onPage} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: {flex: 1},
  path: {fontSize: mm(4), fontWeight: 'bold', color: '#000'},
  choices: {flexDirection: 'row', marginTop: mm(4), marginBottom: mm(3)},
  find: {flexDirection: 'row', alignItems: 'center', marginBottom: mm(3)},
  box: {flex: 1},
  hint: {marginTop: mm(1), marginBottom: mm(2)},
  list: {flex: 1, overflow: 'hidden'},
  row: {flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: '#000'},
  words: {flex: 1, marginRight: mm(4)},
  name: {fontSize: mm(3.6), color: '#000'},
  open: {fontWeight: 'bold'},
  about: {fontSize: mm(2.9), color: '#000'},
  into: {marginRight: mm(2)},
  arrow: {fontSize: mm(5), color: '#000'},
  label: {fontSize: mm(3.2), fontWeight: 'bold', color: '#000'},
  does: {borderWidth: 2, borderColor: '#000', borderRadius: mm(1.2), paddingHorizontal: mm(3), paddingVertical: mm(1.2)},
});

import {browse, isEmptyFilter, shelf, sortedTags, type Filter, type Library as Puzzles, type LibraryEntry} from '@inkcross/core';
import React, {useMemo, useState} from 'react';
import {StyleSheet, TouchableOpacity, View, type LayoutChangeEvent} from 'react-native';

import {puzzleDate, shortDate} from './dates';
import {Button, Gap, Heading, Lines, mm, Notice, Pager, Thumb, touchable, useScale, Words} from './ui';

const ROW = 14;
const THUMB = 10.5;

/** After a check, how much is filled in. Before that, when it was begun. */
function howFar({note, progress}: LibraryEntry, year: number): string {
  if (progress?.done) {
    return `Solved ${shortDate(progress.at, year)}`;
  }
  return progress ? `${progress.filled} of ${progress.total}` : `Started ${shortDate(note!.printedAt, year)}`;
}

/** Author, size, day and tags on one line. */
export const aboutPuzzle = (e: LibraryEntry, year: number): string =>
  [e.author, `${e.width}×${e.height}`, e.date && puzzleDate(e.date, year), ...sortedTags(e.tags ?? [])].filter(Boolean).join('  ·  ');

interface RowProps {
  entry: LibraryEntry;
  year: number;
  height: number;
  onOpen: (e: LibraryEntry) => void;
  onEdit: (e: LibraryEntry) => void;
}

function Row({entry, year, height, onOpen, onEdit}: RowProps) {
  return (
    <View style={[styles.row, {height}]}>
      <TouchableOpacity activeOpacity={1} accessibilityRole="button" style={styles.open} onPress={() => onOpen(entry)}>
        <Thumb blocks={entry.blocks} cols={entry.width} rows={entry.height} size={(height * THUMB) / ROW} />
        <View style={styles.words}>
          <Words style={styles.title} numberOfLines={1}>
            {entry.title}
          </Words>
          <Words style={styles.about} numberOfLines={1}>
            {aboutPuzzle(entry, year)}
          </Words>
        </View>
        {entry.note && <Words style={styles.started}>{howFar(entry, year)}</Words>}
      </TouchableOpacity>
      <TouchableOpacity activeOpacity={1} accessibilityRole="button" style={styles.edit} onPress={() => onEdit(entry)}>
        <Words style={styles.editLabel}>Edit</Words>
      </TouchableOpacity>
    </View>
  );
}

interface Props {
  library: Puzzles;
  lines: string[];
  year: number;
  filter: Filter;
  /** The filter in words. */
  filterText: string;
  page: number;
  onPage: (page: number) => void;
  onOpen: (entry: LibraryEntry) => void;
  onEdit: (entry: LibraryEntry) => void;
  onAdd: () => void;
  /** Downloads, or the sources when none is on yet. */
  onToday: () => void;
  onSources: () => void;
  onSamples: () => void;
  onCalendar: () => void;
  onFilter: () => void;
  onShowAll: () => void;
  /** Only while InkCross does not know the owner's handwriting. */
  onTeach?: () => void;
  onNotNow: () => void;
}

export function Library(props: Props) {
  const {library, lines, year, filter, filterText, onAdd, onSources, onTeach} = props;
  const [height, setHeight] = useState(0);
  const entries = useMemo(() => browse(library, filter), [library, filter]);
  const row = touchable(ROW, useScale());
  const perPage = Math.max(1, Math.floor(height / row));
  const pages = Math.max(1, Math.ceil(entries.length / perPage));
  const page = Math.min(props.page, pages - 1);
  const measure = (e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height);
  const total = shelf(library, filter.archived).length;

  if (!library.entries.length) {
    return (
      <View style={styles.empty}>
        <Notice lines={lines} />
        <Heading>No puzzles yet</Heading>
        <Lines
          lines={[
            'Choose the sites that InkCross may download puzzles from.',
            'Or copy .puz or .ipuz files, or a .zip with them, to any folder of this tablet, such as INBOX. Then tap Add my files.',
          ]}
        />
        <View style={styles.choices}>
          <Button main label="Choose sites" onPress={onSources} />
          <Gap />
          <Button label="Add my files" onPress={onAdd} />
          <Gap />
          <Button label="Try three samples" onPress={props.onSamples} />
        </View>
      </View>
    );
  }
  const all = isEmptyFilter(filter);
  const count = total === 0 ? (filter.archived ? 'No puzzle is archived' : 'Every puzzle is archived') : total === 1 ? '1 puzzle' : `${total} puzzles`;
  return (
    <>
      <View style={styles.actions}>
        <Button main label="Get today’s puzzles" onPress={props.onToday} />
        <Gap />
        <Button label="Add my files" onPress={onAdd} />
        <Gap />
        <Button label="Sites" onPress={onSources} />
      </View>
      <Notice lines={lines} />
      {onTeach && (
        <View style={styles.teach}>
          <View style={styles.offer}>
            <Words style={styles.title}>Your handwriting</Words>
            <Words style={styles.about}>Write the alphabet once, so that Check reads you better. It takes two minutes.</Words>
          </View>
          <Button label="Not now" onPress={props.onNotNow} />
          <Gap />
          <Button main label="Teach it" onPress={onTeach} />
        </View>
      )}
      <View style={styles.browse}>
        <Words style={styles.count} numberOfLines={2}>
          {all || !total ? count : `${entries.length} of ${count}:  ${filterText}`}
        </Words>
        {!all && (
          <>
            <Button main label="Show all" onPress={props.onShowAll} />
            <Gap />
          </>
        )}
        <Button label="Calendar" onPress={props.onCalendar} />
        <Gap />
        <Button label="Filter" onPress={props.onFilter} />
      </View>
      <View style={styles.list} onLayout={measure}>
        {height > 0 &&
          entries.slice(page * perPage, (page + 1) * perPage).map(e => <Row key={e.id} entry={e} year={year} height={row} onOpen={props.onOpen} onEdit={props.onEdit} />)}
      </View>
      <Pager page={page} pages={pages} onPage={props.onPage} />
    </>
  );
}

const styles = StyleSheet.create({
  actions: {flexDirection: 'row', paddingTop: mm(4), paddingBottom: mm(1)},
  browse: {flexDirection: 'row', alignItems: 'center', borderBottomWidth: 2, borderColor: '#000', paddingTop: mm(2), paddingBottom: mm(2)},
  count: {flex: 1, marginRight: mm(4), fontSize: mm(3.2), color: '#000'},
  list: {flex: 1, overflow: 'hidden'},
  row: {flexDirection: 'row', borderBottomWidth: 1, borderColor: '#000'},
  open: {flex: 1, flexDirection: 'row', alignItems: 'center'},
  words: {flex: 1, marginLeft: mm(4)},
  title: {fontFamily: 'serif', fontSize: mm(4), fontWeight: 'bold', color: '#000'},
  about: {fontSize: mm(2.9), color: '#333', marginTop: mm(0.4)},
  started: {fontSize: mm(2.9), color: '#000', marginLeft: mm(4)},
  edit: {width: mm(13), marginLeft: mm(2), alignItems: 'flex-end', justifyContent: 'center'},
  editLabel: {fontSize: mm(2.9), color: '#000', textDecorationLine: 'underline'},
  teach: {flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: '#000', paddingVertical: mm(3)},
  offer: {flex: 1, marginRight: mm(4)},
  empty: {flex: 1, paddingTop: mm(2)},
  choices: {flexDirection: 'row', marginTop: mm(7)},
});

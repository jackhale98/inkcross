import {listed, type Library as Puzzles, type LibraryEntry} from '@inkcross/core';
import React, {useMemo, useState} from 'react';
import {StyleSheet, Text, TouchableOpacity, View, type LayoutChangeEvent} from 'react-native';

import {Button, Lines, mm, Thumb} from './ui';

const ROW = 14;
const THUMB = 10.5;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-27…" as "27 Dec", with the year when it is another one. */
export function shortDate(iso: string, year: number): string {
  const [, y, m, d] = /^(\d{4})-(\d\d)-(\d\d)/.exec(iso) ?? [];
  const month = MONTHS[Number(m) - 1];
  return month ? `${Number(d)} ${month}${Number(y) === year ? '' : ` ${y}`}` : '';
}

/** After a check, how much is filled in. Before that, when it was begun. */
function howFar({note, progress}: LibraryEntry, year: number): string {
  if (progress?.done) {
    return `Solved ${shortDate(progress.at, year)}`;
  }
  return progress ? `${progress.filled} of ${progress.total}` : `Started ${shortDate(note!.printedAt, year)}`;
}

function Row({entry, year, onOpen}: {entry: LibraryEntry; year: number; onOpen: (e: LibraryEntry) => void}) {
  const about = [entry.author, `${entry.width}×${entry.height}`, entry.date && shortDate(entry.date, year)].filter(Boolean).join('  ·  ');
  return (
    <TouchableOpacity activeOpacity={1} accessibilityRole="button" style={styles.row} onPress={() => onOpen(entry)}>
      <Thumb blocks={entry.blocks} cols={entry.width} rows={entry.height} size={mm(THUMB)} />
      <View style={styles.words}>
        <Text style={styles.title} numberOfLines={1}>
          {entry.title}
        </Text>
        <Text style={styles.about} numberOfLines={1}>
          {about}
        </Text>
      </View>
      {entry.note && <Text style={styles.started}>{howFar(entry, year)}</Text>}
    </TouchableOpacity>
  );
}

interface Props {
  library: Puzzles;
  lines: string[];
  year: number;
  onOpen: (entry: LibraryEntry) => void;
  onAdd: () => void;
  onSamples: () => void;
  /** Only while InkCross does not know the owner's handwriting. */
  onTeach?: () => void;
  onNotNow: () => void;
}

/** Pages instead of scrolling, because e-ink cannot scroll cleanly. */
export function Library({library, lines, year, onOpen, onAdd, onSamples, onTeach, onNotNow}: Props) {
  const [height, setHeight] = useState(0);
  const [wanted, setPage] = useState(0);
  const entries = useMemo(() => listed(library), [library]);
  const perPage = Math.max(1, Math.floor(height / mm(ROW)));
  const pages = Math.max(1, Math.ceil(entries.length / perPage));
  const page = Math.min(wanted, pages - 1);
  const measure = (e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height);

  if (!entries.length) {
    return (
      <View style={styles.empty}>
        {lines.length > 0 && (
          <View style={styles.notice}>
            <Lines lines={lines} />
          </View>
        )}
        <Text style={styles.big}>No puzzles yet</Text>
        <Lines lines={['Copy .puz or .ipuz files to Document/Crosswords or INBOX on this tablet. Then tap Add puzzles.']} />
        <View style={styles.choices}>
          <Button main label="Add puzzles" onPress={onAdd} />
          <View style={styles.space} />
          <Button label="Try three samples" onPress={onSamples} />
        </View>
      </View>
    );
  }
  return (
    <>
      {lines.length > 0 && (
        <View style={styles.notice}>
          <Lines lines={lines} />
        </View>
      )}
      {onTeach && (
        <View style={styles.teach}>
          <View style={styles.offer}>
            <Text style={styles.title}>Your handwriting</Text>
            <Text style={styles.about}>Write the alphabet once, so that Check reads you better. It takes two minutes.</Text>
          </View>
          <Button label="Not now" onPress={onNotNow} />
          <View style={styles.space} />
          <Button main label="Teach it" onPress={onTeach} />
        </View>
      )}
      <View style={styles.list} onLayout={measure}>
        {height > 0 && entries.slice(page * perPage, (page + 1) * perPage).map(e => <Row key={e.id} entry={e} year={year} onOpen={onOpen} />)}
      </View>
      {pages > 1 && (
        <View style={styles.pager}>
          <Button label="‹  Previous" off={page === 0} onPress={() => setPage(page - 1)} />
          <Text style={styles.count}>{`${page + 1} of ${pages}`}</Text>
          <Button label="Next  ›" off={page === pages - 1} onPress={() => setPage(page + 1)} />
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  list: {flex: 1, overflow: 'hidden'},
  row: {height: mm(ROW), flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: '#000'},
  words: {flex: 1, marginLeft: mm(4)},
  title: {fontFamily: 'serif', fontSize: mm(4), fontWeight: 'bold', color: '#000'},
  about: {fontSize: mm(2.9), color: '#333', marginTop: mm(0.6)},
  started: {fontSize: mm(2.9), color: '#000', marginLeft: mm(4)},
  teach: {flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: '#000', paddingVertical: mm(3)},
  offer: {flex: 1, marginRight: mm(4)},
  notice: {borderLeftWidth: mm(1), borderColor: '#000', paddingLeft: mm(3), marginTop: mm(4), marginBottom: mm(1)},
  pager: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: mm(4)},
  count: {fontSize: mm(3.2), color: '#000'},
  empty: {flex: 1, paddingTop: mm(6)},
  big: {fontFamily: 'serif', fontSize: mm(6), fontWeight: 'bold', color: '#000', marginTop: mm(4), marginBottom: mm(3)},
  choices: {flexDirection: 'row', marginTop: mm(7)},
  space: {width: mm(4)},
});

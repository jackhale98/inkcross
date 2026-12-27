import React, {useState} from 'react';
import {StyleSheet, Text, View} from 'react-native';

import {HANDFUL, type SourceView} from '../library/Downloads';
import {shortDate} from './Library';
import {Button, Lines, mm, Pager} from './ui';

/** Three always fit, however long their messages are. */
const PER_PAGE = 3;

function status({status: s, collection, on}: SourceView, year: number): string {
  if (!s) {
    return collection || !on ? '' : 'Not asked yet';
  }
  const day = shortDate(s.at, year);
  return s.ok ? `${s.text}, ${day}` : `${day}: ${s.text}`;
}

interface Props {
  views: SourceView[];
  lines: string[];
  year: number;
  onTurn: (id: string, on: boolean) => void;
  onMore: (view: SourceView) => void;
  onRemove: (view: SourceView) => void;
  onAddress: () => void;
  onToday?: () => void;
}

/** The sites, what each one brings, and how the last download went. */
export function Sources({views, lines, year, onTurn, onMore, onRemove, onAddress, onToday}: Props) {
  const [wanted, setPage] = useState(0);
  const pages = Math.ceil(views.length / PER_PAGE);
  const page = Math.min(wanted, pages - 1);
  return (
    <View style={styles.page}>
      <Text style={styles.big}>Where puzzles come from</Text>
      {lines.length > 0 && (
        <View style={styles.notice}>
          <Lines lines={lines} />
        </View>
      )}
      {views.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map(v => (
        <View key={v.id} style={styles.row}>
          <View style={styles.words}>
            <Text style={styles.name} numberOfLines={1}>
              {v.name}
            </Text>
            <Text style={styles.about} numberOfLines={2}>
              {v.own ? v.about : `${v.about} ${v.site}`}
            </Text>
            {status(v, year) !== '' && (
              <Text style={styles.status} numberOfLines={2}>
                {status(v, year)}
              </Text>
            )}
          </View>
          {v.own && (
            <>
              <Button label="Remove" onPress={() => onRemove(v)} />
              <View style={styles.space} />
            </>
          )}
          {v.collection ? (
            <Button label={`Get ${HANDFUL}`} onPress={() => onMore(v)} />
          ) : (
            <Button main={v.on} label={v.on ? 'On' : 'Off'} onPress={() => onTurn(v.id, !v.on)} />
          )}
        </View>
      ))}
      <Pager page={page} pages={pages} onPage={setPage} />
      <View style={styles.choices}>
        {onToday && (
          <>
            <Button main label="Get today’s puzzles" onPress={onToday} />
            <View style={styles.space} />
          </>
        )}
        <Button label="Type an address" onPress={onAddress} />
      </View>
      <Text style={styles.small}>
        InkCross goes online only when you tap a button here or on your list. These puzzles belong to the people who made them. Please keep them for your own solving, and
        support the sites you like.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {flex: 1, paddingTop: mm(4)},
  big: {fontFamily: 'serif', fontSize: mm(5.4), fontWeight: 'bold', color: '#000', marginTop: mm(2), marginBottom: mm(2)},
  notice: {borderLeftWidth: mm(1), borderColor: '#000', paddingLeft: mm(3), marginTop: mm(1), marginBottom: mm(2)},
  row: {flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: '#000', paddingVertical: mm(2.2), minHeight: mm(14)},
  words: {flex: 1, marginRight: mm(4)},
  name: {fontFamily: 'serif', fontSize: mm(4), fontWeight: 'bold', color: '#000'},
  about: {fontSize: mm(2.9), color: '#333', marginTop: mm(0.4)},
  status: {fontSize: mm(2.9), color: '#000', marginTop: mm(0.4)},
  choices: {flexDirection: 'row', marginTop: mm(5)},
  small: {fontSize: mm(2.9), lineHeight: mm(4.3), color: '#333', marginTop: mm(5)},
  space: {width: mm(3)},
});

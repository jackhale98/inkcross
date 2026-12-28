import React, {useState} from 'react';
import {StyleSheet, View} from 'react-native';

import type {SourceView} from '../library/Downloads';
import {shortDate} from './dates';
import {Button, Gap, Heading, Item, mm, Notice, Pager, Words} from './ui';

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
      <Heading>Where puzzles come from</Heading>
      <Notice lines={lines} />
      {views.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map(v => (
        <Item key={v.id} name={v.name} about={v.own ? v.about : `${v.about} ${v.site}`} status={status(v, year)}>
          {v.own && (
            <>
              <Button label="Remove" onPress={() => onRemove(v)} />
              <Gap />
            </>
          )}
          {v.older && <Button label="Get more" onPress={() => onMore(v)} />}
          {!v.collection && (
            <>
              {v.older && <Gap />}
              <Button main={v.on} label={v.on ? 'On' : 'Off'} onPress={() => onTurn(v.id, !v.on)} />
            </>
          )}
        </Item>
      ))}
      <Pager page={page} pages={pages} onPage={setPage} />
      <View style={styles.choices}>
        {onToday && (
          <>
            <Button main label="Get today’s puzzles" onPress={onToday} />
            <Gap />
          </>
        )}
        <Button label="Type an address" onPress={onAddress} />
      </View>
      <Words style={styles.small}>
        InkCross goes online only when you tap a button. Once a day, when you get puzzles, it also asks GitHub whether there is a new version of InkCross. These puzzles belong to the people who made them. Please keep them for your own solving, and
        support the sites you like.
      </Words>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {flex: 1},
  choices: {flexDirection: 'row', marginTop: mm(5)},
  small: {fontSize: mm(2.9), lineHeight: mm(4.3), color: '#333', marginTop: mm(5)},
});

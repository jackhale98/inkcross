import {browse, isEmptyFilter, LEVELS, ownTags, shelf, type Filter, type Library, type State} from '@inkcross/core';
import React from 'react';
import {StyleSheet, View} from 'react-native';

import {puzzleDate} from './dates';
import {Button, Choices, Gap, Heading, Lines, mm} from './ui';

const STATES: {id: State; label: string}[] = [
  {id: 'new', label: 'Not started'},
  {id: 'started', label: 'Started'},
  {id: 'solved', label: 'Solved'},
];

/** The filter in words, for the line above the list. */
export function describe(f: Filter, sourceName: (id: string) => string, year: number): string {
  const parts = [
    f.archived && 'Archived',
    f.day && (f.day === 'none' ? 'Without a date' : puzzleDate(f.day, year)),
    f.state && STATES.find(s => s.id === f.state)!.label,
    f.levels?.join(' or '),
    ...(f.tags ?? []),
    f.sourceId && sourceName(f.sourceId),
  ];
  return parts.filter(Boolean).join('  ·  ');
}

const flip = (list: string[] = [], one: string) => (list.includes(one) ? list.filter(x => x !== one) : [...list, one]);

interface Props {
  library: Library;
  filter: Filter;
  sourceName: (id: string) => string;
  onChange: (filter: Filter) => void;
  onShow: () => void;
  /** Both are about every puzzle that the filter finds. */
  onArchive: () => void;
  onDelete: () => void;
}

export function FilterScreen({library, filter, sourceName, onChange, onShow, onArchive, onDelete}: Props) {
  const archived = shelf(library, true).length;
  const here = shelf(library, filter.archived);
  const tags = ownTags(here);
  const sources = [...new Set(here.map(e => e.sourceId))];
  const found = browse(library, filter).length;
  return (
    <View style={styles.page}>
      <View style={styles.choices}>
        <Button main off={!found} label={found === 1 ? 'Show 1 puzzle' : `Show ${found} puzzles`} onPress={onShow} />
        <Gap />
        <Button label="Clear" off={isEmptyFilter(filter)} onPress={() => onChange({})} />
        {/* Never for the whole list, which nobody means. */}
        {!isEmptyFilter(filter) && found > 0 && (
          <>
            <Gap />
            <Button label={filter.archived ? 'Put back' : 'Archive'} onPress={onArchive} />
            <Gap />
            <Button label="Delete" onPress={onDelete} />
          </>
        )}
      </View>
      <Heading>How far you are</Heading>
      <Choices of={STATES} on={id => filter.state === id} onPress={id => onChange({...filter, state: filter.state === id ? undefined : id})} />
      {(archived > 0 || filter.archived) && (
        // The other choices are about other puzzles, so they start afresh.
        <Choices of={[{id: 'archived', label: `Archived (${archived})`}]} on={() => filter.archived === true} onPress={() => onChange(filter.archived ? {} : {archived: true})} />
      )}
      <Heading>Difficulty</Heading>
      <Choices of={LEVELS.map(l => ({id: l, label: l}))} on={l => filter.levels?.includes(l) === true} onPress={l => onChange({...filter, levels: flip(filter.levels, l)})} />
      <Heading>Your tags</Heading>
      {tags.length ? (
        <Choices
          of={tags.map(t => ({id: t.tag, label: `${t.tag} (${t.count})`}))}
          on={t => filter.tags?.includes(t) === true}
          onPress={t => onChange({...filter, tags: flip(filter.tags, t)})}
        />
      ) : (
        <Lines lines={['You have none yet. Tap Edit next to a puzzle to say how hard it is, or to add a tag of your own.']} />
      )}
      {sources.length > 1 && (
        <>
          <Heading>Where they come from</Heading>
          <Choices
            of={sources.map(id => ({id, label: sourceName(id)}))}
            on={id => filter.sourceId === id}
            onPress={id => onChange({...filter, sourceId: filter.sourceId === id ? undefined : id})}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: {flex: 1},
  choices: {flexDirection: 'row', marginTop: mm(5)},
});

import React, {useState} from 'react';
import {StyleSheet, View, type LayoutChangeEvent} from 'react-native';

import type {NewFiles} from '../library/importer';
import {shown} from '../library/paths';
import {Button, Gap, Heading, Item, Lines, mm, Notice, Pager, touchable, useScale} from './ui';

/** Room for the name of a folder and two lines about it. */
const ROW = 17;

const files = (n: number) => (n === 1 ? '1 puzzle file' : `${n} puzzle files`);

interface Props {
  found: NewFiles[];
  lines: string[];
  onAdd: (folder: string) => void;
  onAll: () => void;
  onDone: () => void;
}

/** Many new puzzle files, by folder, so that a card full of them does not flood the library. */
export function Files({found, lines, onAdd, onAll, onDone}: Props) {
  const [wanted, setPage] = useState(0);
  const [height, setHeight] = useState(0);
  const row = touchable(ROW, useScale());
  const perPage = Math.max(1, Math.floor(height / row));
  const pages = Math.max(1, Math.ceil(found.length / perPage));
  const page = Math.min(wanted, pages - 1);
  return (
    <View style={styles.page}>
      <Heading>{`${files(found.reduce((n, f) => n + f.files, 0))} to add`}</Heading>
      {lines.length ? <Notice lines={lines} /> : <Lines lines={['Add everything, or only some folders. InkCross copies the puzzles, and leaves your files as they are.']} />}
      <View style={styles.choices}>
        <Button main label="Add them all" onPress={onAll} />
        <Gap />
        <Button label="Done" onPress={onDone} />
      </View>
      <View style={styles.list} onLayout={(e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height)}>
        {found.slice(page * perPage, (page + 1) * perPage).map(f => {
          const [, inside, name] = /^(?:(.*)\/)?([^/]*)$/.exec(shown(f.folder))!;
          return (
            <Item key={f.folder} name={name!} about={inside ? `${files(f.files)} in ${inside}` : files(f.files)}>
              <Button label="Add" onPress={() => onAdd(f.folder)} />
            </Item>
          );
        })}
      </View>
      <Pager page={page} pages={pages} onPage={setPage} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: {flex: 1},
  list: {flex: 1, overflow: 'hidden'},
  choices: {flexDirection: 'row', marginTop: mm(4), marginBottom: mm(3)},
});

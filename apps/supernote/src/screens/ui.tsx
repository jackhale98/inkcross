import type {TextSize} from '@inkcross/core';
import React, {createContext, memo, useContext, useState} from 'react';
import {PixelRatio, StyleSheet, Text, TextInput, TouchableOpacity, View, type TextInputProps, type TextProps} from 'react-native';

/** Both tablets have 300 pixels to the inch. */
export const mm = (n: number) => (n * 300) / 25.4 / PixelRatio.get();

/** The smallest thing a finger should have to hit, in millimetres. */
const SMALLEST = 9;
/** Sizes on the screens are written down for large text. */
export const SCALES: Record<TextSize, number> = {small: 0.68, medium: 0.8, large: 1};
export const Scale = createContext(SCALES.medium);
export const useScale = () => useContext(Scale);
/** For things that shrink with the text, but stay large enough to hit. */
export const touchable = (size: number, scale: number) => mm(Math.max(SMALLEST, size * scale));

/** All text goes through this. It ignores the tablet's own font size, because the app has a setting for it. */
export function Words({style, ...rest}: TextProps) {
  const scale = useScale();
  const {fontSize = mm(3.2), lineHeight, ...others} = StyleSheet.flatten(style) ?? {};
  return <Text allowFontScaling={false} {...rest} style={[others, {fontSize: fontSize * scale}, lineHeight ? {lineHeight: lineHeight * scale} : null]} />;
}

export function Button({label, onPress, main, off}: {label: string; onPress: () => void; main?: boolean; off?: boolean}) {
  const scale = useScale();
  return (
    <TouchableOpacity
      activeOpacity={1}
      accessibilityRole="button"
      accessibilityState={{disabled: !!off}}
      disabled={off}
      style={[styles.button, {minHeight: touchable(10, scale), paddingHorizontal: mm(3.4) * scale}, main && styles.main, off && styles.off]}
      onPress={onPress}>
      <Words style={[styles.label, main && styles.mainLabel, off && styles.offLabel]}>{label}</Words>
    </TouchableOpacity>
  );
}

/** Brings up the tablet's own keyboard, which covers the lower half of the screen. */
export const Box = (props: TextInputProps) => <TextInput allowFontScaling={false} style={[styles.box, {fontSize: mm(3.9) * useScale()}]} {...props} />;

/** For grids of keys, or on its own when `big`. `small` is for keys with a few letters on them. */
export const Key = ({label, big, small, width, onPress}: {label: string; big?: boolean; small?: boolean; width?: `${number}%`; onPress: () => void}) => (
  <TouchableOpacity activeOpacity={1} accessibilityRole="button" style={[styles.key, big ? styles.bigKey : {width}]} onPress={onPress}>
    <Words style={[styles.letter, big && styles.bigLetter, small && styles.smallLetter]}>{label}</Words>
  </TouchableOpacity>
);

/** Pages instead of scrolling, because e-ink cannot scroll cleanly. Shows nothing when there is only one. */
export const Pager = ({page, pages, onPage}: {page: number; pages: number; onPage: (page: number) => void}) =>
  pages > 1 ? (
    <View style={styles.pager}>
      <Button label="‹  Previous" off={page === 0} onPress={() => onPage(page - 1)} />
      <Words style={styles.count}>{`${page + 1} of ${pages}`}</Words>
      <Button label="Next  ›" off={page === pages - 1} onPress={() => onPage(page + 1)} />
    </View>
  ) : null;

export function Lines({lines}: {lines: string[]}) {
  return (
    <>
      {lines.map((line, i) => (
        <Words key={i} style={styles.line}>
          {line}
        </Words>
      ))}
    </>
  );
}

/** This many always fit below the other things on a screen. */
const CHOICES = 8;

/** Buttons in rows, as many to a row as fit. Those that are `on` are black. Long lists come in pages. */
export function Choices<T extends string>({of, on, onPress}: {of: readonly {id: T; label: string}[]; on: (id: T) => boolean; onPress: (id: T) => void}) {
  const [wanted, setPage] = useState(0);
  const pages = Math.ceil(of.length / CHOICES);
  const page = Math.min(wanted, Math.max(0, pages - 1));
  return (
    <>
      <View style={styles.choices}>
        {of.slice(page * CHOICES, (page + 1) * CHOICES).map(({id, label}) => (
          <View key={id} style={styles.choice}>
            <Button main={on(id)} label={label} onPress={() => onPress(id)} />
          </View>
        ))}
      </View>
      <Pager page={page} pages={pages} onPage={setPage} />
    </>
  );
}

/** One line of a list: what it is on the left, and what can be done with it on the right. */
export const Item = ({name, about, status, children}: {name: string; about?: string; status?: string; children?: React.ReactNode}) => (
  <View style={styles.item}>
    <View style={styles.itemWords}>
      <Words style={styles.itemName} numberOfLines={1}>
        {name}
      </Words>
      {!!about && (
        <Words style={styles.itemAbout} numberOfLines={3}>
          {about}
        </Words>
      )}
      {!!status && (
        <Words style={styles.itemStatus} numberOfLines={2}>
          {status}
        </Words>
      )}
    </View>
    {children}
  </View>
);

export const Heading = ({children}: {children: string}) => <Words style={styles.heading}>{children}</Words>;
export const Gap = () => <View style={styles.gap} />;

/** Something to tell the owner, set apart from the rest. */
export const Notice = ({lines}: {lines: string[]}) =>
  lines.length > 0 ? (
    <View style={styles.notice}>
      <Lines lines={lines} />
    </View>
  ) : null;

/** A tiny picture of the grid. Blocks next to each other are drawn as one bar, to keep the page light. */
export const Thumb = memo(function Thumb({blocks, cols, rows, size}: {blocks: string; cols: number; rows: number; size: number}) {
  const cell = size / Math.max(cols, rows);
  const bars: React.JSX.Element[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (blocks[r * cols + c] !== '#') {
        continue;
      }
      const from = c;
      while (c + 1 < cols && blocks[r * cols + c + 1] === '#') {
        c++;
      }
      bars.push(<View key={`${r}-${from}`} style={[styles.bar, {left: from * cell, top: r * cell, width: (c - from + 1) * cell, height: cell}]} />);
    }
  }
  return (
    <View style={[styles.thumbBox, {width: size + 4, height: size + 4}]}>
      <View style={[styles.thumb, {width: cols * cell + 2, height: rows * cell + 2}]}>{bars}</View>
    </View>
  );
});

const styles = StyleSheet.create({
  button: {
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#000',
    borderRadius: mm(1.2),
    backgroundColor: '#fff',
    flexShrink: 0,
  },
  main: {backgroundColor: '#000'},
  off: {borderColor: '#bbb'},
  label: {fontSize: mm(3.3), fontWeight: 'bold', color: '#000'},
  mainLabel: {color: '#fff'},
  offLabel: {color: '#bbb'},
  line: {fontSize: mm(3.2), lineHeight: mm(4.7), color: '#000'},
  box: {borderWidth: 2, borderColor: '#000', borderRadius: mm(1.2), paddingHorizontal: mm(3), paddingVertical: mm(1.5), minHeight: mm(10), color: '#000'},
  key: {height: mm(11), borderWidth: 1, borderColor: '#000', alignItems: 'center', justifyContent: 'center'},
  bigKey: {minWidth: mm(14), height: mm(14), paddingHorizontal: mm(2), marginRight: mm(3), borderWidth: 2},
  letter: {fontSize: mm(4.4), color: '#000'},
  bigLetter: {fontSize: mm(7), fontWeight: 'bold'},
  smallLetter: {fontSize: mm(3.3)},
  pager: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: mm(3)},
  count: {fontSize: mm(3.2), color: '#000'},
  choices: {flexDirection: 'row', flexWrap: 'wrap'},
  choice: {marginRight: mm(2.5), marginBottom: mm(2.5)},
  item: {flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: '#000', paddingVertical: mm(2.2), minHeight: mm(13)},
  itemWords: {flex: 1, marginRight: mm(4)},
  itemName: {fontFamily: 'serif', fontSize: mm(4), fontWeight: 'bold', color: '#000'},
  itemAbout: {fontSize: mm(2.9), lineHeight: mm(4), color: '#333', marginTop: mm(0.4)},
  itemStatus: {fontSize: mm(2.9), color: '#000', marginTop: mm(0.4)},
  heading: {fontFamily: 'serif', fontSize: mm(5.4), fontWeight: 'bold', color: '#000', marginTop: mm(5), marginBottom: mm(2.5)},
  gap: {width: mm(3)},
  notice: {borderLeftWidth: mm(1), borderColor: '#000', paddingLeft: mm(3), marginTop: mm(3), marginBottom: mm(1)},
  thumbBox: {alignItems: 'center', justifyContent: 'center'},
  thumb: {borderWidth: 1, borderColor: '#000', backgroundColor: '#fff'},
  bar: {position: 'absolute', backgroundColor: '#000'},
});

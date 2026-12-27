import React, {memo} from 'react';
import {PixelRatio, StyleSheet, Text, TouchableOpacity, View} from 'react-native';

/** Both tablets have 300 pixels to the inch. */
export const mm = (n: number) => (n * 300) / 25.4 / PixelRatio.get();

/** The smallest thing a finger should have to hit. */
export const TOUCH = 10;

export function Button({label, onPress, main, off}: {label: string; onPress: () => void; main?: boolean; off?: boolean}) {
  return (
    <TouchableOpacity
      activeOpacity={1}
      accessibilityRole="button"
      accessibilityState={{disabled: !!off}}
      disabled={off}
      style={[styles.button, main && styles.main, off && styles.off]}
      onPress={onPress}>
      <Text style={[styles.label, main && styles.mainLabel, off && styles.offLabel]}>{label}</Text>
    </TouchableOpacity>
  );
}

/** For grids of keys, or on its own when `big`. `small` is for keys with a few letters on them. */
export const Key = ({label, big, small, width, height = 11, onPress}: {label: string; big?: boolean; small?: boolean; width?: `${number}%`; height?: number; onPress: () => void}) => (
  <TouchableOpacity activeOpacity={1} accessibilityRole="button" style={[styles.key, big ? styles.bigKey : {width, height: mm(height)}]} onPress={onPress}>
    <Text style={[styles.letter, big && styles.bigLetter, small && styles.smallLetter]}>{label}</Text>
  </TouchableOpacity>
);

/** Pages instead of scrolling, because e-ink cannot scroll cleanly. Shows nothing when there is only one. */
export const Pager = ({page, pages, onPage}: {page: number; pages: number; onPage: (page: number) => void}) =>
  pages > 1 ? (
    <View style={styles.pager}>
      <Button label="‹  Previous" off={page === 0} onPress={() => onPage(page - 1)} />
      <Text style={styles.count}>{`${page + 1} of ${pages}`}</Text>
      <Button label="Next  ›" off={page === pages - 1} onPress={() => onPage(page + 1)} />
    </View>
  ) : null;

export function Lines({lines}: {lines: string[]}) {
  return (
    <>
      {lines.map((line, i) => (
        <Text key={i} style={styles.line}>
          {line}
        </Text>
      ))}
    </>
  );
}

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
    minHeight: mm(TOUCH),
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#000',
    borderRadius: mm(1.2),
    backgroundColor: '#fff',
    flexShrink: 0,
    paddingHorizontal: mm(3.4),
  },
  main: {backgroundColor: '#000'},
  off: {borderColor: '#bbb'},
  label: {fontSize: mm(3.3), fontWeight: 'bold', color: '#000'},
  mainLabel: {color: '#fff'},
  offLabel: {color: '#bbb'},
  line: {fontSize: mm(3.2), lineHeight: mm(4.7), color: '#000'},
  key: {borderWidth: 1, borderColor: '#000', alignItems: 'center', justifyContent: 'center'},
  bigKey: {width: mm(14), height: mm(14), marginRight: mm(3), borderWidth: 2},
  letter: {fontSize: mm(4.4), color: '#000'},
  bigLetter: {fontSize: mm(7), fontWeight: 'bold'},
  smallLetter: {fontSize: mm(3.3)},
  pager: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: mm(4)},
  count: {fontSize: mm(3.2), color: '#000'},
  thumbBox: {alignItems: 'center', justifyContent: 'center'},
  thumb: {borderWidth: 1, borderColor: '#000', backgroundColor: '#fff'},
  bar: {position: 'absolute', backgroundColor: '#000'},
});

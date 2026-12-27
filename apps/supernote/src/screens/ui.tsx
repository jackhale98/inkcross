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
  thumbBox: {alignItems: 'center', justifyContent: 'center'},
  thumb: {borderWidth: 1, borderColor: '#000', backgroundColor: '#fff'},
  bar: {position: 'absolute', backgroundColor: '#000'},
});

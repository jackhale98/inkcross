import type {InkStroke} from '@inkcross/core';
import React, {memo, useState} from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';

import type {Question, Review as Questions} from '../check/Checker';
import {Button, Lines, mm} from './ui';

const KEYS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'];
const PICTURE = 34;

/** The owner's ink, drawn with plain views so that no picture file is needed. */
const Ink = memo(function Ink({strokes, size}: {strokes: InkStroke[]; size: number}) {
  const points = strokes.flatMap(s => s.points);
  const left = Math.min(...points.map(p => p.x));
  const top = Math.min(...points.map(p => p.y));
  const width = Math.max(...points.map(p => p.x)) - left;
  const height = Math.max(...points.map(p => p.y)) - top;
  const scale = (size * 0.7) / Math.max(width, height, 1);
  const x = (v: number) => (v - left) * scale + (size - width * scale) / 2;
  const y = (v: number) => (v - top) * scale + (size - height * scale) / 2;
  const thick = mm(0.9);
  const lines: React.JSX.Element[] = [];
  strokes.forEach((s, n) => {
    let from = s.points[0]!;
    s.points.forEach((to, i) => {
      const length = Math.hypot(to.x - from.x, to.y - from.y) * scale;
      // Short steps are joined, to keep the number of views small.
      if (i === 0 || (length < mm(0.8) && i < s.points.length - 1)) {
        return;
      }
      const angle = Math.atan2(to.y - from.y, to.x - from.x);
      const midX = (x(from.x) + x(to.x)) / 2;
      const midY = (y(from.y) + y(to.y)) / 2;
      const w = length + thick;
      lines.push(
        <View
          key={`${n}-${i}`}
          style={[styles.ink, {left: midX - w / 2, top: midY - thick / 2, width: w, height: thick, borderRadius: thick / 2, transform: [{rotate: `${angle}rad`}]}]}
        />,
      );
      from = to;
    });
  });
  return <View style={[styles.picture, {width: size, height: size}]}>{lines}</View>;
});

const Key = ({label, big, onPress}: {label: string; big?: boolean; onPress: () => void}) => (
  <TouchableOpacity activeOpacity={1} accessibilityRole="button" style={[styles.key, big && styles.bigKey]} onPress={onPress}>
    <Text style={[styles.letter, big && styles.bigLetter]}>{label}</Text>
  </TouchableOpacity>
);

interface Props {
  review: Questions;
  onDone: (answers: {question: Question; text: string}[]) => void;
}

/** Goes through the squares with a mark, one at a time: the owner says what they wrote. */
export function Review({review, onDone}: Props) {
  const [at, setAt] = useState(0);
  const [answers, setAnswers] = useState<{question: Question; text: string}[]>([]);
  /** The letters so far, when a square holds more than one. */
  const [word, setWord] = useState<string | null>(null);
  const question = review.questions[at]!;
  const last = at === review.questions.length - 1;

  const next = (text?: string) => {
    const all = text ? [...answers, {question, text}] : answers;
    setWord(null);
    if (last) {
      onDone(all);
    } else {
      setAnswers(all);
      setAt(at + 1);
    }
  };
  const press = (key: string) => (word === null ? next(key) : word.length < 12 && setWord(word + key));

  return (
    <View style={styles.page}>
      <Text style={styles.big}>{review.title}</Text>
      <View style={styles.top}>
        <Ink strokes={question.strokes} size={mm(PICTURE)} />
        <View style={styles.words}>
          <Text style={styles.count}>{`${at + 1} of ${review.questions.length}`}</Text>
          <Lines
            lines={[
              question.why === 'unsure'
                ? 'InkCross could not read this. What did you write?'
                : `InkCross read this as ${question.guesses[0]}, which is wrong. What did you write?`,
            ]}
          />
          {word === null ? (
            <View style={styles.guesses}>
              {question.guesses.map(g => (
                <Key key={g} big label={g} onPress={() => next(g)} />
              ))}
            </View>
          ) : (
            <View style={styles.guesses}>
              <Text style={styles.word}>{word || '…'}</Text>
              <Button label="Undo" off={!word} onPress={() => setWord(word.slice(0, -1))} />
              <View style={styles.space} />
              <Button main label="That is it" off={!word} onPress={() => next(word)} />
            </View>
          )}
        </View>
      </View>
      <View style={styles.keys}>
        {KEYS.map(k => (
          <Key key={k} label={k} onPress={() => press(k)} />
        ))}
      </View>
      <View style={styles.choices}>
        <Button label="Skip this one" onPress={() => next()} />
        <View style={styles.space} />
        <Button label={word === null ? 'More than one letter' : 'Just one letter'} onPress={() => setWord(word === null ? '' : null)} />
        <View style={styles.space} />
        <Button label="Stop here" onPress={() => onDone(answers)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {flex: 1},
  big: {fontFamily: 'serif', fontSize: mm(5.4), fontWeight: 'bold', color: '#000', marginTop: mm(6), marginBottom: mm(4)},
  top: {flexDirection: 'row'},
  picture: {borderWidth: 2, borderColor: '#000'},
  ink: {position: 'absolute', backgroundColor: '#000'},
  words: {flex: 1, marginLeft: mm(5)},
  count: {fontSize: mm(2.9), color: '#333', marginBottom: mm(1)},
  guesses: {flexDirection: 'row', alignItems: 'center', marginTop: mm(3)},
  word: {flex: 1, fontSize: mm(6), fontWeight: 'bold', color: '#000'},
  keys: {flexDirection: 'row', flexWrap: 'wrap', marginTop: mm(6)},
  key: {width: `${100 / 9}%`, height: mm(11), borderWidth: 1, borderColor: '#000', alignItems: 'center', justifyContent: 'center'},
  bigKey: {width: mm(14), height: mm(14), marginRight: mm(3), borderWidth: 2},
  letter: {fontSize: mm(4.4), color: '#000'},
  bigLetter: {fontSize: mm(7), fontWeight: 'bold'},
  choices: {flexDirection: 'row', marginTop: mm(6)},
  space: {width: mm(3)},
});

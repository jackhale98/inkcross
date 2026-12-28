import {daysWith, monthNear, monthsWith, shelf, weeksOf, type Library} from '@inkcross/core';
import React, {useMemo, useState} from 'react';
import {StyleSheet, TouchableOpacity, View} from 'react-native';

import {monthName, WEEKDAYS} from './dates';
import {Button, Gap, Heading, Lines, mm, Words} from './ui';

interface Props {
  library: Library;
  onDay: (day: string) => void;
}

/** One month at a time. Months without puzzles are left out. */
export function Calendar({library, onDay}: Props) {
  const days = useMemo(() => daysWith(library), [library]);
  const months = useMemo(() => monthsWith(days), [days]);
  const [month, setMonth] = useState(months[months.length - 1]);
  const undated = shelf(library).filter(e => !e.date).length;

  const go = (label: string, step: 'month' | 'year', back: boolean) => {
    const to = month && monthNear(months, month, step, back);
    return <Button label={label} off={!to} onPress={() => setMonth(to)} />;
  };
  return (
    <View style={styles.page}>
      {month ? (
        <>
          <Heading>{monthName(month)}</Heading>
          <View style={styles.week}>
            {WEEKDAYS.map(d => (
              <Words key={d} style={styles.weekday}>
                {d}
              </Words>
            ))}
          </View>
          {weeksOf(month).map((week, i) => (
            <View key={i} style={styles.week}>
              {week.map((day, n) => {
                const has = day === null ? undefined : days.get(day);
                const number = day === null ? '' : String(Number(day.slice(8)));
                if (!day || !has) {
                  return (
                    <View key={n} style={styles.day}>
                      <Words style={styles.none}>{number}</Words>
                    </View>
                  );
                }
                const open = has.solved < has.count;
                return (
                  <TouchableOpacity key={n} activeOpacity={1} accessibilityRole="button" style={[styles.day, styles.has, open && styles.open]} onPress={() => onDay(day)}>
                    <Words style={[styles.number, open && styles.white]}>{number}</Words>
                    {has.count > 1 && <Words style={[styles.many, open && styles.white]}>{`${has.count} puzzles`}</Words>}
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
          <View style={styles.moves}>
            {go('‹  Year', 'year', true)}
            <Gap />
            {go('‹  Month', 'month', true)}
            <View style={styles.between} />
            {go('Month  ›', 'month', false)}
            <Gap />
            {go('Year  ›', 'year', false)}
          </View>
          <View style={styles.legend}>
            <Lines lines={['Black days have puzzles to solve. On framed days you solved them all.']} />
          </View>
        </>
      ) : (
        <View style={styles.legend}>
          <Lines lines={['None of your puzzles says which day it is from.']} />
        </View>
      )}
      {undated > 0 && (
        <View style={styles.undated}>
          <Button label={`Without a date (${undated})`} onPress={() => onDay('none')} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: {flex: 1},
  week: {flexDirection: 'row'},
  weekday: {flex: 1, textAlign: 'center', fontSize: mm(3), color: '#000', marginBottom: mm(1.5)},
  day: {flex: 1, height: mm(11), margin: mm(0.6), borderRadius: mm(1.2), alignItems: 'center', justifyContent: 'center'},
  has: {borderWidth: 2, borderColor: '#000'},
  open: {backgroundColor: '#000'},
  number: {fontSize: mm(4.2), fontWeight: 'bold', color: '#000'},
  none: {fontSize: mm(4.2), color: '#999'},
  many: {fontSize: mm(2.5), color: '#000'},
  white: {color: '#fff'},
  moves: {flexDirection: 'row', marginTop: mm(5)},
  between: {flex: 1},
  legend: {marginTop: mm(4)},
  undated: {flexDirection: 'row', marginTop: mm(4)},
});

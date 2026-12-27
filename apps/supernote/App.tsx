import type {LibraryEntry} from '@inkcross/core';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {StyleSheet, Text, View} from 'react-native';

import config from './PluginConfig.json';
import {app, checker} from './src/app';
import {errorText} from './src/host/errors';
import {nativeModule} from './src/host/native';
import type {OpenChoices, OpenResult} from './src/library/LibraryApp';
import {COPY, shown} from './src/library/paths';
import {Library} from './src/screens/Library';
import {Review} from './src/screens/Review';
import {onShown} from './src/screens/shown';
import {Button, Lines, mm} from './src/screens/ui';

type Screen =
  | {at: 'library'}
  /** InkCross could not start, so there is no library to show. */
  | {at: 'stuck'; why: string}
  | {at: 'busy'; text: string}
  | {at: 'more'}
  /** Squares that Check was unsure about, or marked wrong. */
  | {at: 'review'}
  | {at: 'ask'; title: string; text: string; yes: string; go: () => void};

const home = (): Screen => (checker.review ? {at: 'review'} : {at: 'library'});

/** Lets the screen show a message before the work that follows holds everything up. */
const painted = async () => {
  try {
    await nativeModule().delay(80);
  } catch {
    // The work itself will say what is wrong.
  }
};

export default function App(): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>({at: 'busy', text: 'Opening your puzzles…'});
  const [lines, setLines] = useState<string[]>([]);
  /** A second tap while something is running does nothing. */
  const running = useRef(false);

  const run = useCallback(async (text: string, work: () => Promise<Screen>) => {
    if (running.current) {
      return;
    }
    running.current = true;
    setScreen({at: 'busy', text});
    try {
      await painted();
      setScreen(await work());
    } catch (e) {
      setLines([errorText(e)]);
      setScreen({at: 'library'});
    } finally {
      running.current = false;
    }
  }, []);

  const start = useCallback(
    () =>
      run('Opening your puzzles…', async () => {
        try {
          setLines(await app.start());
          return home();
        } catch (e) {
          return {at: 'stuck', why: errorText(e)};
        }
      }),
    [run],
  );

  useEffect(() => {
    start();
    // The list may have changed, and the last message is old news.
    const refresh = () => {
      if (!running.current) {
        setLines([]);
        setScreen(now => (now.at === 'stuck' ? now : home()));
      }
    };
    app.changed = refresh;
    return onShown(refresh);
  }, [start]);

  /** The library is what the owner comes back to. */
  const opened = (result: OpenResult): Screen => {
    if (result.kind === 'trouble') {
      setLines(result.lines);
    }
    return {at: 'library'};
  };

  const open = useCallback(
    (entry: LibraryEntry, choices: OpenChoices = {}): Promise<void> =>
      run(entry.note && !choices.again ? `Opening “${entry.title}”…` : `Printing “${entry.title}”…`, async () => {
        setLines([]);
        const result = await app.open(entry.id, choices);
        switch (result.kind) {
          case 'lost-note':
            return {
              at: 'ask',
              title: entry.title,
              text: 'The note for this puzzle is gone from the Note folder. Print the puzzle again in a new, empty note?',
              yes: 'Print it again',
              go: () => open(entry, {...choices, again: true}),
            };
          case 'small-squares':
            return {
              at: 'ask',
              title: entry.title,
              text: `This is a large grid. Its squares would be ${result.squareMm.toFixed(1)} mm wide, which is small for writing. Print it anyway?`,
              yes: 'Print it',
              go: () => open(entry, {...choices, smallIsFine: true}),
            };
          default:
            return opened(result);
        }
      }),
    [run],
  );

  const add = () =>
    run('Looking for puzzle files…', async () => {
      let last = Date.now();
      const said = await app.addPuzzles((done, total) => {
        // Each change makes the screen flash, so not for every file.
        if (Date.now() - last > 2000) {
          last = Date.now();
          setScreen({at: 'busy', text: `Adding puzzle ${done + 1} of ${total}…`});
        }
      });
      setLines(said);
      return {at: 'library'};
    });

  const teach = () =>
    run('Opening the letter sheet…', async () => {
      setLines([]);
      return opened(await app.openSheet());
    });

  /** Work that only has something to say when it is done. */
  const tell = (text: string, work: () => Promise<string[]>) => (): void => {
    run(text, async () => {
      setLines(await work());
      return {at: 'library'};
    });
  };

  return (
    <View style={styles.page}>
      <View style={styles.head}>
        <Text style={styles.name}>Crosswords</Text>
        {screen.at === 'library' && app.library.entries.length > 0 && (
          <>
            <Button main label="Add puzzles" onPress={add} />
            <View style={styles.space} />
          </>
        )}
        {screen.at === 'library' && (
          <>
            <Button label="More" onPress={() => setScreen({at: 'more'})} />
            <View style={styles.space} />
          </>
        )}
        {screen.at === 'more' && (
          <>
            <Button main label="Back to your puzzles" onPress={() => setScreen({at: 'library'})} />
            <View style={styles.space} />
          </>
        )}
        <Button label="Close" onPress={() => app.close()} />
      </View>

      {screen.at === 'busy' && <Text style={styles.busy}>{screen.text}</Text>}

      {screen.at === 'stuck' && (
        <View style={styles.panel}>
          <Text style={styles.big}>InkCross could not start</Text>
          <Lines lines={[screen.why]} />
          <View style={styles.choices}>
            <Button main label="Try again" onPress={start} />
          </View>
        </View>
      )}

      {screen.at === 'library' && (
        <Library
          library={app.library}
          lines={lines}
          year={new Date().getFullYear()}
          onOpen={open}
          onAdd={add}
          onSamples={tell('Adding three samples…', () => app.addSamples())}
          onTeach={app.letters.offerSheet ? teach : undefined}
          onNotNow={() => app.letters.notNow().then(() => setScreen({at: 'library'}))}
        />
      )}

      {screen.at === 'ask' && (
        <View style={styles.panel}>
          <Text style={styles.big}>{screen.title}</Text>
          <Lines lines={[screen.text]} />
          <View style={styles.choices}>
            <Button main label={screen.yes} onPress={screen.go} />
            <View style={styles.space} />
            <Button label="Not now" onPress={() => setScreen({at: 'library'})} />
          </View>
        </View>
      )}

      {screen.at === 'review' && checker.review && (
        <Review
          review={checker.review}
          onDone={answers => {
            setScreen({at: 'library'});
            checker.answer(answers);
          }}
        />
      )}

      {screen.at === 'more' && (
        <View style={styles.panel}>
          <Text style={styles.big}>Your handwriting</Text>
          <Lines
            lines={[
              app.letters.count
                ? `InkCross knows ${app.letters.count} of the 26 letters in your own writing. To teach it more, write on the letter sheet and tap Check there.`
                : 'InkCross reads better once it has seen your letters. Write the alphabet on the letter sheet and tap Check there. It takes about two minutes.',
            ]}
          />
          <View style={styles.choices}>
            <Button label="Open the letter sheet" onPress={teach} />
            {app.letters.count > 0 && (
              <>
                <View style={styles.space} />
                <Button
                  label="Forget my letters"
                  onPress={() =>
                    setScreen({
                      at: 'ask',
                      title: 'Your handwriting',
                      text: 'Forget every letter InkCross has learned from you? Do this when somebody else is going to use this tablet. Your notes stay as they are.',
                      yes: 'Forget them',
                      go: tell('Forgetting your letters…', () => app.forgetLetters()),
                    })
                  }
                />
              </>
            )}
          </View>
          <Text style={styles.big}>Your library</Text>
          <Lines lines={[`InkCross keeps a copy of your puzzles in ${shown(COPY)}, and uses it if you ever have to install the plugin again.`]} />
          <View style={styles.choices}>
            <Button label="Update the copy now" onPress={tell('Copying your puzzles…', () => app.writeCopy())} />
          </View>
          <Text style={styles.big}>Something went wrong?</Text>
          <Lines lines={['A report says what InkCross did and how long it took. It has no puzzle titles, note names or handwriting in it.']} />
          <View style={styles.choices}>
            <Button label="Save a report" onPress={tell('Saving the report…', () => app.writeReport())} />
          </View>
          <Text style={styles.version}>{`InkCross ${config.versionName}, build ${config.versionCode}`}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: {flex: 1, backgroundColor: '#fff', paddingTop: mm(9), paddingHorizontal: mm(7), paddingBottom: mm(6)},
  head: {flexDirection: 'row', alignItems: 'center', borderBottomWidth: 3, borderColor: '#000', paddingBottom: mm(3.5)},
  name: {flex: 1, fontFamily: 'serif', fontSize: mm(5.6), fontWeight: 'bold', color: '#000'},
  busy: {fontFamily: 'serif', fontSize: mm(5), color: '#000', marginTop: mm(14)},
  panel: {flex: 1, paddingTop: mm(4)},
  big: {fontFamily: 'serif', fontSize: mm(5.4), fontWeight: 'bold', color: '#000', marginTop: mm(6), marginBottom: mm(2.5)},
  choices: {flexDirection: 'row', marginTop: mm(5)},
  space: {width: mm(3)},
  version: {fontSize: mm(2.7), color: '#333', marginTop: mm(8)},
});

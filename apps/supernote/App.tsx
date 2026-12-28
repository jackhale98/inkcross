import {browse, isEmptyFilter, localDay, type Filter, type LibraryEntry, type Release} from '@inkcross/core';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {StyleSheet, View} from 'react-native';

import config from './PluginConfig.json';
import {app, checker} from './src/app';
import {errorText} from './src/host/errors';
import {nativeModule, type FoundFile} from './src/host/native';
import {AMOUNTS, type SourceView, type Today} from './src/library/Downloads';
import type {Which} from './src/library/importer';
import type {OpenChoices, OpenResult} from './src/library/LibraryApp';
import {notesIn, shown, type Place} from './src/library/paths';
import type {Shelf} from './src/library/picker';
import {Address} from './src/screens/Address';
import {Calendar} from './src/screens/Calendar';
import {Edit} from './src/screens/Edit';
import {Files} from './src/screens/Files';
import {describe, FilterScreen} from './src/screens/FilterScreen';
import {Folder} from './src/screens/Folder';
import {Library} from './src/screens/Library';
import {More} from './src/screens/More';
import {Picker} from './src/screens/Picker';
import {Review} from './src/screens/Review';
import {Sources} from './src/screens/Sources';
import {onShown} from './src/screens/shown';
import {Button, Gap, Heading, Lines, mm, Scale, SCALES, Words} from './src/screens/ui';

type Screen =
  | {at: 'library'}
  /** InkCross could not start, so there is no library to show. */
  | {at: 'stuck'; why: string}
  | {at: 'busy'; text: string}
  | {at: 'more'}
  /** Squares that Check was unsure about, or marked wrong. */
  | {at: 'review'}
  | {at: 'sources'}
  /** Typing the address of a puzzle or a site. `start` is what did not work the last time. */
  | {at: 'address'; start?: string}
  /** The library by day. */
  | {at: 'calendar'}
  | {at: 'filter'}
  /** Tags for one puzzle, and putting it away. */
  | {at: 'edit'; id: string}
  /** Where new notes go. */
  | {at: 'folder'}
  /** Choosing puzzle files in a folder. */
  | {at: 'pick'; shelf: Shelf; page: number; find: string}
  /** Which of many new puzzle files to add, after looking everywhere. */
  | {at: 'files'}
  /** `from` is where "Not now" leads, if not to the library. */
  | {at: 'ask'; title: string; text: string | string[]; yes: string; go: () => void; others?: {label: string; go: () => void}[]; from?: Screen};

type Main = 'library' | 'more' | 'sources' | 'address' | 'calendar' | 'filter' | 'folder';
/** Where the button at the top leads from each of these. */
const BACK: Partial<Record<Screen['at'], {to: Main; label: string}>> = {
  more: {to: 'library', label: 'Back to your puzzles'},
  sources: {to: 'library', label: 'Back to your puzzles'},
  calendar: {to: 'library', label: 'Back to your puzzles'},
  filter: {to: 'library', label: 'Back to your puzzles'},
  edit: {to: 'library', label: 'Back to your puzzles'},
  pick: {to: 'library', label: 'Back to your puzzles'},
  address: {to: 'sources', label: 'Back to the sites'},
  folder: {to: 'more', label: 'Back to the settings'},
};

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
  const [filter, setFilter] = useState<Filter>({});
  const [page, setPage] = useState(0);
  /** A second tap while something is running does nothing. */
  const running = useRef(false);

  /** `patience`: how many milliseconds the screen may stay as it is, so that something quick does not make it flash. */
  const run = useCallback(async (text: string, work: () => Promise<Screen>, patience = 0) => {
    if (running.current) {
      return;
    }
    running.current = true;
    const busy = () => setScreen({at: 'busy', text});
    const timer = patience ? setTimeout(busy, patience) : undefined;
    try {
      if (!patience) {
        busy();
        await painted();
      }
      setScreen(await work());
    } catch (e) {
      setLines([errorText(e)]);
      setScreen({at: 'library'});
    } finally {
      clearTimeout(timer);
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
              text: result.out
                ? 'The note for this puzzle is on an SD card that is not in the tablet. Put the card back and open the puzzle again, or print it again in a new, empty note.'
                : 'The note for this puzzle is gone from the Note folder. Print the puzzle again in a new, empty note?',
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

  /** Each change makes the screen flash, so not for every file. */
  const counting = (doing: string) => {
    let last = Date.now();
    return (done: number, total: number) => {
      if (Date.now() - last > 2000) {
        last = Date.now();
        setScreen({at: 'busy', text: `${doing} puzzle ${done + 1} of ${total}…`});
      }
    };
  };

  const year = new Date().getFullYear();

  const show = (at: Main) => {
    setLines([]);
    setScreen({at});
    if (screen.at === 'edit') {
      app.backUp();
    }
  };
  const showPuzzles = (which: Filter) => {
    setFilter(which);
    setPage(0);
    show('library');
  };
  /** What just came in must not be hidden by a filter. */
  const arrived = (said: string[]): Screen => {
    setLines(said);
    setFilter({});
    setPage(0);
    return {at: 'library'};
  };

  /** Asks about files with puzzles that the owner deleted, if there were any, and then goes on to `next`. */
  const added = (said: string[], next: Screen, after: Screen): Screen => {
    const n = app.deletedFiles.length;
    if (!n) {
      return next;
    }
    return {
      at: 'ask',
      title: n === 1 ? 'Add a deleted puzzle again?' : 'Add deleted puzzles again?',
      text: said,
      yes: n === 1 ? 'Add it again' : `Add all ${n} again`,
      go: () => {
        run('Adding them again…', async () => {
          arrived(await app.addDeleted(counting('Adding')));
          return after;
        });
      },
      from: next,
    };
  };
  const add = (which?: Which) =>
    run('Looking for puzzle files…', async () => {
      const said = await app.addPuzzles(counting('Adding'), which);
      const library = arrived(said);
      return added(said, app.newFiles.length ? {at: 'files'} : library, library);
    });

  /** Without a path: where the owner chose files the last time. */
  const look = (path?: string) =>
    run(
      'Opening the folder…',
      async () => {
        const {lines: said, shelf} = await app.look(path);
        setLines(said);
        return shelf ? {at: 'pick', shelf, page: 0, find: ''} : {at: 'library'};
      },
      800,
    );
  /** The list stays where it was, so that more can be added. */
  const addPicked = (files: FoundFile[], one: boolean, from: Screen) =>
    run(
      'Adding…',
      async () => {
        const said = await app.addPicked(files, one, counting('Adding'));
        arrived(said);
        return added(said, from, from);
      },
      one ? 800 : 0,
    );

  /** Work on one puzzle, or on every puzzle that a filter finds. */
  const puzzles = (entries: LibraryEntry[]) => (entries.length === 1 ? `“${entries[0]!.title}”` : `${entries.length} puzzles`);
  /** So that nobody puts away more than they meant to. */
  const whichOnes = (entries: LibraryEntry[]) => (entries.length > 1 ? [`Your filter found them: ${describe(filter, id => app.sourceName(id), year)}`] : []);
  const archive = (entries: LibraryEntry[], after: (said: string[]) => Screen) => {
    const back = entries.every(e => e.archived);
    run(back ? 'Putting them back…' : 'Archiving…', async () => after(await app.archive(entries.map(e => e.id), !back)));
  };
  const askToDelete = (entries: LibraryEntry[], after: (said: string[]) => Screen) => {
    const one = entries.length === 1;
    const notes = entries.filter(e => e.note).length;
    setScreen({
      at: 'ask',
      title: `Delete ${puzzles(entries)}?`,
      text: [
        ...whichOnes(entries),
        `InkCross forgets ${one ? 'this puzzle' : 'these puzzles'} and how far you got. This cannot be undone.`,
        ...(notes ? [`InkCross never deletes a note. ${one ? 'The one for this puzzle stays' : notes === 1 ? 'The one that belongs to them stays' : `The ${notes} that belong to them stay`}, with everything you wrote.`] : []),
        ...(entries.some(e => !e.archived) ? [`Archiving only takes ${one ? 'it' : 'them'} out of the list.`] : []),
      ],
      yes: 'Delete',
      go: () => {
        run('Deleting…', async () => after(await app.remove(entries.map(e => e.id))));
      },
      ...(entries.some(e => !e.archived) ? {others: [{label: 'Archive', go: () => archive(entries, after)}]} : {}),
      from: screen,
    });
  };
  const askToArchive = (entries: LibraryEntry[]) => {
    const one = entries.length === 1;
    setScreen({
      at: 'ask',
      title: `${filter.archived ? 'Put back' : 'Archive'} ${puzzles(entries)}?`,
      text: [
        ...whichOnes(entries),
        filter.archived
          ? `${one ? 'It goes' : 'They go'} back into the list and the calendar.`
          : `${one ? 'It leaves' : 'They leave'} the list and the calendar. Notes, tags and progress stay, and you can put ${one ? 'it' : 'them'} back at any time.`,
      ],
      yes: filter.archived ? 'Put back' : 'Archive',
      go: () => archive(entries, arrived),
      from: screen,
    });
  };
  /** The list stays as it was, only without this puzzle. */
  const handled = (said: string[]): Screen => {
    setLines(said);
    return {at: 'library'};
  };

  /** Work on the list of sites, which is what shows afterwards. */
  const onSites = (text: string, work: () => Promise<string[] | void>) =>
    run(text, async () => {
      setLines((await work()) ?? []);
      return {at: 'sources'};
    });

  /** While the tablet is online for puzzles, it is also the moment to hear of a new version. */
  const withNews = async (said: string[]): Promise<string[]> => {
    const newer = await app.updates.glance(localDay(new Date()));
    return newer ? [...said, `Build ${newer.build} of InkCross is out. Tap More to get it.`] : said;
  };

  const today = () => {
    if (!app.downloads.anyOn) {
      show('sources');
      setLines(['Turn on at least one site first.']);
      return;
    }
    run('Looking for new puzzles…', async () => {
      setLines([]);
      const found: Today = await app.downloads.today(counting('Getting'));
      if (found.kind === 'done') {
        return arrived(await withNews(found.lines));
      }
      const get = (newestOnly: boolean) => () => {
        run('Getting your puzzles…', async () => {
          return arrived(await withNews(await found.get(newestOnly, counting('Getting'))));
        });
      };
      return {
        at: 'ask',
        title: 'Today’s puzzles',
        text: found.sure
          ? `There are ${found.count} new puzzles from the last week. Get them all?`
          : `There are up to ${found.count} new puzzles from the last week. Get them all?`,
        yes: 'Get them all',
        go: get(false),
        others: [{label: 'Only the newest', go: get(true)}],
      };
    });
  };

  const more = (v: SourceView) => {
    const [few, ...others] = AMOUNTS.map(n => ({
      label: `Get ${n}`,
      go: () => {
        onSites(`Getting puzzles from ${v.name}…`, () => app.downloads.more(v.id, n, counting('Getting')));
      },
    }));
    setLines([]);
    setScreen({at: 'ask', title: v.name, text: 'How many puzzles? InkCross takes the newest ones that you do not have yet, however old they are.', yes: few!.label, go: few!.go, others, from: {at: 'sources'}});
  };

  const removeSite = (v: SourceView) =>
    setScreen({
      at: 'ask',
      title: v.name,
      text: 'Remove this site from your list? The puzzles you got from it stay.',
      yes: 'Remove it',
      go: () => onSites('Removing…', () => app.downloads.remove(v.id)),
    });

  const tryAddress = (address: string) =>
    run('Trying this address…', async () => {
      const {ok, lines: said} = await app.downloads.add(address);
      setLines(said);
      return ok ? arrived(said) : {at: 'address', start: address};
    });

  const teach = () =>
    run('Opening the letter sheet…', async () => {
      setLines([]);
      return opened(await app.openSheet());
    });

  /** Work that only has something to say when it is done. */
  const tell = (text: string, work: () => Promise<string[]>, at: 'library' | 'more' = 'more') => (): void => {
    run(text, async () => {
      setLines(await work());
      return {at};
    });
  };

  const forget = () =>
    setScreen({
      at: 'ask',
      title: 'Your handwriting',
      text: 'Forget every letter InkCross has learned from you? Do this when somebody else is going to use this tablet. Your notes stay as they are.',
      yes: 'Forget them',
      go: tell('Forgetting your letters…', () => app.forgetLetters()),
    });

  const askToMove = (news: string) => {
    const n = app.strays;
    setScreen({
      at: 'ask',
      title: 'Move your notes too?',
      text: [news, `${n === 1 ? 'You have 1 note' : `You have ${n} notes`} from InkCross in other folders. ${n === 1 ? 'It moves' : 'They move'} with everything you wrote.`],
      yes: n === 1 ? 'Move it' : 'Move them',
      go: tell('Moving your notes…', () => app.moveNotes()),
    });
  };

  const useFolder = (place: Place) => {
    app.choose({folder: place.folder, card: place.card}).then(() => {
      app.backUp();
      const news = `New notes go to ${shown(notesIn(place))}.`;
      if (app.strays) {
        askToMove(news);
        return;
      }
      const n = app.apart;
      setLines(
        n
          ? [news, `${n === 1 ? '1 note stays' : `${n} notes stay`} on ${place.card ? 'the tablet' : 'an SD card'}. You can move ${n === 1 ? 'it' : 'them'} in the tablet’s own file list, and InkCross finds ${n === 1 ? 'it' : 'them'} again.`]
          : [news],
      );
      setScreen({at: 'more'});
    });
  };

  const getUpdate = (release: Release) =>
    run(`Getting build ${release.build}…`, async () => {
      const got = await app.fetchUpdate(release);
      if ('lines' in got) {
        setLines(got.lines);
        return {at: 'more'};
      }
      return {
        at: 'ask',
        title: `Build ${release.build} is ready to install`,
        text: [
          `It is on your tablet as ${shown(got.path)}.`,
          'Close InkCross. Then open Settings → Apps → Plugins → Add Plugin on the tablet, and choose that file.',
          'If InkCross then asks for a restart, restart the tablet. A copy of your puzzles is in Document/Crosswords, in case the tablet starts afresh.',
        ],
        yes: 'Close InkCross',
        go: () => app.close(),
      };
    });

  const update = () => {
    if (app.updates.newer) {
      askUpdate(app.updates.newer);
      return;
    }
    run('Asking GitHub…', async () => {
      setLines([]);
      const found = await app.lookForUpdate();
      if ('problem' in found || !found.newer) {
        setLines(['problem' in found ? found.problem : 'You have the newest build.']);
        return {at: 'more'};
      }
      return updateQuestion(found.newer);
    });
  };
  const updateQuestion = (release: Release): Screen => ({
    at: 'ask',
    title: `Build ${release.build} is out`,
    text: `InkCross can download it (${(release.size / 1e6).toFixed(1)} MB) to the MyStyle folder. The last step is yours: the tablet lets nobody but you install a plugin.`,
    yes: 'Download it',
    go: () => getUpdate(release),
  });
  const askUpdate = (release: Release) => setScreen(updateQuestion(release));

  const back = BACK[screen.at];
  const edited = screen.at === 'edit' ? app.library.entries.find(e => e.id === screen.id) : undefined;

  return (
    <Scale.Provider value={SCALES[app.settings.text]}>
    <View style={styles.page}>
      <View style={styles.head}>
        <Words style={styles.name}>Crosswords</Words>
        {screen.at === 'library' && (
          <>
            <Button label="More" onPress={() => show('more')} />
            <Gap />
          </>
        )}
        {back && (
          <>
            <Button label={back.label} onPress={() => show(back.to)} />
            <Gap />
          </>
        )}
        <Button label="Close" onPress={() => app.close()} />
      </View>

      {screen.at === 'busy' && <Words style={styles.busy}>{screen.text}</Words>}

      {screen.at === 'stuck' && (
        <View style={styles.panel}>
          <Heading>InkCross could not start</Heading>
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
          year={year}
          filter={filter}
          filterText={isEmptyFilter(filter) ? '' : describe(filter, id => app.sourceName(id), year)}
          page={page}
          onPage={setPage}
          onOpen={open}
          onEdit={e => setScreen({at: 'edit', id: e.id})}
          onCalendar={() => show('calendar')}
          onFilter={() => show('filter')}
          onShowAll={() => showPuzzles({})}
          onAdd={() => look()}
          onToday={today}
          onSources={() => show('sources')}
          onSamples={tell('Adding three samples…', () => app.addSamples(), 'library')}
          onTeach={app.letters.offerSheet ? teach : undefined}
          onNotNow={() => app.letters.notNow().then(() => setScreen({at: 'library'}))}
        />
      )}

      {screen.at === 'ask' && (
        <View style={styles.panel}>
          <Heading>{screen.title}</Heading>
          <Lines lines={([] as string[]).concat(screen.text)} />
          <View style={styles.choices}>
            <Button main label={screen.yes} onPress={screen.go} />
            <Gap />
            {screen.others?.map(({label, go}) => (
              <React.Fragment key={label}>
                <Button label={label} onPress={go} />
                <Gap />
              </React.Fragment>
            ))}
            <Button label="Not now" onPress={() => setScreen(screen.from ?? {at: 'library'})} />
          </View>
        </View>
      )}

      {screen.at === 'sources' && (
        <Sources
          views={app.downloads.views}
          lines={lines}
          year={year}
          onTurn={(id, on) => app.downloads.turn(id, on).then(() => show('sources'))}
          onMore={more}
          onRemove={removeSite}
          onAddress={() => show('address')}
          onToday={app.downloads.anyOn ? today : undefined}
        />
      )}

      {screen.at === 'pick' && (
        <Picker
          key={screen.shelf.path}
          shelf={screen.shelf}
          library={app.library}
          lines={lines}
          page={screen.page}
          find={screen.find}
          onPage={n => setScreen({...screen, page: n})}
          onFind={find => setScreen({...screen, find, page: 0})}
          onOpen={look}
          onAdd={file => addPicked([file], true, screen)}
          onAll={files => addPicked(files, false, screen)}
          onEverywhere={() => add()}
        />
      )}

      {screen.at === 'files' && <Files found={app.newFiles} lines={lines} onAdd={folder => add({folder})} onAll={() => add({all: true})} onDone={() => show('library')} />}

      {screen.at === 'address' && <Address key={screen.start} start={screen.start} lines={lines} today={localDay(new Date())} onTry={tryAddress} />}

      {screen.at === 'review' && checker.review && (
        <Review
          review={checker.review}
          onDone={answers => {
            setScreen({at: 'library'});
            checker.answer(answers);
          }}
        />
      )}

      {screen.at === 'calendar' && <Calendar library={app.library} onDay={day => showPuzzles({day})} />}

      {screen.at === 'filter' && (
        <FilterScreen library={app.library} filter={filter} sourceName={id => app.sourceName(id)} onChange={setFilter} onShow={() => showPuzzles(filter)}
          onArchive={() => askToArchive(browse(app.library, filter))} onDelete={() => askToDelete(browse(app.library, filter), arrived)} />
      )}

      {edited && (
        <Edit
          library={app.library}
          entry={edited}
          year={year}
          onTags={tags => app.setTags(edited.id, tags).then(() => setScreen({at: 'edit', id: edited.id}))}
          onDone={() => show('library')}
          onArchive={() => archive([edited], handled)}
          onDelete={() => askToDelete([edited], handled)}
        />
      )}

      {screen.at === 'folder' && <Folder start={app.settings} onCards={app.cards} onList={app.folders} onUse={useFolder} />}

      {screen.at === 'more' && (
        <More
          settings={app.settings}
          lines={lines}
          letters={app.letters.count}
          version={config.versionName}
          build={config.versionCode}
          newer={app.updates.newer}
          onText={text => app.choose({text}).then(() => setScreen({at: 'more'}))}
          strays={app.strays}
          onFolder={() => show('folder')}
          onMove={() => askToMove(`New notes go to ${shown(notesIn(app.settings))}.`)}
          onTeach={teach}
          onForget={forget}
          onCopy={tell('Copying your puzzles…', () => app.writeCopy())}
          onUpdate={update}
          onReport={tell('Saving the report…', () => app.writeReport())}
        />
      )}
    </View>
    </Scale.Provider>
  );
}

const styles = StyleSheet.create({
  page: {flex: 1, backgroundColor: '#fff', paddingTop: mm(9), paddingHorizontal: mm(7), paddingBottom: mm(6)},
  head: {flexDirection: 'row', alignItems: 'center', borderBottomWidth: 3, borderColor: '#000', paddingBottom: mm(3.5)},
  name: {flex: 1, fontFamily: 'serif', fontSize: mm(5.6), fontWeight: 'bold', color: '#000'},
  busy: {fontFamily: 'serif', fontSize: mm(5), color: '#000', marginTop: mm(14)},
  panel: {flex: 1},
  choices: {flexDirection: 'row', marginTop: mm(5)},
});

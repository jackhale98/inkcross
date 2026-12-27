import React, {useCallback, useEffect, useState} from 'react';
import {PixelRatio, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {PluginManager} from 'sn-plugin-lib';

import {check, setViewOpen} from './src/check';
import {probeDownload} from './src/download';
import {stoppedSteps} from './src/journal';
import {onChange, onStep, report, restoreReport, saveReport, type Step} from './src/report';
import {findPrivateDir, openTestNote, startTest} from './src/start';

/** The Nomad's screen has 300 pixels to the inch. */
const mm = (n: number) => (n * 300) / 25.4 / PixelRatio.get();

const QUESTIONS = [
  {id: 'sharp', ask: 'Was the printing on the test page sharp?', options: ['Yes', 'A little blurry', 'No']},
  {id: 'page2', ask: 'Did the note have a second page, with a crossword and its clues on it?', options: ['Yes', 'No']},
  {
    id: 'marks',
    ask: 'After the first Spike Check, which small marks did you see?',
    options: ['Triangles and question marks', 'Only triangles', 'Only question marks', 'None'],
  },
  {id: 'cleared', ask: 'After the second Spike Check, did the marks go and your writing stay?', options: ['Yes', 'Marks stayed', 'Writing changed']},
  {id: 'size', ask: 'Which squares felt best to write in?', options: ['Grid 1 (small)', 'Grid 2 (medium)', 'Grid 3 (large)']},
];

type Screen = 'home' | 'working' | 'ready' | 'questions' | 'done';

function Button({label, onPress, quiet}: {label: string; onPress: () => void; quiet?: boolean}) {
  return (
    <TouchableOpacity activeOpacity={1} accessibilityRole="button" style={[styles.button, quiet && styles.quiet]} onPress={onPress}>
      <Text style={[styles.buttonText, quiet && styles.quietText]}>{label}</Text>
    </TouchableOpacity>
  );
}

export default function App(): React.JSX.Element {
  const [screen, setScreen] = useState<Screen>('home');
  const [message, setMessage] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const [question, setQuestion] = useState(0);

  useEffect(() => {
    setViewOpen(true);
    onStep((s: Step) => setLog(l => [...l, `${s.ok ? 'ok' : 'FAILED'}  ${s.name}${s.error ? `: ${s.error}` : ''}`].slice(-12)));
    const show = () => {
      const r = report();
      if (r?.answers.checksDone && !r.answers.size) {
        setMessage('');
        setScreen('questions');
      } else if (r?.notePath && !r.answers.size) {
        setScreen(s => (s === 'home' ? 'ready' : s));
      }
    };
    onChange(show);
    findPrivateDir()
      .then(restoreReport)
      .then(() => {
        show();
        const steps = stoppedSteps();
        if (steps.length && !report()?.answers.checksDone) {
          setMessage(`The tablet closed the plugin during: ${steps.join('; ')}. The test now leaves that out.`);
        }
      })
      .catch(e => setMessage(String((e as Error).message)));
    return () => {
      setViewOpen(false);
      onStep(() => undefined);
      onChange(() => undefined);
    };
  }, []);

  const start = useCallback(async () => {
    setLog([]);
    setMessage('');
    setQuestion(0);
    setScreen('working');
    const result = await startTest().catch(e => ({ok: false, message: `The test stopped: ${(e as Error).message}`}));
    setMessage(result.message);
    setScreen(result.ok ? 'ready' : 'home');
    if (result.ok) {
      await openTestNote();
    }
  }, []);

  const open = useCallback(async () => {
    if (!(await openTestNote())) {
      setMessage('The tablet would not open it. Open the note yourself: Note, Crosswords, InkCross test.');
    }
  }, []);

  const again = useCallback(async () => {
    setMessage('Testing the download.');
    const ok = await probeDownload();
    await saveReport();
    setMessage(ok ? 'The download worked.' : 'The download did not work. Is Wi-Fi on?');
  }, []);

  const answer = useCallback(
    async (value: string) => {
      const r = report();
      if (!r) {
        return;
      }
      r.answers[QUESTIONS[question]!.id] = value;
      if (question + 1 < QUESTIONS.length) {
        setQuestion(question + 1);
        return;
      }
      setMessage((await saveReport()) ? '' : 'The results could not be saved to the Document folder.');
      setScreen('done');
    },
    [question],
  );

  const close = () => PluginManager.closePluginView().catch(() => false);

  /** The marks are on the page behind this view, so it has to get out of the way afterwards. */
  const checkHere = async () => {
    setMessage('Checking. This takes up to two minutes.');
    await check('view');
    setMessage('');
    if (!report()?.answers.checksDone) {
      await close();
    }
  };

  const file = report()?.reportPath.replace('/storage/emulated/0/', '') ?? '';
  const q = QUESTIONS[question]!;

  return (
    <View style={styles.page}>
      <Text style={styles.title}>InkCross Spike</Text>
      {message !== '' && <Text style={styles.text}>{message}</Text>}

      {screen === 'home' && (
        <>
          <Text style={styles.text}>
            This makes a test note, prints three small grids in it and measures how the tablet reads your writing. It touches no other note.
            Turn Wi-Fi on first: it also downloads one small file.
          </Text>
          <Button label="Start" onPress={start} />
        </>
      )}

      {screen === 'working' && (
        <>
          <Text style={styles.text}>Working. This takes about a minute. Choose Always allow if the tablet asks.</Text>
          {log.map((l, i) => (
            <Text key={i} style={styles.log}>
              {l}
            </Text>
          ))}
        </>
      )}

      {screen === 'ready' && (
        <>
          <Text style={styles.text}>Follow the steps printed on it.</Text>
          <Button label="Open the test page" onPress={open} />
          <Button quiet label="Spike Check does nothing? Run it from here" onPress={checkHere} />
          <Button quiet label="Test the download again" onPress={again} />
          <Button quiet label="Start again with a new test page" onPress={start} />
        </>
      )}

      {screen === 'questions' && (
        <>
          <Text style={styles.text}>
            Question {question + 1} of {QUESTIONS.length}
          </Text>
          <Text style={styles.question}>{q.ask}</Text>
          {q.options.map(o => (
            <Button key={o} label={o} onPress={() => answer(o)} />
          ))}
        </>
      )}

      {screen === 'done' && (
        <>
          <Text style={styles.question}>Thank you. The test is finished.</Text>
          <Text style={styles.text}>Please send back this file:</Text>
          <Text style={styles.text}>{file}</Text>
        </>
      )}

      <Button quiet label="Close" onPress={close} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: {flex: 1, backgroundColor: '#fff', padding: mm(8)},
  title: {fontSize: mm(5), fontWeight: 'bold', color: '#000', marginBottom: mm(4)},
  text: {fontSize: mm(3), lineHeight: mm(4.4), color: '#000', marginBottom: mm(4)},
  question: {fontSize: mm(3.8), lineHeight: mm(5.2), color: '#000', marginBottom: mm(4)},
  log: {fontSize: mm(2.2), lineHeight: mm(3.2), color: '#000'},
  button: {minHeight: mm(11), justifyContent: 'center', backgroundColor: '#000', paddingHorizontal: mm(4), marginBottom: mm(3)},
  quiet: {backgroundColor: '#fff', borderWidth: 2, borderColor: '#000'},
  buttonText: {fontSize: mm(3.4), color: '#fff'},
  quietText: {color: '#000'},
});

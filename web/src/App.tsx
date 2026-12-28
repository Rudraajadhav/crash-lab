import { useCallback, useEffect, useRef, useState } from 'react';
import type { LastCrash, TrialResult } from './bench/protocol';
import { Desk } from './desk/Desk';
import { Floor } from './floor/Floor';
import { NO_RULE, type Rule } from './rules/rule';
import { TrialBook } from './trials/book';
import { Trials } from './trials/Trials';
import { Verdict } from './verdict/Verdict';

type Screen = 'floor' | 'desk' | 'tests' | 'verdict';

/** The four screens, in order. The browser's Back button walks back through them. */
export function App() {
  const [screen, setScreen] = useState<Screen>('floor');
  const [crash, setCrash] = useState<LastCrash | null>(null);
  const [rule, setRule] = useState<Rule>(NO_RULE);
  const [results, setResults] = useState<TrialResult[] | null>(null);
  const book = useRef<TrialBook | null>(null);

  useEffect(() => {
    history.replaceState({ screen: 'floor' }, '');
    const back = (event: PopStateEvent) => setScreen((event.state?.screen as Screen) ?? 'floor');
    addEventListener('popstate', back);
    return () => removeEventListener('popstate', back);
  }, []);

  const go = useCallback((next: Screen) => {
    history.pushState({ screen: next }, '');
    setScreen(next);
  }, []);

  const openDesk = useCallback(
    (seen: LastCrash) => {
      setCrash(seen);
      // Starts the "no rule" and AI runs now, so they are ready when needed.
      book.current ??= new TrialBook();
      go('desk');
    },
    [go],
  );

  // Going forward in the browser after a reload can land here with nothing to show.
  if (screen === 'floor' || !crash || !book.current) return <Floor onTry={openDesk} />;
  if (screen === 'desk') {
    return <Desk crash={crash} rule={rule} onRule={setRule} onRun={() => go('tests')} onLeave={() => go('floor')} />;
  }
  if (screen === 'tests' || !results) {
    return (
      <Trials book={book.current} rule={rule} onResults={setResults} onVerdict={() => go('verdict')} onChange={() => go('desk')} />
    );
  }
  return <Verdict book={book.current} rule={rule} results={results} onChange={() => go('desk')} onLeave={() => go('floor')} />;
}

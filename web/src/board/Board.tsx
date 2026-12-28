import { useCallback, useEffect, useState } from 'react';
import { inWords } from '../rules/rule';
import buttons from '../ui/buttons.module.css';
import { Page } from '../ui/Page';
import { Ruler, Strip, type Scale } from '../ui/Strip';
import { shown } from '../verdict/words';
import css from './Board.module.css';
import { isOpen, readBoard, type Entry } from './leaderboard';

type State = 'loading' | 'failed' | { scored: Entry[]; waiting: Entry[] };

/** Fits the scores, but one terrible rule must not squash everyone else. */
function scaleFor(entries: Entry[]): Scale {
  const scores = entries.map((e) => e.official_score!);
  return {
    low: Math.max(-60, Math.floor(Math.min(-10, ...scores) / 10) * 10),
    high: Math.ceil(Math.max(40, ...scores) / 10) * 10,
    step: 20,
  };
}

function Scored({ entries }: { entries: Entry[] }) {
  const scale = scaleFor(entries);
  // Equal scores share a place.
  const place = (entry: Entry) => entries.findIndex((e) => e.official_score === entry.official_score) + 1;
  return (
    <>
      <div className={css.head} aria-hidden="true">
        <span>Official score</span>
        <Ruler scale={scale} />
      </div>
      <ol className={css.list}>
        {entries.map((entry, i) => (
          <li key={i} className={css.row} data-ours={entry.nickname === 'AI optimiser' || undefined}>
            <span className={css.place}>{place(entry)}</span>
            <span className={css.who}>
              <strong>{entry.nickname}</strong>
              {inWords(entry.rule)}
            </span>
            <span className={css.score}>
              <span className={css.official}>{shown(entry.official_score!)}</span>
              {entry.provisional_score !== null && <span>{shown(entry.provisional_score)} on the 20 public tests</span>}
            </span>
            <Strip scale={scale} value={entry.official_score!} />
          </li>
        ))}
      </ol>
    </>
  );
}

export function Board() {
  const [state, setState] = useState<State>('loading');
  const load = useCallback(() => {
    setState('loading');
    readBoard().then(setState, () => setState('failed'));
  }, []);
  useEffect(() => {
    if (isOpen) load();
  }, [load]);

  return (
    <Page name="leaderboard">
      <h1>{isOpen ? 'The best rules so far' : 'Leaderboard'}</h1>
      {!isOpen ? (
        <p>The leaderboard is not open yet. You can still test a rule and see your score.</p>
      ) : state === 'loading' ? (
        <p role="status">Loading scores.</p>
      ) : state === 'failed' ? (
        <>
          <p role="alert">The leaderboard did not answer. Everything else on this site still works.</p>
          <p>
            <button className={buttons.secondary} onClick={load}>
              Try again
            </button>
          </p>
        </>
      ) : (
        <>
          <p>
            Official scores come from 1,000 private test sessions, which are not in this site or its code. A rule that only
            suits the 20 public tests will slip down here. No rule at all scores 0.
          </p>
          {state.scored.length > 0 ? <Scored entries={state.scored} /> : <p>No official scores yet.</p>}
          {state.waiting.length > 0 && (
            <>
              <h2>Waiting for an official score</h2>
              <ul className={css.waiting}>
                {state.waiting.map((entry, i) => (
                  <li key={i}>
                    <strong>{entry.nickname}</strong> {inWords(entry.rule)}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      <p>
        <a href="#market">Crash a market and set your own rule</a>
      </p>
    </Page>
  );
}

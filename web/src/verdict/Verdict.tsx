import { useEffect, useRef, useState } from 'react';
import type { TrialResult } from '../bench/protocol';
import { Join } from '../board/Join';
import { AI_RULE, AI_TEST_SCORE, canHalt, inWords, type Rule } from '../rules/rule';
import { drawCell, LAST_TICK, scaleFor, type Scale } from '../trials/cell';
import { Key } from '../trials/Key';
import { bestAndWorst, KINDS, reason, score, TESTS, type TrialBook } from '../trials/book';
import buttons from '../ui/buttons.module.css';
import { prepare } from '../ui/plot';
import { ScoreTape } from './ScoreTape';
import { shareCard } from './share';
import css from './Verdict.module.css';
import { judge, judgeAloud, shown, whatHappened } from './words';

interface Props {
  book: TrialBook;
  rule: Rule;
  results: TrialResult[];
  onChange: () => void;
  onLeave: () => void;
}

interface Pair {
  without: TrialResult;
  withRule: TrialResult;
}

function BigTest({ title, pair, scale }: { title: string; pair: Pair; scale: Scale }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const draw = () => {
      const { ctx, width, height } = prepare(canvas.current!);
      drawCell(ctx, { x: 0, y: 0, width, height }, scale, pair.without, pair.withRule, LAST_TICK, 4);
    };
    const watcher = new ResizeObserver(draw);
    watcher.observe(canvas.current!);
    return () => watcher.disconnect();
  }, [pair, scale]);
  return (
    <figure className={css.test}>
      <h2>{title}</h2>
      <canvas ref={canvas} role="img" aria-label={whatHappened(pair.withRule, pair.without)} />
      <figcaption>{reason(pair.withRule, pair.without)}</figcaption>
    </figure>
  );
}

/** Halts depend on one big assumption, so show all three versions of it. */
function OtherFears({ book, rule }: { book: TrialBook; rule: Rule }) {
  const [scores, setScores] = useState<{ fades: number; grows: number } | null>(null);
  useEffect(() => {
    let wanted = true;
    void Promise.all([book.without, book.run(rule, 'fades'), book.run(rule, 'grows')])
      .then(([without, fades, grows]) => {
        if (wanted) setScores({ fades: score(fades, without), grows: score(grows, without) });
      })
      .catch(() => {}); // the main result is still on screen
    return () => {
      wanted = false;
    };
  }, [book, rule]);
  return (
    <p className={css.text}>
      This assumes fear stays the same during a halt.{' '}
      {scores
        ? `If fear faded, your rule would score ${shown(scores.fades)}. If it grew, ${shown(scores.grows)}.`
        : 'Working out the other two cases.'}
    </p>
  );
}

export function Verdict({ book, rule, results, onChange, onLeave }: Props) {
  const [others, setOthers] = useState<{ without: TrialResult[]; ai: TrialResult[] } | null>(null);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let wanted = true;
    Promise.all([book.without, book.ai]).then(
      ([without, ai]) => wanted && setOthers({ without, ai }),
      () => wanted && setProblem('The AI’s tests could not run. Reload the page, or try a newer browser.'),
    );
    return () => {
      wanted = false;
    };
  }, [book]);

  if (!others) {
    return (
      <main className={css.page} data-screen="verdict">
        <h1>{problem || 'Running the AI’s rule.'}</h1>
      </main>
    );
  }

  const { without, ai } = others;
  const mine = score(results, without);
  const theirs = score(ai, without);
  const title = judge(mine, theirs);
  const { best, worst } = bestAndWorst(results, without);
  const scale = scaleFor(without, results);
  const pair = (i: number): Pair => ({ without: without[i], withRule: results[i] });
  const shareTest = best ?? worst ?? 1;

  const share = () => {
    setProblem('');
    shareCard({ title: judgeAloud(mine, theirs), you: mine, ai: theirs, rule: inWords(rule), scale, test: { name: KINDS[TESTS[shareTest].kind], ...pair(shareTest) } }).catch(
      () => setProblem('The image could not be made in this browser.'),
    );
  };

  return (
    <main className={css.page} data-screen="verdict">
      <div className={css.inside}>
        <div className={css.result}>
          <h1>{title}</h1>
          <dl className={css.scores}>
            <div>
              <dt>Your rule</dt>
              <dd className={css.mine}>{shown(mine)}</dd>
            </div>
            <div>
              <dt>The AI’s rule</dt>
              <dd>{shown(theirs)}</dd>
            </div>
          </dl>
          <ScoreTape you={mine} ai={theirs} />
          <p className={css.text}>
            <strong>Yours:</strong> {inWords(rule)}
          </p>
          <p className={css.text}>
            <strong>The AI’s:</strong> {inWords(AI_RULE)}
          </p>
          <p className={css.text}>
            Twenty tests is a small sample, so luck can decide a close result. Over 1,000 tests the AI’s rule scored{' '}
            {AI_TEST_SCORE}.
          </p>
          {canHalt(rule) && <OtherFears book={book} rule={rule} />}
          <div className={css.actions}>
            <button className={buttons.primary} onClick={onChange}>
              Change the rule
            </button>
            <button className={buttons.secondary} onClick={share}>
              Share image
            </button>
            <button className={buttons.plain} onClick={onLeave}>
              New market
            </button>
          </div>
          <p role="status">{problem}</p>
          <Join rule={rule} score={mine} />
        </div>

        <div className={css.tests}>
          {best !== null && <BigTest title={`Best: ${KINDS[TESTS[best].kind].toLowerCase()}`} pair={pair(best)} scale={scale} />}
          {worst !== null && <BigTest title={`Worst: ${KINDS[TESTS[worst].kind].toLowerCase()}`} pair={pair(worst)} scale={scale} />}
          {best === null && worst === null && <p className={css.text}>Your rule never switched on in any of the 20 tests.</p>}
          <Key />
        </div>
      </div>
    </main>
  );
}

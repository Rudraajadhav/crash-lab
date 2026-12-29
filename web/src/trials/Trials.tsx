import { useEffect, useRef, useState } from 'react';
import type { TrialResult } from '../bench/protocol';
import { inWords, type Rule } from '../rules/rule';
import buttons from '../ui/buttons.module.css';
import { prepare } from '../ui/plot';
import { drawCell, FIRST_TICK, LAST_TICK, scaleFor } from './cell';
import { whatHappened } from '../verdict/words';
import { Key } from './Key';
import css from './Trials.module.css';
import { KINDS, outcome, type Outcome, shortReason, TESTS, type TrialBook } from './book';

const PLAY_SECONDS = 5;

interface Props {
  book: TrialBook;
  rule: Rule;
  onResults: (results: TrialResult[]) => void;
  onVerdict: () => void;
  onChange: () => void;
}

/** Twenty small crashes, playing at once, with and without the rule. */
export function Trials({ book, rule, onResults, onVerdict, onChange }: Props) {
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const clock = useRef<HTMLParagraphElement>(null);
  const progress = useRef<HTMLElement>(null);
  const [runs, setRuns] = useState<{ without: TrialResult[]; withRule: TrialResult[] } | null>(null);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let wanted = true;
    const showProgress = (share: number) => {
      if (wanted && progress.current) progress.current.textContent = `${Math.floor(share * 100)}%`;
    };
    Promise.all([book.without, book.run(rule, 'same', showProgress)]).then(
      ([without, withRule]) => {
        if (!wanted) return;
        setRuns({ without, withRule });
        onResults(withRule);
      },
      () => wanted && setFailed(true),
    );
    return () => {
      wanted = false;
    };
  }, [book, rule, onResults]);

  useEffect(() => {
    if (!runs) return;
    const { without, withRule } = runs;
    const scale = scaleFor(without, withRule);
    let tick = FIRST_TICK;
    let request = 0;
    let last = 0;
    const draw = () => {
      const weight = innerWidth < 720 ? 2 : 3;
      canvases.current.forEach((canvas, i) => {
        if (!canvas) return;
        const { ctx, width, height } = prepare(canvas);
        drawCell(ctx, { x: 0, y: 0, width, height }, scale, without[i], withRule[i], tick, weight);
      });
      if (clock.current) clock.current.textContent = String(Math.max(0, Math.round(tick - 500))).padStart(4, '0');
    };
    const step = (time: number) => {
      const dt = last ? Math.min(0.1, (time - last) / 1000) : 0;
      last = time;
      tick = Math.min(LAST_TICK, tick + (dt * (LAST_TICK - FIRST_TICK)) / PLAY_SECONDS);
      draw();
      if (tick < LAST_TICK) request = requestAnimationFrame(step);
      else setDone(true);
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      tick = LAST_TICK;
      draw();
      setDone(true);
    } else {
      request = requestAnimationFrame(step);
    }
    addEventListener('resize', draw);
    return () => {
      cancelAnimationFrame(request);
      removeEventListener('resize', draw);
    };
  }, [runs]);

  const outcomes = runs && runs.withRule.map((r, i) => outcome(r, runs.without[i]));
  const count = (wanted: Outcome) => outcomes?.filter((o) => o === wanted).length;
  const title = failed ? 'The tests could not run.' : done ? `Better in ${count('Better')}, worse in ${count('Worse')}.` : '20 crash tests';

  return (
    <main className={css.page} data-screen="tests" data-done={done || undefined}>
      <header className={css.top}>
        <div>
          <h1 aria-live="polite">{title}</h1>
          <p className={css.rule}>{failed ? 'Reload the page, or try a newer browser.' : inWords(rule)}</p>
        </div>
        <div className={css.actions}>
          {done || failed ? (
            <>
              <button className={buttons.primary} disabled={failed} onClick={onVerdict}>
                See the verdict
              </button>
              <button className={buttons.plain} onClick={onChange}>
                Change the rule
              </button>
            </>
          ) : !runs ? (
            <p className={css.running}>
              Running the tests <b ref={progress}>0%</b>
            </p>
          ) : (
            <p ref={clock} className={css.clock} aria-hidden="true">
              0000
            </p>
          )}
        </div>
      </header>

      <div className={css.grid}>
        {KINDS.map((name, kind) => (
          <section key={name} className={css.kind}>
            <h2>{name}</h2>
            {TESTS.map((test, i) => {
              if (test.kind !== kind) return null;
              const result = done && runs && outcomes ? { outcome: outcomes[i], why: shortReason(runs.withRule[i], runs.without[i]) } : null;
              return (
                <figure key={test.seed} className={css.test}>
                  <canvas ref={(element) => void (canvases.current[i] = element)} role="img" aria-label={runs ? whatHappened(runs.withRule[i], runs.without[i]) : name} />
                  <figcaption>
                    {result && (
                      <>
                        <b>{result.outcome}</b>
                        <span className={css.why}>{result.why}</span>
                      </>
                    )}
                  </figcaption>
                </figure>
              );
            })}
          </section>
        ))}
      </div>
      <Key />
    </main>
  );
}

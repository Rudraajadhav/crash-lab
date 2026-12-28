import { useEffect, useMemo, useRef, useState } from 'react';
import { Bench } from '../bench/bench';
import type { LastCrash, Rehearsal } from '../bench/protocol';
import { canBan, canHalt, CONTROLS, doesNothing, NO_RULE, type Rule } from '../rules/rule';
import buttons from '../ui/buttons.module.css';
import css from './Desk.module.css';
import { outcomeOf } from './outcome';
import { Picture } from './picture';
import { Ruler } from './Ruler';

interface Props {
  crash: LastCrash;
  rule: Rule;
  onRule: (rule: Rule) => void;
  onRun: () => void;
  onLeave: () => void;
}

/** Plays the last crash again each time the rule changes. Never falls behind:
 *  while one is running, only the newest rule waits its turn. */
function useRehearsal(crash: LastCrash, rule: Rule) {
  const [without, setWithout] = useState<Rehearsal | null>(null);
  const [current, setCurrent] = useState<{ rule: Rule; run: Rehearsal } | null>(null);
  const [failed, setFailed] = useState(false);
  const wanted = useRef<Rule>(rule);
  const busy = useRef(false);
  const bench = useRef<Bench | null>(null);

  const work = async () => {
    if (busy.current || !bench.current) return;
    busy.current = true;
    try {
      for (let next: Rule | null = wanted.current; next; next = wanted.current === next ? null : wanted.current) {
        const run = await bench.current.rehearse(crash, next);
        setCurrent({ rule: next, run });
      }
    } catch {
      setFailed(true);
    }
    busy.current = false;
  };

  useEffect(() => {
    const mine = new Bench();
    bench.current = mine;
    mine.rehearse(crash, NO_RULE).then(setWithout, () => setFailed(true));
    void work();
    return () => {
      mine.close();
      bench.current = null;
      busy.current = false;
    };
    // The desk is opened afresh for each crash, so this runs once.
  }, []);

  useEffect(() => {
    wanted.current = rule;
    void work();
  }, [rule]);

  return { without, current, failed };
}

export function Desk({ crash, rule, onRule, onRun, onLeave }: Props) {
  const crowd = useRef<HTMLDivElement>(null);
  const under = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  const picture = useRef<Picture | null>(null);
  const { without, current, failed } = useRehearsal(crash, rule);
  const idle = doesNothing(rule);

  useEffect(() => {
    const mine = new Picture(crowd.current!, under.current!, over.current!, {
      stillness: matchMedia('(prefers-reduced-motion: reduce)').matches,
      plainCanvas: new URLSearchParams(location.search).has('canvas'),
    });
    picture.current = mine;
    const watcher = new ResizeObserver(() => mine.resize());
    watcher.observe(crowd.current!);
    return () => {
      watcher.disconnect();
      mine.close();
    };
  }, []);

  useEffect(() => {
    if (without) picture.current?.show(without, current && !doesNothing(current.rule) ? current.run : null);
  }, [without, current]);

  const words = useMemo(
    () => (without && current ? outcomeOf(without, current.run, current.rule) : { title: 'Set your own rule.', detail: '' }),
    [without, current],
  );
  const ruler = { rule, onRule };

  return (
    <main className={css.desk} data-screen="desk" data-ready={current?.rule === rule || undefined}>
      <div className={css.picture} role="img" aria-label={`Your last crash. ${words.title} ${words.detail}`}>
        <canvas ref={under} className={css.layer} />
        <div ref={crowd} className={css.layer} />
        <canvas ref={over} className={css.layer} />
      </div>

      <div className={css.panel}>
          <div className={css.words} aria-live="polite">
            <h1>{failed ? 'The crash could not be replayed.' : words.title}</h1>
            <p className={css.detail}>{failed ? 'Reload the page, or try a newer browser.' : words.detail}</p>
          </div>
        <div className={css.controls}>
          <fieldset className={css.group}>
            <legend>Halt trading</legend>
            <Ruler label="After a fall of" control={CONTROLS.haltFall} {...ruler} />
            <Ruler label="Halt lasts" control={CONTROLS.haltLength} idle={!canHalt(rule)} {...ruler} />
            <Ruler label="Most halts" control={CONTROLS.maxHalts} idle={!canHalt(rule)} {...ruler} />
          </fieldset>
          <fieldset className={css.group}>
            <legend>Ban short selling</legend>
            <Ruler label="After a fall of" control={CONTROLS.banFall} {...ruler} />
            <Ruler label="Ban lasts" control={CONTROLS.banLength} idle={!canBan(rule) || rule.banAlways} {...ruler} />
            <p className={css.note}>Short sellers sell borrowed shares. They gain when the price falls.</p>
          </fieldset>
          <fieldset className={css.group}>
            <legend>Watch the price</legend>
            <Ruler
              label="Falls measured over"
              control={CONTROLS.window}
              idle={!canHalt(rule) && rule.banFallBps === 0}
              {...ruler}
            />
            <p className={css.note}>
              A slow slide needs a long memory to spot. A tick is one step of the market’s clock. Each crash test lasts
              2,000.
            </p>
          </fieldset>
        </div>
        <div className={css.actions}>
          <button className={buttons.primary} disabled={idle} onClick={onRun}>
            Run 20 crash tests
          </button>
          <button className={buttons.plain} onClick={onLeave}>
            New market
          </button>
        </div>
      </div>
    </main>
  );
}

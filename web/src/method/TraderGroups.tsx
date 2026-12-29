import { useEffect, useRef, useState } from 'react';
import { Ruler } from '../desk/Ruler';
import type { Engine } from '../engine/crashlab.js';
import buttons from '../ui/buttons.module.css';
import { CRASHES, CROWD, headcounts, measureFalls, middle, NORMAL_TREND, SHOWN, TREND } from './crowd';
import css from './TraderGroups.module.css';
import { CrowdShow, type Places } from './show';

interface Result {
  trend: number;
  fall: number;
  /** The middle fall of all 20 crashes with this crowd. */
  usual: number;
}

const BUYER = 'M6 .8a2.3 2.3 0 1 0 .01 0zM4.6 5.6h2.8l1.9 5.6H2.7z';
const SELLER = 'M3.9.9h4.2v4H3.9zM2.5 5.6h7l-2.3 5.6H4.8z';

const inWords = ({ trend, fall, usual }: Result) =>
  `With ${trend}% trend followers, the price fell ${fall.toFixed(0)}%. In ${CRASHES} crashes like it, the middle fall was ${usual.toFixed(0)}%.`;

/** Every trader in the experiments' market, sorted by type, and running. */
export function TraderGroups() {
  const box = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const show = useRef<CrowdShow | null>(null);
  const attempt = useRef(0);
  const [stillness] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [playing, setPlaying] = useState(!stillness);
  const [trend, setTrend] = useState(NORMAL_TREND);
  const [crashing, setCrashing] = useState(false);
  const [results, setResults] = useState<Result[]>([]);

  useEffect(() => {
    let closed = false;
    import('../engine/crashlab.js')
      .then((module) => module.default())
      .then((loaded) => {
        if (closed) return;
        const find = <T extends HTMLElement>(name: string) => [...box.current!.querySelectorAll<T>(`[data-${name}]`)];
        const [bought, sold, panicking] = [find('bought'), find('sold'), find('panicking')];
        const places: Places = {
          price: find<HTMLCanvasElement>('price')[0],
          priceNow: find('price-now')[0],
          groups: find<HTMLCanvasElement>('group').map((canvas, i) => ({
            canvas,
            bought: bought[i],
            sold: sold[i],
            panicking: panicking[i],
          })),
        };
        engine.current = loaded;
        show.current = new CrowdShow(loaded, places, NORMAL_TREND);
        show.current.playing = !stillness;
        setState('ready');
      })
      .catch(() => !closed && setState('failed'));
    return () => {
      closed = true;
      attempt.current++;
      show.current?.close();
      show.current = null;
    };
  }, [stillness]);

  const play = (on: boolean) => {
    setPlaying(on);
    if (show.current) show.current.playing = on;
  };

  const crash = async () => {
    const running = show.current;
    if (!running || !engine.current) return;
    const mine = ++attempt.current;
    setCrashing(true);
    const measured = measureFalls(engine.current, trend);
    const played = stillness
      ? measured.then((falls) => running.jumpIntoCrash(trend, falls[SHOWN - 1].lowAfter))
      : new Promise<void>((over) => running.crash(trend, over));
    if (!stillness) play(true);
    const [falls] = await Promise.all([measured, played]);
    if (mine !== attempt.current) return; // the visitor has moved on
    const result = { trend, fall: falls[SHOWN - 1].percent, usual: middle(falls.map((f) => f.percent)) };
    setResults((before) => [result, ...before.filter((r) => r.trend !== trend)].slice(0, 2));
    setCrashing(false);
    play(false); // stop where the measurement stops, so the picture and the words agree
  };

  const changeTrend = (next: number) => {
    attempt.current++;
    setTrend(next);
    setCrashing(false);
    show.current?.open(next);
  };

  const counts = headcounts(trend);
  return (
    <section ref={box} className={css.section} data-crowd={state}>
      <div className={css.lead}>
        <h2>The traders</h2>
        <p>
          The experiments and all scores use these 1,000 traders. Here they are sorted by how they trade. Crash the market and
          watch who sells.
        </p>
        <div className={css.buttons}>
          <button className={buttons.primary} disabled={state !== 'ready' || crashing} onClick={crash}>
            Crash it
          </button>
          <button className={buttons.secondary} disabled={state !== 'ready'} onClick={() => play(!playing)}>
            {playing ? 'Pause' : 'Play'}
          </button>
        </div>
        <Ruler label="Trend followers" control={TREND} rule={trend} onRule={changeTrend} idle={state !== 'ready'} />
        <div className={css.price}>
          <canvas data-price aria-hidden="true" />
          <p>
            Price <b data-price-now />
          </p>
        </div>
        <div className={css.results} aria-live="polite">
          {state === 'failed' && <p>The live market could not start. Reload the page, or try a newer browser.</p>}
          {state !== 'failed' && results.length === 0 && (
            <p>One giant seller starts the crash. Then change how many people follow trends, and crash it again.</p>
          )}
          {results.map((result) => (
            <p key={result.trend}>{inWords(result)}</p>
          ))}
        </div>
      </div>

      <ul className={css.groups}>
        {CROWD.map(({ name, does }, i) => (
          <li key={name}>
            <div className={css.heading}>
              <strong>
                {name}, {counts[i]}
              </strong>
              <span className={css.counts}>
                <span>
                  Bought <b data-bought>0</b>
                </span>
                <span>
                  Sold <b data-sold>0</b>
                </span>
                <span>
                  Panicking <b data-panicking>0</b>
                </span>
              </span>
            </div>
            <span>{does}</span>
            <div className={css.figures}>
              <canvas data-group aria-hidden="true" />
            </div>
          </li>
        ))}
      </ul>

      <div className={css.tail}>
        <ul className={css.key}>
          <li>
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d={BUYER} fill="var(--buyers)" />
            </svg>
            Bought in the last 10 ticks
          </li>
          <li>
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d={SELLER} fill="var(--sellers)" />
            </svg>
            Sold in the last 10 ticks
          </li>
          <li>
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M5 5h2v2H5z" />
            </svg>
            Neither
          </li>
          <li>
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M0 0h12v12H0z" />
              <path d="M5 5h2v2H5z" fill="var(--concrete)" />
            </svg>
            Panicking
          </li>
        </ul>
        <p>
          Extra trend followers replace noise traders, and nobody else changes. This is for exploring. Your score and our
          findings always use 25%.
        </p>
      </div>
    </section>
  );
}

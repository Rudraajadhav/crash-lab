import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { LastCrash } from '../bench/protocol';
import buttons from '../ui/buttons.module.css';
import { PageLinks } from '../ui/Page';
import { Director, type ShowState } from './director';
import css from './Floor.module.css';

// The address can override these, for tests: ?seed=7&traders=1500&canvas
function readAddress() {
  const query = new URLSearchParams(location.search);
  const number = (name: string, low: number, high: number) => {
    const value = Number(query.get(name));
    return Number.isInteger(value) && value >= low && value <= high ? value : null;
  };
  const phone = matchMedia('(max-width: 719px), (pointer: coarse)').matches;
  return {
    seed: number('seed', 1, 1_000_000) ?? 1 + Math.floor(Math.random() * 1_000_000),
    traders: number('traders', 100, 10_000) ?? (phone ? 1_500 : 10_000),
    plainCanvas: query.has('canvas'),
  };
}

const opening: ShowState = { act: 'loading', paused: false, slow: false, rewinding: false, frame: 0, moved: null, verdict: '', summary: '' };

/** `onTry` is called with the crash just seen, when the visitor wants to stop it. */
export function Floor({ onTry }: { onTry: (crash: LastCrash) => void }) {
  const crowd = useRef<HTMLDivElement>(null);
  const under = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const director = useRef<Director | null>(null);
  const [state, setState] = useState(opening);
  const [traders, setTraders] = useState(0);
  const [sound, setSound] = useState(false);
  const [pointedAt, setPointedAt] = useState(''); // for screen readers

  useEffect(() => {
    const address = readAddress();
    setTraders(address.traders);
    const show = new Director(crowd.current!, under.current!, over.current!, {
      ...address,
      stillness: matchMedia('(prefers-reduced-motion: reduce)').matches,
      onChange: setState,
      onSqueeze: (amount) => words.current?.style.setProperty('--squeeze', amount.toFixed(3)),
    });
    director.current = show;
    const watcher = new ResizeObserver(() => show.resize());
    watcher.observe(crowd.current!);
    return () => {
      watcher.disconnect();
      show.close();
    };
  }, []);

  const point = (event: PointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    director.current?.point({ x: event.clientX - box.left, y: event.clientY - box.top });
  };
  const stopPointing = () => director.current?.point(null);
  const pointWithKeys = (event: KeyboardEvent) => {
    const rows = { ArrowUp: 1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[event.key];
    if (!rows) return;
    event.preventDefault();
    setPointedAt(director.current?.pointByRows(rows) ?? '');
  };

  const { act, paused, slow, rewinding, frame, moved, verdict, summary } = state;
  const finished = act === 'after';

  return (
    <main className={css.floor} data-act={act}>
      <div
        className={css.picture}
        onPointerMove={point}
        onPointerDown={point}
        onPointerLeave={stopPointing}
        onPointerCancel={stopPointing}
        role="img"
        aria-label={`A live market of ${traders.toLocaleString('en-GB')} simulated traders. Height is price. Sellers wait above the current price and buyers wait below it.`}
      >
        <canvas ref={under} className={css.layer} />
        <div ref={crowd} className={css.layer} />
        <canvas ref={over} className={css.layer} />
      </div>

      <div ref={words} className={css.words}>
        <div>
          {finished && (
            <p className={css.still}>
              <span className={css.measured}>{String(frame).padStart(4, '0')}</span> The lowest point
            </p>
          )}
          {finished ? (
            <h1 className={css.verdict}>{verdict}</h1>
          ) : moved !== null ? (
            <h1 className={css.falling}>
              {moved > 0 ? 'Up' : 'Down'} {Math.abs(moved)}%
            </h1>
          ) : (
            <h1 className={css.headline}>
              This market is alive. <span>Break it.</span>
            </h1>
          )}
        </div>
        <div className={css.told} aria-live="polite">
          {finished && (
            <>
              <p>{summary}</p>
              <p className={css.question}>Could you have stopped it?</p>
            </>
          )}
        </div>

        <div className={css.controls}>
          {act === 'failed' ? (
            <p className={css.failed}>The market could not start. Reload the page, or try a newer browser.</p>
          ) : finished ? (
            <>
              <button className={buttons.primary} onClick={() => onTry(director.current!.lastCrash())}>
                Set your own rule
              </button>
              <button className={buttons.secondary} onClick={() => director.current?.watchAgain()}>
                Watch it again
              </button>
              <button className={buttons.secondary} onClick={() => director.current?.newMarket()}>
                New market
              </button>
            </>
          ) : (
            <>
              {act !== 'crash' && (
                <button className={buttons.primary} disabled={act === 'loading'} onClick={() => director.current?.crash()}>
                  Crash it
                </button>
              )}
              <button className={buttons.secondary} disabled={act === 'loading'} onClick={() => director.current?.togglePause()}>
                {paused ? 'Play' : 'Pause'}
              </button>
              {act === 'crash' && (
                <p className={css.counter}>
                  <span className={css.measured}>{String(frame).padStart(4, '0')}</span>
                  {rewinding ? 'Rewinding' : slow ? 'Half speed' : 'Full speed'}
                </p>
              )}
            </>
          )}
        </div>
      </div>

      {/* Last, so the first Tab still lands on "Crash it". */}
      <div className={css.name}>
        <p>
          <strong>Crash Lab</strong>
          {traders.toLocaleString('en-GB')} simulated traders. {matchMedia('(pointer: coarse)').matches ? 'Touch' : 'Point at'} them to count who is waiting. It does not predict real markets and is not investment
          advice.
        </p>
        <nav className={css.links} aria-label="Pages">
          <PageLinks />
          <button
            className={css.sound}
            aria-pressed={sound}
            onClick={() => {
              director.current?.setSound(!sound);
              setSound(!sound);
            }}
          >
            Sound: {sound ? 'on' : 'off'}
          </button>
        </nav>
        {/* Pointing at the crowd, without a mouse. The line it draws shows the focus. */}
        <div
          className={css.keys}
          role="spinbutton"
          tabIndex={0}
          aria-label="Count the crowd. Use the up and down arrow keys."
          aria-valuetext={pointedAt}
          onFocus={() => setPointedAt(director.current?.pointByRows(0) ?? '')}
          onKeyDown={pointWithKeys}
          onBlur={stopPointing}
        />
      </div>
    </main>
  );
}

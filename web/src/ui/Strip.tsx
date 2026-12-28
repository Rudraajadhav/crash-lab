import css from './Strip.module.css';

export interface Scale {
  low: number;
  high: number;
  step: number;
}

const at = ({ low, high }: Scale, value: number) => `${((Math.min(high, Math.max(low, value)) - low) / (high - low)) * 100}%`;

/** A score on a measuring tape, with its 95% interval if there is one.
 *  Only a picture: every row also prints its numbers. */
export function Strip({ scale, value, interval }: { scale: Scale; value: number; interval?: [number, number] }) {
  return (
    <span className={css.strip} aria-hidden="true">
      <i className={css.zero} style={{ left: at(scale, 0) }} />
      {interval && <i className={css.interval} style={{ left: at(scale, interval[0]), right: `calc(100% - ${at(scale, interval[1])})` }} />}
      <i className={value < scale.low ? css.beyond : css.mark} style={{ left: at(scale, value) }} />
    </span>
  );
}

/** The numbers along the top of the tape. */
export function Ruler({ scale }: { scale: Scale }) {
  const marks: number[] = [];
  for (let n = Math.ceil(scale.low / scale.step) * scale.step; n <= scale.high; n += scale.step) marks.push(n);
  return (
    <span className={css.ruler} aria-hidden="true">
      {marks.map((n) => (
        <i key={n} style={{ left: at(scale, n) }}>
          <span>{String(n).replace('-', '−')}</span>
        </i>
      ))}
    </span>
  );
}

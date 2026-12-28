import { shown } from './words';
import css from './Verdict.module.css';

/** Both scores on one strip of measuring tape. Further right is better. */
export function ScoreTape({ you, ai }: { you: number; ai: number }) {
  const low = Math.floor(Math.min(-20, you - 8) / 10) * 10;
  const high = Math.ceil(Math.max(40, you + 8, ai + 8) / 10) * 10;
  const at = (score: number) => `${((score - low) / (high - low)) * 100}%`;
  const step = high - low > 400 ? 100 : high - low > 150 ? 50 : high - low > 80 ? 20 : 10;
  const marks: number[] = [];
  for (let n = Math.ceil(low / step) * step; n <= high; n += step) marks.push(n);
  return (
    <div className={css.tape} role="img" aria-label={`Your score ${shown(you)}. The AI’s score ${shown(ai)}. No rule scores 0.`}>
      <div className={css.you} style={{ left: at(you) }}>
        <span className={you > (low + high) / 2 ? css.toLeft : undefined}>You</span>
      </div>
      <div className={css.strip}>
        {marks.map((n) => (
          <i key={n} style={{ left: at(n) }} data-zero={n === 0 || undefined}>
            {n > low && n < high && <span>{String(n).replace('-', '−')}</span>}
          </i>
        ))}
      </div>
      {Math.abs(ai) > (high - low) * 0.2 && (
        <div className={css.none} style={{ left: at(0) }}>
          <span className={css.toLeft}>No rule</span>
        </div>
      )}
      <div className={css.ai} style={{ left: at(ai) }}>
        <span className={ai > (low + high) / 2 ? css.toLeft : undefined}>AI</span>
      </div>
    </div>
  );
}

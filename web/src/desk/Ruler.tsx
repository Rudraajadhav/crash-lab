import type { Control, Rule } from '../rules/rule';
import css from './Ruler.module.css';

interface Props<T> {
  label: string;
  control: Control<T>;
  rule: T;
  onRule: (rule: T) => void;
  /** This part of the rule is switched off, so the control does nothing yet. */
  idle?: boolean;
}

/** A normal range input underneath, so keyboards and screen readers just work. */
export function Ruler<T = Rule>({ label, control, rule, onRule, idle = false }: Props<T>) {
  const { steps, major } = control;
  const marks = Array.from({ length: steps + 1 }, (_, i) => i);
  return (
    <label className={`${css.ruler} ${idle ? css.idle : ''}`}>
      <span className={css.heading}>
        {label}
        <span className={css.value} aria-hidden="true">
          {control.show(rule)}
        </span>
      </span>
      <span className={css.tape} style={{ display: 'block' }}>
        <svg className={css.marks} viewBox={`0 0 ${steps} 10`} preserveAspectRatio="none" aria-hidden="true">
          {marks.map((i) => (
            <line
              key={i}
              x1={i}
              x2={i}
              y1={0}
              y2={i % major === 0 ? 5 : 2.6}
              stroke="#16181a"
              strokeWidth={i % major === 0 ? 2 : 1}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        <input
          className={css.input}
          type="range"
          min={0}
          max={steps}
          value={control.read(rule)}
          disabled={idle}
          aria-label={label}
          aria-valuetext={control.show(rule)}
          onChange={(event) => onRule(control.write(rule, Number(event.target.value)))}
        />
      </span>
      <span className={css.ends} aria-hidden="true">
        <span>{control.low}</span>
        <span>{control.high}</span>
      </span>
    </label>
  );
}

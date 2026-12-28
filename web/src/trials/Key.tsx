import css from './Trials.module.css';

/** What each line and each yellow mark means. */
export function Key() {
  return (
    <p className={css.key}>
      <span>
        <svg width="26" height="8" aria-hidden="true">
          <path d="M0 4h26" stroke="#16181a" strokeWidth="4" />
        </svg>
        With your rule
      </span>
      <span>
        <svg width="26" height="8" aria-hidden="true">
          <path d="M0 4h26" stroke="#16181a" strokeWidth="1.2" />
        </svg>
        Without it
      </span>
      <span>
        <svg width="26" height="8" aria-hidden="true">
          <path d="M0 4h26" stroke="#16181a" strokeWidth="1" strokeDasharray="3 5" />
        </svg>
        What it is worth
      </span>
      <span>
        <svg width="16" height="16" aria-hidden="true">
          <path d="M0 0h16v16H0z" fill="#ffc800" />
        </svg>
        Halt
      </span>
      <span>
        <svg width="26" height="10" aria-hidden="true">
          <path d="M0 0h26v10H0z" fill="#ffc800" />
          <path d="M-2 11 8 -1M9 11 19 -1M20 11 30 -1" stroke="#16181a" strokeWidth="3.4" />
        </svg>
        Short selling banned
      </span>
    </p>
  );
}

import { useState, type FormEvent } from 'react';
import type { Rule } from '../rules/rule';
import buttons from '../ui/buttons.module.css';
import css from './Board.module.css';
import { isOpen, join } from './leaderboard';

/** Under the verdict: put this rule on the leaderboard. */
export function Join({ rule, score }: { rule: Rule; score: number }) {
  const [name, setName] = useState('');
  const [sending, setSending] = useState(false);
  const [answer, setAnswer] = useState<{ joined: boolean; message: string } | null>(null);

  if (!isOpen) return <p className={css.join}>The leaderboard is not open yet.</p>;

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setAnswer(null);
    setAnswer(await join(name, rule, score));
    setSending(false);
  };

  return (
    <form className={css.join} onSubmit={send}>
      {!answer?.joined && (
        <>
          <label htmlFor="nickname">Nickname</label>
          <div className={css.fields}>
            <input
              id="nickname"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              minLength={2}
              maxLength={20}
              autoComplete="nickname"
              aria-describedby="nickname-note"
            />
            <button className={buttons.secondary} disabled={sending}>
              Join the leaderboard
            </button>
          </div>
          <p id="nickname-note">
            Your nickname, rule and scores will be public. We test every rule again on private crashes, and only that score
            is ranked.
          </p>
        </>
      )}
      <p role="status">
        {sending ? 'Sending.' : answer?.message} {answer?.joined && <a href="#leaderboard">See the leaderboard</a>}
      </p>
    </form>
  );
}

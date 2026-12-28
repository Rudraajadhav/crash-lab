import { useState } from 'react';
import { Page, Section } from '../ui/Page';
import { Ruler, Strip, type Scale } from '../ui/Strip';
import { CASES, highest, lowest, main, results, shown, type Case } from './cases';
import css from './Findings.module.css';

const SCALE: Scale = { low: -80, high: 80, step: 20 }; // fits every case, so the marks can be compared

const size = (n: number) => shown(Math.abs(n));

function Chart() {
  const [id, setId] = useState(CASES[0].id);
  const chosen = CASES.find((c) => c.id === id)!;
  const groups = [...new Set(CASES.map((c) => c.group))];
  return (
    <section aria-labelledby="scores">
      <h2 id="scores">Change an assumption and see what survives</h2>
      <div className={css.choose}>
        <label htmlFor="assumption">Assumption</label>
        <select id="assumption" value={id} onChange={(event) => setId(event.target.value)}>
          {groups.map((group) => (
            <optgroup key={group} label={group}>
              {CASES.filter((c) => c.group === group).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <p aria-live="polite">{chosen.note}</p>
      </div>
      <Scores chosen={chosen} />
      <p className={css.key}>
        The upright line is the score, and further right is better. No rule scores 0. The box is the 95% interval: how far
        luck in the crashes could move the score.
      </p>
      <p>
        We tried {CASES.length} versions in all. <strong>Halts alone scored below 0 in every one</strong>, from{' '}
        {shown(lowest('Halt only'))} to {shown(highest('Halt only'))}. <strong>Rules that only ban short selling scored above 0 in every one.</strong>{' '}
        What did change was the size of the effect, and which ban came first.
      </p>
    </section>
  );
}

function Scores({ chosen }: { chosen: Case }) {
  return (
    <div className={css.chart}>
      <div className={css.head} aria-hidden="true">
        <Ruler scale={SCALE} />
      </div>
      {/* Always in the same order, so your eye can follow one rule. */}
      <ul>
        {chosen.rows.map((row) => (
          <li key={row.name} className={css.row}>
            <span className={css.rule}>
              <strong>{row.name}</strong>
              {row.words}
            </span>
            <span className={css.number}>
              <span>{shown(row.score)}</span>
              {row.interval && (
                <small>
                  {shown(row.interval[0])} to {shown(row.interval[1])}
                </small>
              )}
            </span>
            <Strip scale={SCALE} value={row.score} interval={row.interval} />
          </li>
        ))}
      </ul>
    </div>
  );
}

const CRASHES = {
  GIANT_SELLER: 'Giant seller',
  RUMOUR: 'Rumour',
  LIQUIDITY_VANISHES: 'Market makers leave',
  BAD_NEWS: 'Real bad news',
} as const;

function Falls() {
  const fall = (rule: 'no rule' | 'halt only' | 'ban only', crash: keyof typeof CRASHES) =>
    `${main.rules[rule].by_crash[crash].overshoot_pct.toFixed(1)}%`;
  return (
    <table className={css.falls}>
      <caption>How far the price fell below its fair value, on average</caption>
      <thead>
        <tr>
          <th scope="col">Crash</th>
          <th scope="col">No rule</th>
          <th scope="col">Halt</th>
          <th scope="col">Ban</th>
        </tr>
      </thead>
      <tbody>
        {(Object.keys(CRASHES) as (keyof typeof CRASHES)[]).map((crash) => (
          <tr key={crash}>
            <th scope="row">{CRASHES[crash]}</th>
            <td>{fall('no rule', crash)}</td>
            <td>{fall('halt only', crash)}</td>
            <td>{fall('ban only', crash)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Findings() {
  const { 'random search': random, 'ban only': ban } = main.ai_versus;
  const shut = main.rules['market shut all day'].score;
  return (
    <Page name="findings">
      <h1 className={css.title}>In our market, banning short selling helped, halts did harm, and the AI lost to random guessing.</h1>
      <p>
        These results hold inside our simulation, under our assumptions. They do not predict real markets, and they do not
        show what a regulator should do.
      </p>

      <Chart />

      <Section title="Halts delayed the crash. They did not stop it.">
        <p>With halts, the price still fell almost as far. It just got there later.</p>
        <Falls />
        <p>
          The halt rule lost points because nobody could trade and prices took longer to correct. That was worst after real
          bad news, when the price needed to fall and the halt held it up.
        </p>
        <p>
          How badly halts lose depends a lot on our score, which counts halted time as very hard to trade. We tested one halt
          design on the final crashes, not every possible one.
        </p>
      </Section>

      <Section title="The ban may look better here than it should">
        <p>
          In real markets, short sellers help correct prices that are too high. Our crashes all start from a fair price, so
          short sellers have little useful to do. We would need to add price bubbles to check.{' '}
          <a href="https://www.econstor.eu/handle/10419/330325">Another simulation study</a> found that bans made crashes less
          severe but pushed prices too high.
        </p>
      </Section>

      <Section title="The AI did not beat guessing">
        <p>
          The AI optimiser and random search had the same number of tries on the same crashes. On the final test the AI’s rule
          scored {size(random.ai_ahead_by)} points lower (95% interval: {size(random.interval[1])} to{' '}
          {size(random.interval[0])} lower). It also lost to a simple ban we wrote by hand, by {size(ban.ai_ahead_by)} points (
          {size(ban.interval[1])} to {size(ban.interval[0])}).
        </p>
        <p>
          Our best explanation is that many different bans score almost the same, so good ones are easy to find by guessing. We
          have not tested that. We ran each search only {results.search.runs === 3 ? 'three' : results.search.runs} times, so
          this does not show that guessing is better in general.
        </p>
      </Section>

      <Section title="Is the market realistic? Only partly.">
        <p>
          We compared it with daily S&amp;P 500 returns. Both have far more extreme moves than a bell curve predicts, but ours
          come mostly from crashes we cause on purpose. Our calm days show almost none of the clustering that real markets
          have, and in our crashes prices keep moving the same way for too long.
        </p>
        <p>
          As a check on the score itself, we also shut the market all day. Nothing can crash if nobody can trade, but it scored{' '}
          {shown(shut)}.
        </p>
        <p>
          <a href="#method">How we tested all this</a>
        </p>
      </Section>
    </Page>
  );
}

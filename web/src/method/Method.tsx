import { Page, Section } from '../ui/Page';
import { CROWD } from './crowd';
import css from './Method.module.css';

const CODE = import.meta.env.VITE_CODE_URL as string | undefined;

/** One figure for every ten traders. In ink, because anyone can buy or sell. */
function Crowd() {
  return (
    <ul className={css.crowd}>
      {CROWD.map(({ name, share, does }) => (
        <li key={name}>
          <span className={css.figures} aria-hidden="true">
            {Array.from({ length: share }, (_, i) => (
              <svg key={i} viewBox="0 0 12 12">
                <circle cx="6" cy="3.1" r="2.3" />
                <path d="M4.6 5.6h2.8l1.9 5.6H2.7z" />
              </svg>
            ))}
          </span>
          <span>
            <strong>
              {name}, {share * 10}
            </strong>
            {does}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Method() {
  return (
    <Page name="method">
      <h1>How the crash lab works</h1>
      <p>
        Every trader here is simulated, and every order goes through an order book. We start each crash with a shock, and the
        traders do the rest. It is a model for learning. It does not predict real markets and is not investment advice.
      </p>

      <Section title="The traders">
        <p>The experiments and all scores use 1,000 traders, with one figure below for every ten.</p>
        <Crowd />
        <p>
          Anyone except market makers and short sellers can panic. Fear rises when the price falls and spreads between
          traders. A panicking trader takes back their orders and may sell at any price. That lowers the price, which
          frightens more people.
        </p>
        <p>
          <strong>The opening page is different.</strong> It shows up to 10,000 traders on a computer and 1,500 on a phone,
          and its crash is bigger. It is there to look at. No score or finding comes from it.
        </p>
      </Section>

      <Section title="The crashes">
        <p>
          There are four: one giant seller, a false rumour, market makers leaving, and real bad news that lowers what the
          share is worth. We mix them equally with calm days, so a rule that disturbs a normal market is charged for it.
        </p>
      </Section>

      <Section title="The score">
        <p>Each session has a cost, made of four parts:</p>
        <ul className={css.list}>
          <li>
            <strong>The fall (0.5).</strong> The furthest the price dropped below fair value.
          </li>
          <li>
            <strong>Recovery (0.25).</strong> How long the price took to come right.
          </li>
          <li>
            <strong>Trading difficulty (0.25).</strong> The gap between the best buyer and the best seller. Halted time counts
            as very difficult.
          </li>
          <li>
            <strong>Interference (1).</strong> The share of time halted, plus the share of orders blocked.
          </li>
        </ul>
        <p>
          The score is how much of the usual cost a rule removes, out of 100. No rule scores 0, and a rule that makes things
          worse goes below 0. We chose these weights and fixed them before running the AI.
        </p>
      </Section>

      <Section title="The AI regulator">
        <p>
          It is an optimiser called CMA-ES. It tries a group of rules, keeps the better ones, and tries new rules close to
          them. There are only six controls, so nothing bigger was needed. We gave random search the same number of tries.
        </p>
        <p>
          We used separate crashes for searching, for choosing between searches, and for the final test. The final test ran
          once, on 1,000 sessions, and every rule faced the same ones.
        </p>
      </Section>

      <Section title="Your score">
        <p>
          Your browser runs the same engine on 20 public crash tests. That is a small sample, and anything in a browser can be
          faked. So the leaderboard tests each rule again on 1,000 private sessions, and ranks only that score.
        </p>
        <p>
          The leaderboard keeps your nickname, your rule, its scores and the time you sent it. To stop spam we also keep a
          scrambled code made from your internet address, and delete it after about a day. We do not save the address itself,
          but the companies that host this site may log it for a while.
        </p>
      </Section>

      <Section title="What could be wrong">
        <ul className={css.list}>
          <li>
            <strong>What fear does in a halt.</strong> We do not know, so we tested three versions: it fades,
            stays the same, or grows.
          </li>
          <li>
            <strong>The traders are guesses.</strong> We set their habits by hand and did not measure them from real people.
          </li>
          <li>
            <strong>Short sellers have little useful to do.</strong> Our crashes start from a fair price, so the model may
            flatter bans.
          </li>
          <li>
            <strong>The market is only partly realistic.</strong> It misses some patterns that real prices have.
          </li>
          <li>
            <strong>The rules are simplified.</strong> Real circuit breakers and short-selling limits work differently.
          </li>
        </ul>
      </Section>

      <Section title="The code">
        <p>
          The engine is written in C++ and uses whole numbers for prices, so the same starting number gives the same crash
          every time. One copy runs in Python for the experiments and another in your browser as WebAssembly.
        </p>
        {CODE && (
          <p>
            <a href={CODE}>Read the code, every assumption and the full results</a>
          </p>
        )}
      </Section>

      <Section title="Credits">
        <p>Others asked these questions first. The first two studies test halts and short-selling bans in simulated markets, and
          the third uses AI to design taxes in a simulated economy.</p>
        <ul className={css.list}>
          <li>
            Takanobu Mizuta and Isao Yagi,{' '}
            <a href="https://arxiv.org/abs/2309.10220">
              Comparing effects of price limit and circuit breaker in stock exchanges by an agent-based model
            </a>
            , 2023.
          </li>
          <li>
            Armin Aminian,{' '}
            <a href="https://www.econstor.eu/handle/10419/330325">Hush the Rush: Short-Selling Bans in Times of Stress</a>,
            2025.
          </li>
          <li>
            Stephan Zheng and others,{' '}
            <a href="https://arxiv.org/abs/2004.13332">
              The AI Economist: Improving Equality and Productivity with AI-Driven Tax Policies
            </a>
            , 2020.
          </li>
        </ul>
        <p>
          S&amp;P 500 data from <a href="https://fred.stlouisfed.org/series/SP500">FRED</a>. Search by the{' '}
          <a href="https://github.com/CMA-ES/pycma">pycma</a> library. Crowd drawn with <a href="https://pixijs.com">PixiJS</a>.
          Type: <a href="/licences/archivo.txt">Archivo</a> and <a href="/licences/martian-mono.txt">Martian Mono</a>.
        </p>
      </Section>
    </Page>
  );
}

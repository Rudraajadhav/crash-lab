# Crash Lab: product requirements

Owner: Rudra Jadhav. Build window: evenings, 28 Dec 2026 to 3 Jan 2027.

> I built an artificial stock market, crashed it thousands of times, and trained an AI to protect it. Can you beat it?

---

## 1. What we are building

A website with an artificial stock market running live inside it. Thousands of simulated traders send orders to a real matching engine. Visitors can:

1. **Crash it** and watch panic spread.
2. **Regulate it** by designing safety rules, such as a trading halt or a short-selling ban.
3. **Beat the AI**, whose rule was found by an optimiser, on a public leaderboard.

**The research question:** which market safety rules reduce panic crashes, and what do they cost normal trading?

**Why it exists:** a real crash cannot be replayed with a different rule. A simulated one can.

### Goals

| Goal | How we know |
|---|---|
| Understood fast | A friend can say what it does within 10 seconds of opening it |
| Playable | Landing to first crash takes one click |
| A real finding | A results table comparing at least 5 rules, with uncertainty |
| Defensible | Rudra can explain every rule, metric and assumption without notes |
| Shipped | Live URL and public GitHub repo by 3 January |

### Not in version one

100,000 traders, user accounts, multiple stocks, replaying a historical crash, deep reinforcement learning, a phone app, and any real trading or price prediction.

### Honesty rules (site, README and posts)

- It does not predict real markets and is not investment advice.
- Results hold under stated assumptions. They do not prove what a regulator should do.
- Agent-based markets and AI-designed policy both have earlier research. Never write "first ever". Credit prior work.
- Never show an invented number. Until results exist, show "not run yet".

---

## 2. Tech stack

| Part | Choice | Why |
|---|---|---|
| Market engine | **C++20** | Fast, and the language quant firms ask for |
| Engine in browser | **WebAssembly via Emscripten** | The same C++ runs on the visitor's machine, with no simulation server |
| Engine in Python | **pybind11** | The same C++ runs the experiments |
| Build | **CMake** | Builds the native, Python and WebAssembly targets |
| Experiments and AI | **Python 3.12+**: NumPy, pandas, SciPy, `cma`, matplotlib | Optimiser, statistics, figures |
| Front end | **TypeScript, React, Vite** | Fast to build, strongly typed |
| Crowd rendering | **PixiJS** (WebGL) | Thousands of moving traders at a smooth frame rate |
| Charts | **Hand-written Canvas/SVG** | Chart libraries give every site the same look |
| Styling | **CSS Modules and CSS variables** | No component kit or template look |
| Background work | **Web Worker** | The simulation never freezes the page |
| Database | **Supabase** (Postgres) | Leaderboard storage |
| Server code | **Supabase Edge Function** (TypeScript) | Validates submissions |
| Official scoring | **GitHub Actions** | Re-runs submitted rules on private crashes |
| Hosting | **Vercel** | Deploys from GitHub |
| Tests | **Catch2** (C++), **pytest**, **Vitest**, **Playwright** | One tool per layer |

Use current stable versions, and check official docs before using any API. Free tiers should be enough at launch; check their current limits.

### Install on the computer

Git, Node.js LTS, Python 3.12+, CMake, a C++20 compiler (Xcode Command Line Tools on a Mac), Emscripten SDK, Claude Code.

### Accounts

GitHub, Vercel, Supabase.

---

## 3. Architecture

```
                 C++ engine (one source of truth)
                /                                \
      WebAssembly build                    Python build (pybind11)
              |                                    |
     Web Worker in browser                Experiments + optimiser
              |                                    |
     React + PixiJS site  <--- results.json -------+
              |
     Edge Function --> Supabase <--> GitHub Action
      (validate)       (store)       (official score, private crashes)
```

```
crash-lab/
  CLAUDE.md            working rules for Claude Code
  PRD.md               this file
  engine/              C++: order book, agents, rules, metrics, tests
  bindings/            wasm/ and python/
  research/            experiments, optimiser, validation, figures
  web/                 React site
  supabase/            migrations and edge function
  .github/workflows/   tests and official scoring
  docs/                ASSUMPTIONS.md, METHOD.md, EXPLAIN.md
```

---

## 4. The market engine

### Order book

- Limit orders, market orders and cancellations.
- Price-time priority: best price first, then earliest order.
- Prices are integer ticks, never floats.

### Traders

| Type | Behaviour | Starting share |
|---|---|---|
| Noise | Random orders around the current price | 45% |
| Trend follower | Buys rises, sells falls, may short sell | 25% |
| Value investor | Buys below fair value, sells above | 20% |
| Market maker | Quotes both sides, pulls back when volatile | 5% |
| Short seller | Borrows and sells when it expects a fall | 5% |

Each trader has its own cash, shares, patience and fear threshold. Fear also spreads through a network of neighbours. These shares are **assumptions**. They live in one config file and are varied in the sensitivity test.

### Sessions

- One session is 2,000 ticks. All settings live in config.
- **1,000 traders** for experiments, the challenge and all scoring.
- **Up to 10,000 traders** for the landing-page visual only. State this difference on the method page.

### Crash types

1. **Giant seller:** one trader dumps a huge position. Fair value is unchanged.
2. **Rumour:** fear starts in a few traders and spreads. Fair value is unchanged.
3. **Liquidity vanishes:** market makers withdraw. Fair value is unchanged.
4. **Real bad news:** fair value truly falls. A good rule should *not* stop this fall.

Crash 4 matters. Without it, "stop every fall" looks like good regulation.

### Determinism

The same seed and config must give the same result in the browser, in Python and in GitHub Actions.

- Write our own seeded random generator and distributions. Do not use `std::` distributions, which vary by compiler.
- No fast-math. Disable floating-point contraction. Avoid platform maths functions in the engine loop.
- A golden test hashes the full trade log and compares the native and WebAssembly builds.

### Required engine tests

- Total cash and total shares stay constant, counting short positions as negative shares.
- Best bid is always below best ask after matching.
- Price-time priority holds.
- No trades happen during a halt.
- No new short positions open during a ban.
- Same seed, same trade-log hash.

---

## 5. Rules a regulator can set

| Control | Range |
|---|---|
| Halt after a fall of | 2% to 25%, or off |
| Measured over | 5 to 200 ticks |
| Halt length | 5 to 300 ticks |
| Maximum halts per session | 1 to 5 |
| Ban short selling after a fall of | 2% to 25%, always, or off |
| Ban length | 20 to 1,000 ticks |

**The most important assumption: what does fear do during a halt?** If we assume it fades, halts will look good because we built them to. So run three versions and report all of them: fear fades, fear stays the same, fear grows.

---

## 6. Scoring

Measured per session:

- **Overshoot:** the furthest the price fell below fair value.
- **Recovery:** ticks until half the overshoot is regained, capped at session end.
- **Trading difficulty:** average gap between best buy and sell price. During a halt, use the worst-case cap.
- **Interference:** share of time halted plus share of orders blocked, including in calm sessions.

Combine them into one cost. Scale the first three by their no-rule average, then weight all four. The published score is:

```
score = 100 x (1 - cost(rule) / cost(no rule))
```

No rule scores 0. Higher is better. A harmful rule goes negative.

**The shut-the-market test:** a rule that halts trading permanently must score below 0. Choose weights that pass this, write down the reason, then **freeze them before running the optimiser**. Changing them after seeing results would be cheating.

---

## 7. The AI regulator

- **Method:** CMA-ES, an evolutionary optimiser. It tries a group of rules, keeps the better ones, and samples new rules near them.
- **Why not deep learning:** there are only six controls. This is faster, easier to explain and suited to noisy scores.
- **Description on the site:** "an AI optimiser". The method page names CMA-ES. Never call it a neural network.

### Fair testing

| Crash set | Used for |
|---|---|
| Training | Optimiser searches here |
| Validation | Choose between optimiser runs |
| Test | Touched once, for the final numbers |

Use separate seeds for each. Mix all four crash types with calm sessions.

### Compare against

No rule, halt only, ban only, both, and **random search with the same number of tries**. If CMA-ES does not beat random search, say so on the site.

### Statistics

- Every rule faces the same crashes, so compare them in pairs.
- 1,000 test sessions per rule, reported with 95% bootstrap confidence intervals.
- Repeat with different trader mixes, score weights and the three fear assumptions.
- Publish the result even if it is dull or the AI loses.

### Reality check

Compare simulated returns with daily S&P 500 returns: fat tails, weak correlation between returns, and volatility clustering. Tune on one period and check on another. Say clearly that one tick is not one day, so this compares patterns, not sizes. Report what fails to match.

---

## 8. The experience

### One idea holds the design together

**The crowd is the chart.** Most sites show a price line and an order book side by side. Here they are one picture:

- Height is price. Every waiting trader sits at the price they are offering.
- Buyers gather below. Sellers gather above. The price is the gap between the two crowds.
- The price's history trails off to the left from that gap.
- In a crash, the buyers below scatter, the floor empties, and the price falls through the hole.

Visitors should *see* why prices crash without reading a word.

### Art direction: a crash-test facility

Think of high-speed test footage, calibration targets, measuring tape and film frame counters. Bright, physical and precise.

| Role | Value |
|---|---|
| Background: pale concrete | `#D9DDDC` |
| Text and rules: ink | `#16181A` |
| Buyers: deep blue | `#1746D1` |
| Sellers: vermilion | `#E5402A` |
| Regulator actions only: test yellow | `#FFC800` |

- **Yellow is reserved** for the visitor's interventions. When a halt fires, yellow appears.
- **Type:** Archivo variable for everything, Martian Mono for measured numbers only. Check both licences and self-host them.
- **Signature detail:** Archivo has a width axis. The headline is wide in a calm market and physically squeezes as the price falls.
- **Crashes play in slow motion**, with a frame counter, then return to normal speed.
- **Sound:** off by default. Optional trade ticks that thicken into a roar.

### Screens

**1. The floor (landing).** The market is already running, full screen. One headline: "This market is alive. Break it." One button: **Crash it**. No navigation maze, no logo wall, no feature cards.

**2. The replay.** The crash in slow motion, with three moments marked on the picture itself: the first big sale, the panic, and the floor vanishing. Then: "Could you have stopped it?"

**3. The regulator's desk.** Six physical-feeling controls. Changing one previews it on the last crash straight away. Then **Run 20 crashes**: twenty small crashes play at once in a grid, with and without your rule.

**4. The verdict.** Your score against the AI's, the crash where you did best, the one where you did worst, and a share image. Enter a nickname to join the leaderboard.

**5. Findings.** The main result in one sentence, the comparison chart with uncertainty, and what changes when assumptions change.

**6. Method.** Traders, scoring, assumptions, limits, credits, code. The traders are shown live, sorted by type, with a crash button and a slider for the share of trend followers (added 29 Dec 2026). It is for exploring and changes no score.

### Banned

Purple-to-blue gradients, glassmorphism, neon on black, glowing blobs, three equal feature cards, emoji as icons, pill badges above headlines, fade-up on every section, stock component kits, fake testimonials, fake statistics, and words like "revolutionary", "seamless" and "unleash".

### Quality bar

- 60 fps on a normal laptop with 10,000 traders. Phones drop to 1,000 to 2,000.
- Page is usable within 3 seconds on a normal connection.
- Works at 375 px wide. On phones the crowd fills the screen and controls sit in a bottom sheet.
- Full keyboard use, visible focus, readable contrast, and a text summary of each crash.
- With reduced motion on: no slow-motion sequence, no squeezing headline, start paused.
- If WebGL fails, show a simple canvas version.
- Colour is never the only signal. Position and shape also separate buyers from sellers.

### Writing style

Short, plain, active. "Buyers left. The price fell through." Not "Experience cutting-edge market dynamics."

---

## 9. Leaderboard and backend

Anything in the browser can be faked, so scores work in two stages:

1. **Provisional:** the browser scores the rule on 20 public crashes, instantly.
2. **Official:** a scheduled GitHub Action re-scores the submitted rule on **private crashes** and writes the official score. Only official scores are ranked.

Private crashes also test whether a rule works on crashes the visitor never saw.

**Table `submissions`:** `id`, `created_at`, `nickname`, `rule` (JSON), `engine_version`, `provisional_score`, `official_score`, `status`.

- The browser cannot write to the table. All submissions go through the edge function.
- The edge function checks every range, limits nickname length, filters abuse and rate-limits.
- Row Level Security on. Public read exposes only nickname, rule, scores and status.
- Collect no email addresses. Do not store raw IP addresses.
- The Supabase service key and private seeds live only in server or GitHub secrets, never in the site or the repo.
- Workflows holding secrets never run code from outside pull requests.

If Supabase is down, everything except the leaderboard must still work.

---

## 10. Build plan

Work after 4:30 pm. Each stage ends with a check. Do not start the next until it passes.

| Date | Stage | Done when |
|---|---|---|
| 28 Dec | **M0** Setup, order book | Engine tests pass |
| 29 Dec | **M1** Traders, crashes, rules | A seeded crash runs from Python; hashes match native and WebAssembly |
| 30 Dec | **M2** The floor | Crash button works in a browser and looks like section 8 |
| 31 Dec | **M3** Scoring, optimiser, experiments | `results.json` comes from real runs; shut-the-market test passes |
| 1 Jan | **M4** Regulator's desk, verdict | A visitor can set a rule, run 20 crashes and see a score |
| 2 Jan | **M5** Leaderboard, findings, method, deploy | Live URL; three friends have used it |
| 3 Jan | **M6** Fix, README, video, post | Posted |

### If time runs out, cut in this order

1. Sound
2. Official private scoring (label the board "provisional")
3. Leaderboard (keep "you vs the AI")
4. Trader count on the landing page

**Never cut:** engine tests, the assumptions page, real results, the AI regulator, or the "you vs the AI" score.

### Understanding check

After each stage, Claude Code adds a plain-language section to `docs/EXPLAIN.md` and asks Rudra three questions. He answers in his own words before moving on.

---

## 11. Main risks

| Risk | Response |
|---|---|
| Native and WebAssembly results differ | Golden hash test from M1 |
| The market is dead calm or explodes | Test many seeds; tune the trader mix before adding features |
| The AI exploits the score | Shut-the-market test, frozen weights, look at its rule by eye |
| The result only reflects our assumptions | Sensitivity tests, shown on the site |
| Six evenings is tight | Cut list above, and a working site from M2 onward |

---

## 12. Launch

- README: a crash GIF at the top, the finding, how to run it, limits, credits.
- A 20 to 30 second screen recording: calm, crash, regulate, score.
- LinkedIn: lead with the question and the result, then the link.
- Instagram: the crash clip, with "Can you beat the AI?"

**Later:** 100,000 traders, a replay of March 2020, trader-designed strategies, and a short paper.

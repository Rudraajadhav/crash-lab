# Findings

The final test scores come from `research/results.json`. The search and realism numbers come from `research/output`.

**In our simulated market, trading halts did more harm than good. Banning short selling helped. Our AI did not beat random guessing.**

These results hold inside our model, under our assumptions. They do not predict real markets, and they do not show what a regulator should do.

## What we tested

We ran 1,000 test sessions for each rule: 200 calm ones and 200 of each crash type. Every rule faced exactly the same sessions. We used them for one final experiment only, after fixing the score and choosing every rule. Later checks replayed the same sessions but changed nothing.

A score of 0 means no better than having no rule. Higher is better, and below 0 means the rule did harm.

| Rule | Score | 95% interval |
|---|---|---|
| Best rule from random search: ban shorts for 596 ticks after a 7.7% fall within 192 ticks | **28.7** | 27.0 to 30.4 |
| Ban only: 1,000 ticks after a 10% fall within 200 ticks | **28.1** | 26.4 to 29.9 |
| AI optimiser: ban shorts for 274 ticks after a 2.0% fall within 51 ticks | **26.3** | 24.3 to 28.3 |
| Never allow short selling | **24.7** | 22.7 to 26.8 |
| No rule | 0 | |
| Halt and ban together | **-25.2** | -28.3 to -22.3 |
| Halt only: 77 ticks after a 7% fall within 200 ticks, up to twice | **-42.5** | -45.9 to -39.2 |
| Market shut all day | **-621.9** | -639.2 to -604.0 |

This table assumes that fear stays the same during a halt.

"Halt only" copies the 7% trigger and 15-minute length of the US [market-wide circuit breaker](https://www.investor.gov/introduction-investing/investing-basics/glossary/stock-market-circuit-breakers). "Ban only" copies the 10% trigger of [SEC Rule 201](https://www.sec.gov/news/press/2010/2010-26.htm). Both are simplified, so this is not a test of the real rules:

- The real rules measure the fall from the previous day's close. Ours measure it over the last 200 ticks.
- The real circuit breaker also has a 13% level, and a 20% level that closes the market for the day.
- The real Rule 201 only restricts short selling. Ours bans it.

## 1. Halts delayed the crash. They did not stop it.

| Crash | Average fall below fair value: no rule | With halts |
|---|---|---|
| Giant seller | 22.8% | 21.3% |
| Rumour | 18.2% | 18.1% |
| Liquidity vanishes | 30.7% | 31.1% |
| Real bad news | 14.9% | 15.4% |

On 800 training crashes, the lowest point came about 150 ticks later with halts, which is roughly the length of two halts. The fall itself was almost as deep.

So why is the score so low? This is where the points went:

| Part of the score | Points |
|---|---|
| Size of the fall | +0.4 |
| Slower recovery | -17.4 |
| Harder to trade | -19.3 |
| Trading time lost | -6.2 |
| **Total** | **-42.5** |

**The halts did not make falls deeper on average.** They lost points because nobody could trade and prices took longer to correct. Most of the slower recovery came after real bad news, where it rose from 39 to 116 ticks. The halts kept the price from reaching its new, correct level.

**It did not depend on what fear does during a halt.** The halt rule scored -44.2 if fear fades, -42.5 if it stays the same and -38.5 if it grows.

**Would a different score change this?** Our score charges halted time as "very hard to trade", which is a choice we made. When we ignored trading difficulty completely, the halt rule still scored -28.8. It was below zero under all six sets of weights.

We also count slow recovery after bad news, which goes beyond our original plan and hurts halts. Leaving that recovery out gives -30.2. Leaving out trading difficulty as well gives -12.8. We worked out these two numbers after seeing the results, and they have no intervals. So halts lose either way, but **how badly they lose depends a lot on our score**.

**What we did not test on the final crashes:** other halt designs. During training, though, all 12 separate searches (nine by the AI, three random) could have used a halt, and every winner left it off.

## 2. Banning short selling helped, in this model

With the 10% ban, the average fall in the giant-seller crash was 14.0%, down from 22.8%. The ban beat no rule in 74% of the sessions.

**Be careful with this one.** In real markets, short sellers help correct prices that are too high. Our crashes all start from a fair price, so short sellers have little useful to do here. The model may flatter bans, and we would need to add price bubbles to check.

Banning short selling all the time scored lower (24.7). It made falls slightly smaller than the 10% ban did, but prices took longer to recover. It also blocked more orders.

## 3. The AI did not beat random guessing

Both methods had the same number of tries on the same crashes. On the final test, the AI's rule scored **2.4 points lower** than the rule from random search (95% interval: 1.0 to 3.8 lower). It also lost to the simple 10% ban, by 1.8 points (0.5 to 3.2).

The AI's rule had done slightly better in training (28.1 against 26.9) and in validation (26.7 against 26.3). On the test crashes, it fell behind.

The AI's rule did make falls slightly smaller than the random search rule. It lost because prices took longer to recover: 31 ticks against 23 in the giant-seller crash, and 39 against 25 in the rumour crash.

**Our best explanation:** many different bans score almost the same, so good rules are easy to find by guessing. The AI also learned from only 50 sessions per try, so it may have fitted the quirks of those sessions. We have not tested this explanation.

**What this does not show:** that random search is better in general. The intervals cover luck in the crashes, not luck in the search. We ran each method only three times.

## 4. Does it survive different assumptions?

We changed one assumption at a time and ran 300 of the test sessions per rule. When we added or removed one type of trader, noise traders made up the difference.

| World | Halt only | Ban only | AI | Random search |
|---|---|---|---|---|
| As assumed | -46.0 | 25.8 | 25.4 | 26.2 |
| More trend followers | -19.4 | 44.5 | 45.3 | 44.7 |
| Fewer trend followers | -59.5 | 11.8 | 10.5 | 14.8 |
| More value investors | -67.0 | 9.9 | 13.4 | 12.6 |
| Fewer value investors | -10.3 | 38.5 | 40.1 | 38.6 |
| More short sellers | -17.3 | 64.6 | 64.1 | 64.8 |
| More market makers | -35.8 | 29.6 | 25.7 | 30.8 |
| Panicking traders sell more | -42.1 | 30.3 | 28.7 | 31.5 |
| Panicking traders sell less | -40.1 | 19.6 | 17.3 | 19.0 |
| Halts wipe traders' memory | -22.8 | 25.8 | 25.4 | 26.2 |

**What held every time:** the halt scored below 0, and the bans scored above 0.

**What did not hold:** the size of the effect, which ranged from about 10 to 65 points for these bans, and the order of the ban rules.

## 5. Is the market realistic? Only partly.

We compared our returns with daily S&P 500 returns from [FRED](https://fred.stlouisfed.org/series/SP500). One tick is not one day, so this compares patterns, not sizes.

| Pattern | S&P 500, 2016 to 2021 | S&P 500, 2021 to 2026 | Our market |
|---|---|---|---|
| Extreme moves (0 = bell curve) | 21.9 | 6.1 | 28.2 |
| Does one move predict the next? | -0.24 | -0.02 | **0.23** |
| Do wild days follow wild days? | 0.48 | 0.18 | **0.13** |

- **Matches in part:** extreme moves happen far more often than a bell curve predicts. But that is mostly because we cause crashes on purpose. Calm sessions score only 2.7.
- **Does not match:** in our crash sessions, moves carry on in the same direction too often (0.12 to 0.45, depending on the crash). Calm sessions lean the other way (-0.18).
- **Mostly missing:** calm sessions show almost no clustering of wild moves (0.04).

"Our market" mixes calm sessions and the four crashes equally. We grouped 10 ticks into one "day" because, of the seven sizes we tried, that fitted the first period best. We did not change the model to fit this data.

## How to check this

- The score was fixed in commit `02b7914`, before the optimiser was written. We had already seen a few hand-picked rules on training crashes by then.
- The chosen rules were saved in commit `93ea32c`, before the test sessions were used.
- `research/experiment.py` refuses to run again while `results.json` exists.
- A separate C++ program, `research/check_scores.cpp`, uses its own scoring code and a different way of working out intervals. We checked 13 of the scores this way, covering three fear assumptions. All matched to two decimal places. It shares the market engine, so it checks the scoring, not the market itself.

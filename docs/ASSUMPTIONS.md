# Assumptions

Every modelling choice that could change our results. A real market may differ on any of these.

## Order book (M0)

| # | Assumption | Why | What real markets do |
|---|---|---|---|
| 1 | Best price trades first, then the oldest order at that price | PRD section 4 | Common on stock exchanges, but some markets share trades out by size |
| 2 | A trade happens at the waiting order's price | The waiting trader made the offer; the newcomer accepted it | Same in ordinary continuous trading |
| 3 | The unfilled part of a market order is dropped | It has no price, so it has no place to wait | Varies by exchange |
| 4 | If a trader would trade with themself, their **older** order is cancelled and the new one carries on | The PRD does not say. Stops fake trades by a market maker quoting both sides | Exchanges offer several versions of this |
| 5 | Prices are whole ticks of at least 1 | Exact on every machine; no negative prices | Tick sizes vary |
| 6 | Orders arrive one at a time, instantly | Keeps every run repeatable | Real orders have delays, and some traders are faster |
| 7 | No fees | The PRD does not mention any | Fees exist and affect behaviour |
| 8 | Every waiting order is fully visible | Needed for "the crowd is the chart" | Some real orders are hidden |

Number 4 matters most in a crash. A trader who sells into their own buy orders removes them, so the floor thins out a little faster.

## Traders, fear and crashes (M1)

The numbers live in `engine/include/crashlab/config.hpp`, or in `engine/src/market.cpp` where a trader type is set up. **None of them are measured from real traders.** We picked them by hand so that calm markets stay mostly calm, and crashes are serious but usually recover. M3 tests how much the results depend on them.

| # | Assumption | Why it matters |
|---|---|---|
| 9 | Trader shares are 45% noise, 25% trend, 20% value, 5% market makers, 5% short sellers | From the PRD. Varied in the sensitivity test |
| 10 | Each trader has at most one waiting order per side, and replaces it each time they act | Simple, and each person in the crowd stands in one place per side |
| 11 | Traders cannot borrow cash. Only trend followers, market makers and short sellers can go short, up to a limit | Buyers can run out of money, which is one way the floor empties |
| 12 | Borrowing shares is free, and nobody is forced to buy back | Real short sellers pay fees and can be forced out, so ours are braver than real ones |
| 13 | Fair value is a known number. Value investors see it with a personal error of up to 5% | Real fair value is unknown and argued about |
| 14 | Value investors have twice the cash of ordinary traders | Without this, crashes rarely recovered fully |
| 15 | Noise traders share a slowly drifting mood | Without it, calm markets were almost flat |
| 16 | Fear rises when the price has fallen over 1.5% in 20 ticks, spreads from 6 random neighbours, and fades 4% a tick | This is what makes selling cause more selling |
| 17 | A panicking trader cancels their orders and has a 5% chance each tick of selling at any price | Higher makes crashes much deeper |
| 18 | Market makers and short sellers never panic. Makers stop quoting if the price moved over 3% in 20 ticks | They react to risk, not fear |
| 19 | In "liquidity vanishes", market makers also sell what they hold as they leave | If they only left, **nothing happened** in our tests. So this crash is caused by their selling as well as their absence |
| 20 | In "rumour", 30% of traders are terrified for 60 ticks | A smaller group with a single shock barely moved the price |

## Rules and halts (M1)

| # | Assumption | Why it matters |
|---|---|---|
| 21 | During a halt nobody can trade, place or cancel orders. Waiting orders stay | Many real halts do allow orders to be changed |
| 22 | Fear in a halt fades, stays the same or grows. We report all three | The most important assumption in the project (PRD section 5) |
| 23 | Giant sellers and departing market makers pause during a halt, then carry on | Otherwise a long halt would make the giant give up, and halts would look good for the wrong reason |
| 24 | A rumour keeps going through a halt, unless we are assuming fear fades | Keeps it consistent with number 22 |
| 25 | After a halt, the rule measures falls from the reopening price | Otherwise the old fall would set off another halt at once |
| 26 | A short ban applies to everyone, market makers included. Existing short positions may stay | Real bans often exempt market makers |
| 27 | Halts and bans measure the fall over the same number of ticks | The PRD lists one "measured over" control |
| 50 | A short ban can switch on again, any number of times. Halts have a maximum | The PRD lists a maximum for halts only. It lets a short ban cover a long crash |
| 51 | When a ban starts, we cancel any sell order that was bigger than the shares held **when it was placed** | A small mistake, found on 28 December after the results were published. If part of the order had already sold, a legal order may be cancelled. On 1,000 training sessions the fix moved the AI's score from 26.6295 to 26.6292, so we kept the engine that made the published results |

## Scoring and comparison (M3)

| # | Assumption | Why it matters |
|---|---|---|
| 33 | During a halt, traders remember the fall that came before it (`halt_clears_memory` is off) | Before M3 they saw only the flat halted price, so every halt wiped out the crash from their memory. That alone cut the giant-seller fall from about 19% to 9%. It was a hidden "fear fades" assumption, so we removed it and test it separately |
| 34 | The giant tries to sell everything in 40 ticks, then stops | It usually keeps about 40% because the buyers have gone. This is the same with and without halts (100 training seeds) |
| 35 | Score weights: overshoot 0.5, recovery 0.25, trading difficulty 0.25, interference 1 | The first three add up to 1, so "no rule" costs about 1. Interference at 1 means a market shut all day costs as much as letting every crash happen, so it must score below 0. **Frozen in git before the optimiser was written** |
| 36 | We had already seen a few hand-picked rules on training seeds when we chose the weights | Said openly. The weights come from the argument above, not from those numbers, and we report other weights too |
| 37 | The "normal" values each measure is divided by come from 1,000 training sessions with no rule | They stay fixed everywhere, so the site and the experiments use the same score |
| 38 | Recovery is only counted if the price was over 2% too low | Otherwise calm wobbles would count as crashes |
| 39 | After real bad news, every tick the price stays over 2% **above** the new fair value also counts as recovery time | **This adds to the PRD.** Its version only looks below fair value, so a rule that props up a wrong price would look free |
| 40 | The worst spread is 2%, used for halted ticks and when a side of the book is empty | A missing price has no real spread, so a cap is needed |
| 41 | Sessions are split equally: calm and the four crashes, 20% each | Crashes are far rarer in real life, so real rules would be judged more on what they do on calm days |

## The landing page (M2)

The landing page is for showing, not measuring. **No result on the findings page may come from it.**

| # | Difference from the experiments | Why |
|---|---|---|
| 28 | 10,000 traders on a computer and 1,500 on a phone, not 1,000 | PRD section 4. The crowd is the picture |
| 29 | The giant holds 60% of the crowd's shares and sells over 100 ticks, not 20% over 40 | A crowd of 10,000 absorbs a small sale. With the experiment's giant, 32 of 40 test seeds had no panic. With this one, 1 of 40 did |
| 30 | "Panic spreads" marks the first tick when over 2% of traders are panicking | A line we chose. If it is never crossed, the page says there was no wider panic |
| 31 | "The floor vanishes" marks the first tick when buyers within 2% of the price want under a quarter of the normal number of shares | Also a line we chose |
| 32 | The picture stops at the lowest point, not at the end | That is where the hole can be seen. The price does usually recover afterwards |

## The regulator's desk and the verdict (M4)

| # | Assumption | Why it matters |
|---|---|---|
| 42 | The website's 20 tests use their own seeds, 400,000 to 400,019 | They are the first 20 of a new block, not hand-picked. The experiments never used them |
| 43 | Four of the 20 are calm days, so the button says "Run 20 crash tests", not the PRD's "Run 20 crashes" | The experiments use the same mix. Without calm days, a rule that disturbs a normal market would look free |
| 44 | Twenty tests is a small sample | The AI's rule scored 19.5 here and 26.3 on the experiment's 1,000. In 25 other groups of 20 training sessions it scored from 11.7 to 36.1. The verdict says luck can decide a close result |
| 45 | The desk replays the landing page's crash, which is bigger than the giant-seller crash in the tests (see 29) | A rule that looks good on the desk can still score badly. The score comes only from the 20 tests |
| 46 | A crash on the landing page and the desk is watched for 170 trading ticks. Halted ticks do not count | Otherwise a long halt could hide the fall by running out the clock |
| 47 | The main score assumes fear stays the same during a halt | If the rule can halt trading, the verdict also shows the score if fear fades or grows |
| 48 | Falls are set in half percents, and lengths in steps of 5 ticks (20 for the ban) | Easier to use. The AI could choose finer values, such as 2.01% and 274 ticks |
| 49 | The small pictures show ticks 440 to 1,240 of 2,000 | That is where the crash is. The score uses the whole session |

## Leaderboard (M5)

| # | Assumption | Why, or what it affects |
|---|---|---|
| 52 | The official score uses 1,000 private sessions, 200 of each kind | The 20 public tests can be learned or faked. 1,000 matches the experiment |
| 53 | The private seeds are kept secret but do not change | Every entry must face the same crashes. Someone who sends many rules could slowly learn a little about them. The entry limits slow this down |
| 54 | The AI's rule and the random search rule are entered on the leaderboard too | They then face the same private crashes as visitors. Their scores there will differ from the published findings |
| 55 | Limits: 5 tries an hour for each visitor and 200 entries a day for the whole site | The visitor limit relies on an internet address that a determined person could disguise. The daily limit is the backstop, but one person could use it up |
| 56 | We store a scrambled code of the internet address that changes each day, and delete it after about a day | Enough to count tries, without keeping the address |
| 57 | Nicknames use Latin letters only, and the word filter is English | Simple to check, but unfair to some names and not perfect. Bad entries can be hidden by hand |
| 58 | A nickname does not prove who someone is | There are no accounts, and we collect no email addresses |
| 59 | Official scores arrive in batches, about every 6 hours | GitHub can start scheduled jobs late, and may stop them after 60 days without activity in the project |
| 60 | Scores belong to engine version 1 | If the engine changes, old scores cannot be compared with new ones |

## The traders on the Method page

| # | Assumption | Why, or what it affects |
|---|---|---|
| 61 | Extra trend followers replace noise traders only | One thing changes at a time. But fewer noise traders also means fewer random orders, so the slider does not show trend followers alone |
| 62 | "Bought" and "sold" compare what a trader holds now with 10 ticks ago | Someone who bought and sold the same amount in that time shows as "neither" |
| 63 | The page always shows crash number 9 | Of crashes 1 to 20, its falls were closest to the middle fall across the 11 slider settings. The page prints the middle of all 20 as well |
| 64 | A fall is the lowest price in the 170 ticks after the crash starts | The same length as on the landing page. With 50% trend followers, the price may fall again later |

## Known weaknesses

- **The model matches only some real patterns** (`research/reality_check.py`). It has extreme moves like the S&P 500, but mostly because we cause crashes on purpose. Calm sessions show almost no clustering of wild days, and returns during crashes follow each other far more than real daily returns do.
- **Short sellers have little useful to do here.** In real markets they help correct prices that are too high. Our crashes only start from a fair price, so the model may flatter short bans.
- A calm market usually moves only about 1%.
- A few "calm" sessions have a small fall of their own.

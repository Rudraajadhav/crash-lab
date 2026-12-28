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

## The landing page (M2)

The landing page is for showing, not measuring. **No result on the findings page may come from it.**

| # | Difference from the experiments | Why |
|---|---|---|
| 28 | 10,000 traders on a computer and 1,500 on a phone, not 1,000 | PRD section 4. The crowd is the picture |
| 29 | The giant holds 60% of the crowd's shares and sells over 100 ticks, not 20% over 40 | A crowd of 10,000 absorbs a small sale. With the experiment's giant, 32 of 40 test seeds had no panic. With this one, 1 of 40 did |
| 30 | "Panic spreads" marks the first tick when over 2% of traders are panicking | A line we chose. If it is never crossed, the page says there was no wider panic |
| 31 | "The floor vanishes" marks the first tick when buyers within 2% of the price want under a quarter of the normal number of shares | Also a line we chose |
| 32 | The picture stops at the lowest point, not at the end | That is where the hole can be seen. The price does usually recover afterwards |

## Known weaknesses

- A calm market usually moves only about 1%, and we have not yet compared it with real data. That check is in M3.
- A few "calm" sessions have a small fall of their own.

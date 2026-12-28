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

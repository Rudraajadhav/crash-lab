# How Crash Lab works, in plain English

## M0: the order book

### What it is

An order book is a list of people waiting to trade. Buyers wait with the most they will pay. Sellers wait with the least they will accept.

```
Sellers   102: Dan 5
          101: Bob 10, then Cat 4     <- best ask (cheapest seller)
          --- the gap is the "spread" ---
Buyers     99: Amy 10                 <- best bid (highest buyer)
           98: Eve 20
```

- **Limit order:** "Buy 10, but pay no more than 101." Anything that cannot trade now waits in the book.
- **Market order:** "Buy 10 now at any price." Anything that cannot trade is dropped.
- **Maker and taker:** the maker was already waiting. The taker just arrived.

### Price-time priority

Say someone sends a market order to buy 12. The cheapest price is 101, so they trade there first. Bob got there before Cat, so Bob sells 10, then Cat sells 2.

### Why this can cause a crash

A big market sell uses up all the buyers at 99, then 98, then 97. If few buyers are waiting, the price falls a long way. Nothing about the company has changed. The buyers simply ran out.

### How the code stores it

Files: `engine/include/crashlab/order_book.hpp` and `engine/src/order_book.cpp`.

| Need | What we use | Why |
|---|---|---|
| Find the best price | `std::map`, sorted by price | The best price is always first |
| Oldest order first | `std::list` at each price | Take from the front, add to the back |
| Cancel by order number | `std::unordered_map` from number to position | Jump straight to the order, no searching |

Buyers are sorted high to low and sellers low to high. So "first" means "best" on both sides, and one `match` function serves both.

**Why a list and not a vector?** The cancel table remembers where each order sits. Removing an item from the middle of a vector shifts everything after it, so those saved positions would be wrong. In a list, the other items do not move.

**What does it cost?** With P different prices: finding the best price takes constant time. Adding an order takes O(log P). A cancel looks the order up in constant time on average, then takes O(log P) to find its price level.

**Could it be faster?** Yes. Real engines often use arrays, which the processor reads faster. We chose the version that is easier to explain and check.

### Same seed, same result

A computer's "random" numbers come from a formula. Start it with the same number (the **seed**) and you get the same sequence. We wrote the formula ourselves (SplitMix64) because C++'s built-in distributions can give different numbers with different compilers.

Prices are whole numbers because decimals can round. In most languages, `0.1 + 0.2` is not exactly `0.3`.

The **trade hash** turns the whole list of trades into one number. If two runs give the same hash, they almost certainly made the same trades in the same order.

### How we know it works

1. **Small examples** check each rule by hand.
2. **A second, simpler book.** The test file has a slow order book that just searches a list. We send both books the same 100,000 random actions (20 seeds of 5,000) and compare them after every one.
3. **An accounting check.** Every unit submitted must be traded, cancelled, dropped or still waiting.
4. **Memory checks.** The debug build stops if the code touches memory it should not.
5. **A golden hash.** One known run must always give the same number.

We also planted eight bugs in a scratch copy, such as "newest order first". The tests caught all eight.

### Not built yet

Traders, cash, shares, crashes, halts and short-selling bans. The tests for those come with M1 and later.

### Run it yourself

```bash
cmake --preset debug
cmake --build --preset debug
ctest --preset debug
```

## M1: traders, fear, crashes and rules

### What happens in one tick

A session is 2,000 ticks. `Market::step()` runs one:

1. Shuffle the traders, so nobody is always first.
2. Start the crash, if it is time.
3. Update everyone's fear.
4. If trading is not halted, let each trader act in turn.
5. After each trader, check the rules. A halt stops the tick at once.
6. Write down the price and move on.

### The traders

| Type | What they do | Effect on a crash |
|---|---|---|
| Noise | Buy and sell at random near the price | Provide everyday trading |
| Trend follower | Sell when the price has been falling | Make it worse |
| Value investor | Buy when the price is below fair value | Stop it, while their cash lasts |
| Market maker | Offer to buy and sell all the time, but leave when it gets wild | Help until they are needed most |
| Short seller | Sell borrowed shares when the price falls | Make it worse, then buy back later |

**Short selling:** borrow a share, sell it at 100, buy one back at 80, return it, keep 20. If the price rises instead, you lose. In our code a short position is a negative number of shares.

### Why crashes feed themselves

```
price falls -> traders get scared -> they cancel their buy orders and sell
     ^                                                        |
     +------------- fewer buyers, so it falls further <-------+
```

This is a **feedback loop**. Nobody wrote "crash by 20%" for the giant seller, rumour or vanishing liquidity crashes. We only start the shock, and the size of the fall comes out of the traders' reactions. It is different for every seed.

We did choose how strong fear is, though. So we can say "in this model, under these assumptions", and never "this proves".

### Fair comparisons

Suppose we test a halt and the crash turns out smaller. Was it the rule, or luck?

Each trader's random numbers depend only on the seed, the tick and who they are. So with the same seed, two rules face the same luck, and any difference comes from the rule. Scientists call this using **common random numbers**.

### A mistake we caught

The giant seller has 40 ticks to sell everything. At first, that clock kept running during a halt. With an 80-tick halt, the giant ran out of time and gave up, so the halt seemed to work brilliantly. The rule had not calmed anyone. We had deleted the seller by accident.

Now shocks pause during a halt, and a test checks it. The lesson: when a result looks good, ask whether you built the answer in.

### One engine, three places

The same C++ is compiled three ways: for the Mac, for Python (using pybind11), and for the browser (WebAssembly, using Emscripten). A test runs five sessions and compares the trade hash. All three give the same five numbers.

This works because the engine only uses whole numbers. A 2.5% fall is stored as 250 **basis points**, never as 0.025.

### How we chose the settings

The first version was broken: calm markets hardly moved, and most shocks wiped out about 85% of the price for good. We adjusted fear, cash and crash sizes by hand on up to 30 seeds, then checked 100 different seeds. They behaved in a similar way.

### Run it yourself

```bash
cmake --preset python && cmake --build --preset python
.venv/bin/python -m pytest research/tests
.venv/bin/python research/explore.py
```

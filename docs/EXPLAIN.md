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

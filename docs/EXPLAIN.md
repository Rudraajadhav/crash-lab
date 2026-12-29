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

## M2: the floor

### What you see

Every small figure is one trader with an order waiting in the book.

- **Height is price.** Sellers (red, square heads) wait above. Buyers (blue, round heads) wait below.
- **Each row is a queue.** The front is on the left, so a wide row means many people at that price.
- **The black line** is the price so far. It ends in the gap between the two crowds.

In a crash you see the blue crowd disappear, and the line drops through the empty space. This is the same order book as M0, drawn as people.

### How it fits together

```
worker.ts   runs the C++ engine, one tick at a time
   | sends who is waiting where
feed.ts     keeps 3 ticks ready, so drawing never has to wait
   |
director.ts decides how fast time passes, and what happens next
   |-- crowd.ts        works out where each figure should stand
   |-- painters.ts     draws the figures (WebGL, or a plain canvas)
   |-- instruments.ts  draws the price line, tape and targets
   +-- Floor.tsx       React: the words and buttons
```

### Why a Web Worker?

A browser page does its drawing and its JavaScript on one **thread**, which is like one person doing every job. Heavy work there would freeze the page. A worker is a second person: it runs the market while the page draws.

### Why isn't React drawing the crowd?

React is good at things that change now and then, like buttons. The crowd has 10,000 figures changing 60 times a second. So React handles the words, and PixiJS sends the figures to the graphics card in one batch.

### Ticks and frames are different

The market makes 24 ticks a second (12 in slow motion). The screen refreshes about 60 times a second. Between ticks, each figure moves part of the way to its next place, so it looks smooth. Slow motion only changes how often we take a tick. The crash itself is identical.

### How "Watch it again" works

We do not save a video. We remember two numbers, the seed and the tick when you pressed the button, and run the market again. Because the engine is deterministic, exactly the same crash happens. A browser test checks this.

### For everyone

- **Keyboard:** every button works without a mouse.
- **Reduced motion:** the page starts paused, skips the slow motion and shows the finished picture.
- **Screen readers:** the crash is also described in a sentence.
- **Not only colour:** buyers and sellers also differ by shape and position.
- **No WebGL:** a plain canvas draws the same crowd.

### Run it yourself

```bash
npm --prefix web install
npm --prefix web run dev
```

Then open http://localhost:5173. For the tests: `npm --prefix web test` and `npm --prefix web run e2e`.

If you change the C++, rebuild the browser engine with `cmake --preset wasm && cmake --build --preset wasm`. The built files in `web/src/engine` are saved in git, so the website can be deployed without Emscripten.

## M3: scoring, the AI and the results

### How a rule gets its score

We measure four things in every session:

| Measure | In plain words | Weight |
|---|---|---|
| Overshoot | How far the price fell below what the company is worth | 0.5 |
| Recovery | How long the price stayed badly wrong | 0.25 |
| Trading difficulty | The gap between the best buyer and the best seller | 0.25 |
| Interference | How much trading the rule stopped | 1 |

The first three have different units, so we divide each by its usual size with no rule. Then 1 always means "as bad as usual". Added up with their weights, they give a **cost**, and:

`score = 100 x (1 - cost with the rule / cost with no rule)`

**The trap:** if you shut the market all day, the price cannot fall. A bad score would call that perfect. Ours gives it -622.

### Why we froze the score first

If you can change the marking scheme after seeing the answers, you can make anyone win. So the weights were saved in git before the optimiser existed.

### How the AI searches

**CMA-ES** works a bit like breeding plants. Try a group of rules, keep the better ones, make new ones near them, and repeat. It is not a neural network.

**Random search** just guesses. It had the same number of tries: 150, three times over.

### Three separate sets of crashes

- **Training:** practice questions. The searches learn here.
- **Validation:** a mock exam. It picks the best of three runs.
- **Test:** the real exam, used for one final experiment only.

### How sure are we?

A different set of 1,000 sessions would give a slightly different score. To see how different, we redraw 1,000 sessions from our own results, with repeats allowed, and score them again. We do that 5,000 times. The middle 95% of those scores is the **confidence interval**. This is called the **bootstrap**.

### What we found

Halts did more harm than good, short bans helped, and the AI did not beat random guessing. The full story, with its limits, is in `docs/FINDINGS.md`.

### Another mistake we caught

During a halt, traders saw a flat price for many ticks. When trading reopened, they had "forgotten" the crash. That made halts look better, for a reason we never meant to include. Now they remember, and we test the old version as a separate "world". The halt still scores below 0 there.

### Run it yourself

```bash
cmake --preset python && cmake --build --preset python
.venv/bin/python -m pytest research/tests
.venv/bin/python research/optimise.py
```

The search takes about 45 minutes on an M2 MacBook. The final experiment has already been run, so `research/experiment.py` will refuse to run again.

## M4: the regulator's desk and the verdict

### What the visitor does

1. **Crash** the market.
2. **Set a rule** with six controls. Each change replays the same crash with that rule.
3. **Run 20 crash tests.** Each picture shows the price with the rule (thick) and without it (thin).
4. **Read the verdict:** a score beside the AI's, the best test and the worst test.

### Why replay the same crash?

If we changed the rule *and* the crash, we could not tell which one made the difference. Same seed, same crash, so only the rule has changed.

### Why is a good preview not a good score?

The preview is one crash. A rule can suit that crash and fail on others. For example, with seed 4 on a computer, this rule cut the fall from 36% to 15%:

> Stop trading for 50 ticks after a 7% fall within 50 ticks, up to 2 times. Ban short selling for 200 ticks after a 5% fall within 50 ticks.

On the 20 tests it was better in 8, worse in 8 and the same in 4. Its score was −14.2. A great preview told us very little. Judging a rule on the one example you tuned it on is called **overfitting**.

But 20 tests can mislead too. Over 1,000 training sessions, the same rule scored −1.8, so it is close to having no rule. Most of that −14.2 was bad luck.

### How can 8 better and 8 worse give a minus score?

The score adds up *how much* better or worse, not how many times. In this case the bad tests cost more than the good ones saved.

### Is the browser's score the real one?

Yes. The C++ that scored the experiments also runs in the browser, through WebAssembly. A test checks that the browser gives the same score as Python.

It is still only 20 tests. The AI's rule scores 19.5 on these and 26.3 on the experiment's 1,000. A small sample moves around more.

### How it fits together

```
App.tsx       which screen is showing, and the Back button
  |-- floor/    the landing crash (M2)
  |-- desk/     the six controls and the replay
  |-- trials/   the 20 tests and the score
  +-- verdict/  the result and the share image
bench/        a second worker, which runs whole crashes on the C++ engine
rules/        what each control means, and a rule in plain words
```

### A mistake we caught

The landing page and the desk watched the crash for different lengths of time. In a few crashes they found different lowest points, so the two screens could disagree. Now both watch for 170 ticks, and a test checks 40 crashes.

We also found that the Back button could show an old score beside a new rule. The score and its rule are now stored together, so they cannot be mixed up.

### Run it yourself

```bash
npm --prefix web run dev
```

Open http://localhost:5173/?seed=4 to try the example above on a computer. Your fall may differ slightly, because the crash starts when you press the button. The 20 tests are always the same.

## M5: the leaderboard, findings and method pages

The leaderboard is built and tested on this Mac, but it is **not live yet**.

### What happens when you enter a rule

1. Your browser sends a nickname, the rule and your score on the 20 public tests.
2. A small server function checks them. It rejects impossible rules, rude names and too many tries.
3. The database saves the entry as "waiting".
4. About every six hours, a job on GitHub scores waiting rules on 1,000 private crashes.
5. Only that official score is ranked.

### Why not trust the browser's score?

The browser belongs to the visitor. Anyone can open its tools and send "score: 100". So we treat it as a claim and work out the real score ourselves. The rule is all we need, because the same rule and seeds always give the same score.

### Why are the official crashes private?

If you know the exam questions, you can memorise the answers. Someone could tune a rule to the 20 public crashes until it looked brilliant. That is **overfitting** again. Private crashes test whether the rule works in general.

### Two keys

- The **publishable key** is in the website. Everyone can see it, and that is fine. The database only lets it read a few columns of the leaderboard.
- The **secret key** can change anything. It lives only in secrets on the server and on GitHub, never in the site or in git.

The rule "this key can read only these rows" is called **row level security**. The database enforces it, so a bug in the website cannot get around it.

### How we limit spam without storing addresses

The server mixes your internet address with a secret and the date, then scrambles it. The same visitor gets the same code all day, so we can count their tries. We cannot read the address back from the code without the secret. This is a **keyed hash**.

### The findings page

You can change one assumption and watch the scores move. All 17 versions come straight from `research/results.json`, so no score is typed in by hand. Tests check the claims in the text too. If a halt scored above 0 in any version, a test would fail.

### The traders, live

The Method page shows all 1,000 traders of the experiments, sorted by type. The landing page answers "where is everyone waiting?" This one answers "who is selling?"

In a crash, the giant seller pushes the price down. Trend followers see it fall and sell too, which pushes it further. Value investors do the opposite: they buy because it looks cheap.

The slider changes how many trend followers there are. This is the middle fall of 20 crashes:

| Trend followers | Middle fall |
|---|---|
| 0% | 4% |
| 25% (our normal market) | 16% |
| 50% | 27% |

This is a **feedback loop**: falling makes people sell, and selling makes it fall. The more people who react to the price, the stronger the loop.

Be careful with one thing in an interview. The extra trend followers replace noise traders, so two things change at once: more people follow the price, and fewer trade at random.

How it works: the C++ engine already knew each trader's type, shares and fear. We added a small class that passes them to the website. The trading rules did not change, and a test checks that this market matches the experiments' market trade for trade.

### Mistakes we caught

- We removed each database protection on purpose to see if a test noticed. One did not get noticed, so we added a test for it.
- The page first said every ban scored above 0. That was wrong for "halt and ban" together. Now it says rules that **only** ban short selling did.
- The page rounded 0.95 to 0.9, but the findings said 1.0. Computers store 0.95 as slightly less than 0.95. Both now round the same way.

### Run it yourself

```bash
npm --prefix web run dev
```

Open http://localhost:5173/#findings. Without a database, the leaderboard says it is not open yet.

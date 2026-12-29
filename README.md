# Crash Lab

**An artificial stock market you can crash, regulate and compare with an AI.**

### [Try it: crash-lab-mocha.vercel.app](https://crash-lab-mocha.vercel.app)

![A simulated market crash. Buyers in blue disappear, red sellers pile up, and the price falls 46%.](docs/crash.gif)

The crowd is the chart. Every figure stands at the price they are offering: buyers below, sellers above. When the buyers leave, there is nothing to hold the price up, and it falls through the gap. This GIF is the real site, and it stops at the lowest point of one large crash.

## What you can do

1. **Crash it.** One giant seller sets off a panic, and you watch it in slow motion.
2. **Regulate it.** Stop trading for a while, or ban short selling (betting that the price will fall).
3. **Test your rule.** It faces 20 small sessions: 16 crashes and 4 calm days.
4. **Take on the AI.** Compare your score with the AI's, then join the leaderboard.

## What I found

**In this simulated market, trading halts did more harm than good. Banning short selling helped. The AI did not beat random guessing.**

Each rule faced the same 1,000 test sessions. A score of 0 means no better than having no rule, and higher is better.

| Rule | Score | 95% interval |
|---|---|---|
| Best rule from random search | **28.7** | 27.0 to 30.4 |
| Ban short selling after a 10% fall | **28.1** | 26.4 to 29.9 |
| AI optimiser | **26.3** | 24.3 to 28.3 |
| No rule | 0 | |
| Halt trading after a 7% fall | **-42.5** | -45.9 to -39.2 |

Halts delayed the crash but did not stop it. They lost points because nobody could trade and prices took longer to correct. That depends partly on how I chose to score rules.

The scoring was fixed before the AI ran, and the test sessions were used for one final experiment only. The [full findings](docs/FINDINGS.md) include the results that weaken these conclusions.

## What this does not show

- **It does not predict real markets, and it is not investment advice.**
- **It does not show what a real regulator should do.** The results hold inside this model, under these [assumptions](docs/ASSUMPTIONS.md).
- **The traders are invented.** I picked their behaviour by hand, not from real trading data.
- **The market is only partly realistic.** Extreme moves happen often, as in real markets, but mostly because I cause crashes on purpose.
- **The model may flatter short-selling bans.** Real short sellers help correct prices that are too high, and these crashes never start from one.

## How it works

| Part | Built with | What it does |
|---|---|---|
| Market engine | C++20 | Matches orders and runs the traders |
| Experiments | Python, NumPy, `pycma` | Searches for rules and scores them |
| Website | React, TypeScript, PixiJS, WebAssembly | Runs the same C++ engine inside your browser |
| Leaderboard | Supabase, GitHub Actions | Scores each entry again on 1,000 private sessions |

A normal session has 1,000 traders sharing one order book. Some trade at random, some follow trends, some look for a fair price, some always offer to buy and sell, and some bet on falls. Fear spreads between neighbours, and frightened traders sell.

**The same seed gives the same market everywhere.** Prices are whole numbers and the engine has its own random generator, so the native, Python and WebAssembly versions produce identical trades. Automatic tests check this on every push.

**The "AI" is an optimiser called CMA-ES, not a chatbot or a neural network.** It tries a group of rules, keeps the better ones, and tries new ones near them.

The [method page](docs/METHOD.md) explains the scoring and the leaderboard.

## Run it yourself

You need [Node.js](https://nodejs.org) 22. The compiled engine is included, so you don't need C++ to run the website.

```bash
git clone https://github.com/Rudraajadhav/crash-lab.git
cd crash-lab/web
npm ci
npm run dev
```

Then open the address it prints. The leaderboard is switched off when you run it this way.

<details>
<summary><b>Build the engine and run the tests</b></summary>

You also need CMake, a C++20 compiler and Python 3.13. Run these from the `crash-lab` folder.

The C++ engine:

```bash
cmake --preset release && cmake --build --preset release && ctest --preset release
```

The Python version and its tests:

```bash
python3 -m venv .venv
.venv/bin/pip install -r research/requirements.txt
cmake --preset python && cmake --build --preset python
.venv/bin/python -m pytest research/tests
```

The website's tests. The second command needs Google Chrome:

```bash
cd web
npm test
npm run e2e
```

`research/experiment.py` will not run while `research/results.json` exists. That is on purpose: it stops anyone from repeating the final experiment until they like the answer.

</details>

## Find your way around

| Folder | What is inside |
|---|---|
| [`engine`](engine) | The order book, traders, crashes, rules and scoring |
| [`bindings`](bindings) | Connects the engine to Python and the browser |
| [`research`](research) | The optimiser, the experiments and the saved results |
| [`web`](web) | The website |
| [`supabase`](supabase) | The leaderboard's database and entry checks |
| [`docs`](docs) | Findings, method, assumptions and a plain-English explanation |

## Credits

Built by Rudra Jadhav 

Simulated markets and AI-designed policy both have earlier research. These papers are close to this project:

- Takanobu Mizuta and Isao Yagi (2023), [Comparing effects of price limit and circuit breaker in stock exchanges by an agent-based model](https://arxiv.org/abs/2309.10220)
- Armin Aminian (2025), [Hush the Rush: Short-Selling Bans in Times of Stress](https://www.econstor.eu/handle/10419/330325)
- Stephan Zheng and others (2020), [The AI Economist](https://arxiv.org/abs/2004.13332)

The realism check uses S&P 500 data from [FRED](https://fred.stlouisfed.org/series/SP500). The fonts are Archivo and Martian Mono, both under the [SIL Open Font License](web/public/licences).

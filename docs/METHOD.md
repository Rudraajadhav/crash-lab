# Method

How the experiments and the leaderboard work. The results are in [FINDINGS.md](FINDINGS.md), and every modelling choice is in [ASSUMPTIONS.md](ASSUMPTIONS.md).

This is a model for learning. It does not predict real markets and is not investment advice.

## The market

- 1,000 traders share one order book for 2,000 ticks. A tick is a step of time, not a second or a day.
- 45% are noise traders, 25% trend followers, 20% value investors, 5% market makers and 5% short sellers.
- Prices are whole numbers, and all randomness comes from one seed. The same seed gives the same session.
- The landing page is different. It shows up to 10,000 traders and a bigger crash. No score or finding uses it.

## The sessions

We mix five kinds equally: calm, giant seller, rumour, market makers leaving, and real bad news.

| Used for | Seeds start at | Sessions |
|---|---|---|
| Training | 100,000 | 50 per try |
| Validation | 200,000 | 300 per finalist |
| Final test | 300,000 | 1,000 per rule, or 300 in each changed world |
| The website's public tests | 400,000 | 20 |
| Official leaderboard scores | private | 1,000 per rule |

Two rules are always compared on the same seeds, so neither gets easier crashes.

## The score

`cost = 0.5 x fall + 0.25 x recovery + 0.25 x trading difficulty + 1 x interference`

`score = 100 x (1 - average cost with the rule / average cost with no rule)`

- **Fall:** the furthest the price dropped below fair value.
- **Recovery:** how long the price stayed badly wrong.
- **Trading difficulty:** the gap between the best buyer and the best seller. Halted time counts as very difficult.
- **Interference:** the share of time halted plus the share of orders blocked.

The first three are divided by their usual size with no rule. We fixed the weights before running the optimiser.

## The search

- **AI optimiser:** CMA-ES, from the `pycma` library. It tries a group of rules, keeps the better ones, and tries new ones near them. It is not a neural network.
- **Random search:** guesses rules at random.
- Each had 150 tries, three times over, for each version of fear in a halt. Validation picked the best of the three.

## Uncertainty

The 95% intervals come from a bootstrap: we redraw the test sessions 5,000 times, with repeats allowed, and score them again. They cover luck in the crashes. They do not cover luck in the search, or mistakes in the model.

## The leaderboard

1. The browser scores a rule on the 20 public tests. Anyone could fake this number, so it never sets the ranking.
2. A server function checks the rule and nickname, then saves them.
3. A scheduled job scores each waiting rule on 1,000 private sessions. Only this score is ranked.

## Earlier research

- Takanobu Mizuta and Isao Yagi (2023), [Comparing effects of price limit and circuit breaker in stock exchanges by an agent-based model](https://arxiv.org/abs/2309.10220)
- Armin Aminian (2025), [Hush the Rush: Short-Selling Bans in Times of Stress](https://www.econstor.eu/handle/10419/330325)
- Stephan Zheng and others (2020), [The AI Economist](https://arxiv.org/abs/2004.13332)

We have read the summaries of these papers, not every page.

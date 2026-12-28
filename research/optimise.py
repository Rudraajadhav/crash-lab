"""Search for a good rule with CMA-ES, and with plain random guessing.

Both get the same number of tries on the same training crashes. Each is run
three times. The validation crashes pick the best of the three.
"""

import json
import time

import cma
import numpy as np

from evaluate import COST, FEARS, NO_RULE, ROOT, decode, describe, run_rule, score

TRIES = 150
RUNS = 3
TRAINING_PER_CRASH = 10  # 50 sessions for every try
VALIDATION_PER_CRASH = 60  # 300 sessions for every finalist


def cma_es(cost_of, seed):
    """Try a group of rules, keep the better ones, sample new rules near them."""
    options = {"bounds": [0, 1], "seed": seed, "maxfevals": TRIES, "verbose": -9}
    search = cma.CMAEvolutionStrategy(6 * [0.5], 0.3, options)
    while len(cost_of.history) < TRIES:
        points = search.ask()
        search.tell(points, [cost_of(p) for p in points])


def random_search(cost_of, seed):
    rng = np.random.default_rng(seed)
    while len(cost_of.history) < TRIES:
        cost_of(rng.random(6))


class CostOf:
    """Remembers every rule tried, so nothing is hidden."""

    def __init__(self, fear):
        self.fear = fear
        self.history = []

    def __call__(self, point):
        rule = decode(point)
        cost = run_rule(rule, "training", TRAINING_PER_CRASH, halt_fear=self.fear)[:, COST].mean()
        # CMA-ES works in groups, so its last group may go past the limit.
        # Tries beyond the limit are not counted, to keep the contest fair.
        if len(self.history) < TRIES:
            self.history.append((float(cost), rule))
        return cost


def main():
    started = time.time()
    results = {
        "tries": TRIES,
        "runs": RUNS,
        "training_sessions_per_try": TRAINING_PER_CRASH * 5,
        "validation_sessions": VALIDATION_PER_CRASH * 5,
        "fear": {},
    }
    for fear_name, fear in FEARS.items():
        train_none = run_rule(NO_RULE, "training", TRAINING_PER_CRASH, halt_fear=fear)[:, COST]
        valid_none = run_rule(NO_RULE, "validation", VALIDATION_PER_CRASH, halt_fear=fear)[:, COST]
        results["fear"][fear_name] = {}
        for method in (cma_es, random_search):
            runs = []
            for run in range(RUNS):
                cost_of = CostOf(fear)
                method(cost_of, seed=run + 1)
                cost, rule = min(cost_of.history, key=lambda h: h[0])
                valid = run_rule(rule, "validation", VALIDATION_PER_CRASH, halt_fear=fear)[:, COST]
                runs.append(
                    {
                        "rule": rule,
                        "training_score": 100 * (1 - cost / train_none.mean()),
                        "validation_score": score(valid, valid_none),
                        # Best score so far after each try, for a chart later.
                        "progress": [
                            round(100 * (1 - c / train_none.mean()), 2)
                            for c in np.minimum.accumulate([h[0] for h in cost_of.history])
                        ],
                    }
                )
                print(
                    f"{fear_name:6} {method.__name__:14} run {run + 1}: training "
                    f"{runs[-1]['training_score']:5.1f}  validation {runs[-1]['validation_score']:5.1f}  "
                    f"{describe(rule)}  [{time.time() - started:.0f}s]",
                    flush=True,
                )
            chosen = max(runs, key=lambda r: r["validation_score"])
            results["fear"][fear_name][method.__name__] = {"chosen": chosen["rule"], "runs": runs}
    out = ROOT / "research" / "output" / "optimise.json"
    out.write_text(json.dumps(results, indent=1))
    print("saved", out)


if __name__ == "__main__":
    main()

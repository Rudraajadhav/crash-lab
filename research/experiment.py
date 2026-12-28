"""The final experiment. Uses the test crashes, so it is run ONCE.

Everything it will compare is listed here before it runs. It refuses to run
again if results.json exists, so nobody can keep trying until they like it.
"""

import json
import subprocess
import sys
import time
from datetime import date

import numpy as np

from evaluate import COST, CRASHES, FEARS, NO_RULE, ROOT, cl, describe, run_rule, score

PER_CRASH = 200  # 1,000 sessions for every rule
SENSITIVITY_PER_CRASH = 60  # 300 sessions for every rule in every changed world
RESAMPLES = 5_000

# Hand-picked before any search, copied from real US rules. A real trading day
# is 390 minutes, so 15 minutes is 77 of our 2,000 ticks.
HALT_ONLY = {"halt_fall_bps": 700, "window": 200, "halt_length": 77, "max_halts": 2}
# SEC Rule 201 starts after a 10% fall and lasts all day. The real one only
# limits short selling. Ours bans it, so ours is stricter.
BAN_ONLY = {"ban_fall_bps": 1000, "window": 200, "ban_length": 1000}

# Other worlds: change one assumption at a time.
WORLDS = {
    "as assumed": {},
    "more trend followers": {"trend_pct": 35, "noise_pct": 35},
    "fewer trend followers": {"trend_pct": 15, "noise_pct": 55},
    "more value investors": {"value_pct": 30, "noise_pct": 35},
    "fewer value investors": {"value_pct": 10, "noise_pct": 55},
    "more short sellers": {"short_pct": 10, "noise_pct": 40},
    "more market makers": {"maker_pct": 10, "noise_pct": 40},
    "panic sells more": {"panic_sell_pct": 8},
    "panic sells less": {"panic_sell_pct": 3},
    "halts wipe memory": {"halt_clears_memory": True},
}

# Other weights: overshoot, recovery, trading difficulty, interference.
WEIGHTS = {
    "as frozen": (0.5, 0.25, 0.25, 1.0),
    "equal crash weights": (1 / 3, 1 / 3, 1 / 3, 1.0),
    "only the fall matters more": (0.8, 0.1, 0.1, 1.0),
    # Every halted tick is charged the worst spread, so halts pay twice. This
    # shows what happens if we only look at the crash and the time lost.
    "ignore trading difficulty": (2 / 3, 1 / 3, 0, 1.0),
    "interference costs half": (0.5, 0.25, 0.25, 0.5),
    "interference costs double": (0.5, 0.25, 0.25, 2.0),
}


def cost_with(rows, weights):
    normal = cl.NORMAL
    scale = np.array([normal["overshoot"], normal["recovery"], normal["spread"], 1.0])
    return (rows[:, :4] / scale) @ np.array(weights)


def interval(rows_a, rows_b, rng, compare):
    """95% bootstrap interval. Sessions are redrawn in pairs, within each crash
    type, so every redraw keeps the same mix of crashes."""
    kinds = len(CRASHES)
    n = len(rows_a) // kinds
    a, b = rows_a.reshape(n, kinds), rows_b.reshape(n, kinds)
    results = []
    for _ in range(RESAMPLES):
        pick = rng.integers(0, n, size=(n, kinds))
        column = np.arange(kinds)
        results.append(compare(a[pick, column], b[pick, column]))
    return [round(float(v), 2) for v in np.percentile(results, [2.5, 97.5])]


def main():
    out = ROOT / "research" / "results.json"
    if out.exists():
        sys.exit("results.json already exists. The test crashes are used once.")
    if subprocess.run(["git", "status", "--porcelain", "research", "engine"], capture_output=True, text=True,
                      cwd=ROOT).stdout.strip():
        sys.exit("Commit research/ and engine/ first, so the results can be traced to exact code.")
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True, cwd=ROOT).strip()
    found = json.loads((ROOT / "research" / "output" / "optimise.json").read_text())
    rng = np.random.default_rng(2026)
    started = time.time()
    results = {
        "date": str(date.today()),
        "code_commit": commit,
        "weights": cl.WEIGHTS,
        "normal": cl.NORMAL,
        "test_sessions_per_rule": PER_CRASH * len(CRASHES),
        "search": {k: found[k] for k in ("tries", "runs", "training_sessions_per_try", "validation_sessions")},
        "main_fear_assumption": "SAME",
        "fear": {},
    }

    for fear_name, fear in FEARS.items():
        ai = found["fear"][fear_name]["cma_es"]["chosen"]
        rules = {
            "no rule": NO_RULE,
            "halt only": HALT_ONLY,
            "ban only": BAN_ONLY,
            "halt and ban": {**HALT_ONLY, **BAN_ONLY},
            "AI optimiser": ai,
            "random search": found["fear"][fear_name]["random_search"]["chosen"],
            "AI without its halt": {k: v for k, v in ai.items() if k != "halt_fall_bps"},
            "AI without its ban": {k: v for k, v in ai.items() if k not in ("ban_fall_bps", "ban_always")},
            "never allow shorts": {"ban_always": True},
            "market shut all day": {"halt_always": True},
        }
        rows = {name: run_rule(rule, "test", PER_CRASH, halt_fear=fear) for name, rule in rules.items()}
        none = rows["no rule"]
        table = {}
        for name, r in rows.items():
            table[name] = {
                "rule": rules[name],
                "in_words": describe(rules[name]),
                "score": round(score(r[:, COST], none[:, COST]), 2),
                "interval": interval(r[:, COST], none[:, COST], rng, score),
                "better_than_no_rule_pct": round(100 * float(np.mean(r[:, COST] < none[:, COST])), 1),
                "by_crash": {
                    crash: {
                        "score": round(score(r[k :: len(CRASHES), COST], none[k :: len(CRASHES), COST]), 1),
                        "overshoot_pct": round(r[k :: len(CRASHES), 0].mean() / 100, 2),
                        "recovery_ticks": round(r[k :: len(CRASHES), 1].mean(), 1),
                        "spread_pct": round(r[k :: len(CRASHES), 2].mean() / 10_000, 3),
                        "interference_pct": round(100 * r[k :: len(CRASHES), 3].mean(), 2),
                    }
                    for k, (crash, _) in enumerate(CRASHES)
                },
                "other_weights": {
                    w: round(score(cost_with(r, v), cost_with(none, v)), 1) for w, v in WEIGHTS.items()
                },
            }
        # The AI against each rival, in score points, on the same crashes.
        difference = lambda a, b: 100 * (b.mean() - a.mean()) / none[:, COST].mean()
        versus = {}
        for rival in ("halt only", "ban only", "halt and ban", "random search", "never allow shorts",
                      "AI without its halt", "AI without its ban"):
            a, b = rows["AI optimiser"][:, COST], rows[rival][:, COST]
            versus[rival] = {
                "ai_ahead_by": round(float(difference(a, b)), 2),
                "interval": interval(a, b, rng, difference),
            }
        results["fear"][fear_name] = {"rules": table, "ai_versus": versus}
        print(f"\nIf fear {fear_name} in a halt  [{time.time() - started:.0f}s]")
        for name, t in table.items():
            print(f"  {name:22}{t['score']:8.1f}  [{t['interval'][0]:.1f}, {t['interval'][1]:.1f}]  {t['in_words']}")
        for rival, v in versus.items():
            print(f"    AI ahead of {rival:22}{v['ai_ahead_by']:7.2f}  {v['interval']}")
        sys.stdout.flush()

    # How much do the answers depend on our assumptions?
    main_rules = {name: results["fear"]["SAME"]["rules"][name]["rule"]
                  for name in ("halt only", "ban only", "AI optimiser", "random search", "never allow shorts")}
    results["other_worlds"] = {"sessions_per_rule": SENSITIVITY_PER_CRASH * len(CRASHES), "worlds": {}}
    print("\nOther worlds (fear stays the same)")
    for world, settings in WORLDS.items():
        none = run_rule(NO_RULE, "test", SENSITIVITY_PER_CRASH, **settings)[:, COST]
        line = {}
        for name, rule in main_rules.items():
            costs = run_rule(rule, "test", SENSITIVITY_PER_CRASH, **settings)[:, COST]
            line[name] = {"score": round(score(costs, none), 1), "interval": interval(costs, none, rng, score)}
        results["other_worlds"]["worlds"][world] = line
        print(f"  {world:24}" + "  ".join(f"{n} {v['score']:.1f}" for n, v in line.items()), flush=True)

    # Does a rule tuned for one fear assumption still work under another?
    print("\nRule tuned for one assumption (rows), used in another (columns)")
    results["wrong_assumption"] = {}
    for tuned_for in FEARS:
        rule = results["fear"][tuned_for]["rules"]["AI optimiser"]["rule"]
        line = {}
        for used_in, fear in FEARS.items():
            costs = run_rule(rule, "test", PER_CRASH, halt_fear=fear)[:, COST]
            none = run_rule(NO_RULE, "test", PER_CRASH, halt_fear=fear)[:, COST]
            line[used_in] = round(float(score(costs, none)), 1)
        results["wrong_assumption"][tuned_for] = line
        print(f"  {tuned_for:8}{line}", flush=True)

    out.write_text(json.dumps(results, indent=1))
    print(f"\nsaved {out} after {time.time() - started:.0f}s")


if __name__ == "__main__":
    main()

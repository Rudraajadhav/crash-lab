"""Shared by the optimiser and the final experiment: run a rule on many crashes."""

import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "build" / "python"))
import crashlab as cl

CRASHES = list(cl.CrashType.__members__.items())  # calm first, then the four crashes
FEARS = dict(cl.HaltFear.__members__.items())

# Separate crashes for separate jobs, so no set can leak into another.
FIRST_SEED = {"training": 100_000, "validation": 200_000, "test": 300_000}

THREADS = 4  # the M2's four fast cores; more threads gain almost nothing

NO_RULE = {}


def decode(x):
    """Turn six numbers from 0 to 1 into a rule, covering the PRD's ranges."""

    def scale(value, low, high):
        return int(round(low + min(max(value, 0), 1) * (high - low)))

    rule = {
        "window": scale(x[1], 5, 200),
        "halt_length": scale(x[2], 5, 300),
        "max_halts": scale(x[3], 1, 5),
        "ban_length": scale(x[5], 20, 1000),
    }
    # The top fifth means "off". It sits next to 25%, which is almost off anyway.
    if x[0] < 0.8:
        rule["halt_fall_bps"] = scale(x[0] / 0.8, 200, 2500)
    # The bottom tenth means "always", which sits next to a ban after only 2%.
    if x[4] < 0.1:
        rule["ban_always"] = True
    elif x[4] < 0.8:
        rule["ban_fall_bps"] = scale((x[4] - 0.1) / 0.7, 200, 2500)
    return rule


def describe(rule):
    if rule.get("halt_always"):
        return "market shut all day"
    parts = []
    if rule.get("halt_fall_bps"):
        parts.append(
            f"halt {rule['halt_length']} ticks after a {rule['halt_fall_bps'] / 100:.1f}% fall, "
            f"up to {rule['max_halts']}x"
        )
    if rule.get("ban_always"):
        parts.append("never allow short selling")
    elif rule.get("ban_fall_bps"):
        parts.append(f"ban shorts {rule['ban_length']} ticks after a {rule['ban_fall_bps'] / 100:.1f}% fall")
    if not parts:
        return "no rule"
    if rule.get("halt_fall_bps") or rule.get("ban_fall_bps"):
        parts[-1] += f" (falls measured over {rule['window']} ticks)"
    return "; ".join(parts)


def run_one(job):
    seed, crash, rule, settings = job
    config = cl.Config()
    config.seed = seed
    config.crash = crash
    for name, value in settings.items():
        setattr(config, name, value)
    rules = cl.Rules()
    for name, value in rule.items():
        setattr(rules, name, value)
    config.rules = rules
    market = cl.Market(config)
    market.run()
    m = cl.measure(market)
    wanted = m.orders_sent + m.orders_blocked
    interference = m.halted_ticks / m.ticks + (m.orders_blocked / wanted if wanted else 0)
    return m.overshoot_bps, m.recovery_ticks, m.spread_bps_x100, interference, cl.cost(m)


pool = ThreadPoolExecutor(THREADS)


def run_rule(rule, which, per_crash, **settings):
    """Returns one row per session. Sessions are in the same order for every
    rule, so row 7 of two rules is the same crash and they can be compared."""
    jobs = [
        (FIRST_SEED[which] + i * len(CRASHES) + kind, crash, rule, settings)
        for i in range(per_crash)
        for kind, (_, crash) in enumerate(CRASHES)
    ]
    return np.array(list(pool.map(run_one, jobs)), dtype=float)


COST = 4  # the column holding the frozen cost


def score(with_rule, without):
    """The published score (PRD section 6), from two arrays of session costs."""
    return 100 * (1 - with_rule.mean() / without.mean())

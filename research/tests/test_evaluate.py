"""Checks on the search tools themselves."""

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from evaluate import COST, CRASHES, FIRST_SEED, NO_RULE, decode, run_rule, score


def test_every_point_gives_a_rule_inside_the_prd_ranges():
    rng = np.random.default_rng(0)
    corners = [np.zeros(6), np.ones(6), np.full(6, 0.8), np.full(6, 0.1)]
    seen = set()
    for x in corners + list(rng.random((2000, 6))):
        rule = decode(x)
        assert 5 <= rule["window"] <= 200
        assert 5 <= rule["halt_length"] <= 300
        assert 1 <= rule["max_halts"] <= 5
        assert 20 <= rule["ban_length"] <= 1000
        for key in ("halt_fall_bps", "ban_fall_bps"):
            assert key not in rule or 200 <= rule[key] <= 2500
        seen.add(("halt_fall_bps" in rule, "ban_always" in rule, "ban_fall_bps" in rule))
    assert len(seen) == 6  # halt on/off, with ban on/always/off


def test_training_validation_and_test_crashes_never_overlap():
    starts = sorted(FIRST_SEED.values())
    biggest_set = 1000 * len(CRASHES)
    assert all(b - a >= biggest_set for a, b in zip(starts, starts[1:]))


def test_no_rule_scores_zero_and_runs_are_repeatable():
    a = run_rule(NO_RULE, "training", 2)
    b = run_rule(NO_RULE, "training", 2)
    assert np.array_equal(a, b)
    assert score(a[:, COST], b[:, COST]) == 0


def test_shutting_the_market_scores_below_zero():
    shut = run_rule({"halt_always": True}, "training", 4)
    assert score(shut[:, COST], run_rule(NO_RULE, "training", 4)[:, COST]) < 0

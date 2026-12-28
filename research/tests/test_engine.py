"""Checks that Python runs exactly the same market as C++ and WebAssembly."""

import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "build" / "python"))
import crashlab as cl

CRASHES = list(cl.CrashType.__members__.values())

# The same numbers are in engine/tests/test_market.cpp.
GOLDEN = [
    0xdf0db74c6eaf9d36,
    0x57e0597cf530d1be,
    0x2071b298a8987bf9,
    0x6ba6cb7eb6d90c36,
    0x6eb84066fa6c11f5,
]


def run(seed, crash, rules=None, halt_fear=cl.HaltFear.SAME):
    config = cl.Config()
    config.seed = seed
    config.crash = crash
    config.halt_fear = halt_fear
    if rules:
        config.rules = rules
    market = cl.Market(config)
    market.run()
    return market


def strict_rules():
    rules = cl.Rules()
    rules.halt_fall_bps = 400
    rules.halt_length = 80
    rules.max_halts = 3
    rules.ban_fall_bps = 600
    return rules


@pytest.mark.parametrize("crash, expected", list(zip(CRASHES, GOLDEN)))
def test_same_hash_as_cpp_and_webassembly(crash, expected):
    market = run(2026, crash, strict_rules(), cl.HaltFear.GROWS)
    assert market.trade_hash == expected


def test_a_seeded_crash_runs_from_python():
    market = run(1, cl.CrashType.GIANT_SELLER)
    assert len(market.price) == 2000
    assert market.price[:500].min() > 9_000
    assert market.price[500:].min() < 9_000
    assert market.halts == 0


def test_a_halt_freezes_the_price():
    market = run(2026, cl.CrashType.GIANT_SELLER, strict_rules())
    assert market.halts >= 1
    both_halted = market.halted[1:] & market.halted[:-1]
    assert np.all(np.diff(market.price)[both_halted] == 0)


def test_bad_settings_raise_an_error():
    config = cl.Config()
    config.noise_pct = 99
    with pytest.raises(ValueError):
        cl.Market(config)

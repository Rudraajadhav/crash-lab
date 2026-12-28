"""Run many sessions of each crash type and summarise how the market behaves.

    .venv/bin/python research/explore.py [sessions] [first seed]
"""

import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "build" / "python"))
import crashlab as cl


def session(seed, crash, **settings):
    config = cl.Config()
    config.seed = seed
    config.crash = crash
    for name, value in settings.items():
        setattr(config, name, value)
    market = cl.Market(config)
    market.run()
    return market


def summarise(crash, seeds, **settings):
    """Middle value over all seeds, with the 5th and 95th percentile."""
    rows = []
    for seed in seeds:
        m = session(seed, crash, **settings)
        price, fair = m.price, m.fair_value
        gap = (fair - price) / fair * 100
        spread = (m.best_ask - m.best_bid) / price * 100
        two_sided = (m.best_ask > 0) & (m.best_bid > 0)
        returns = np.diff(np.log(price))
        rows.append(
            {
                "biggest fall below fair value %": gap[500:].max(),
                "ticks to that low": gap[500:].argmax(),
                "gap at the end %": gap[-1],
                "biggest gap before crash %": np.abs(gap[:500]).max(),
                "peak panicking": m.panicking.max(),
                "average spread %": spread[two_sided].mean(),
                "ticks with one side empty": (~two_sided).sum(),
                "trades": m.trade_count,
                "one-tick volatility %": returns.std() * 100,
            }
        )
    for name in rows[0]:
        low, mid, high = np.percentile([row[name] for row in rows], [5, 50, 95])
        print(f"  {name:34}{mid:10.2f}   ({low:.2f} to {high:.2f})")


if __name__ == "__main__":
    count = int(sys.argv[1]) if len(sys.argv) > 1 else 30
    first = int(sys.argv[2]) if len(sys.argv) > 2 else 1
    start = time.perf_counter()
    for crash in cl.CrashType.__members__.values():
        print(f"\n{crash.name}, {count} sessions from seed {first}")
        summarise(crash, range(first, first + count))
    sessions = count * len(cl.CrashType.__members__)
    print(f"\n{(time.perf_counter() - start) / sessions * 1000:.1f} ms per session")

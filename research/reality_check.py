"""Do our simulated returns have the same patterns as real S&P 500 returns?

One tick is not one day, so this compares patterns, not sizes.
The real prices are read from FRED each time and are not saved in this repo,
because S&P owns them. Only our own summary numbers are kept.
"""

import csv
import io
import json
import sys
import urllib.request
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "build" / "python"))
import crashlab as cl

SOURCE = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=SP500"
STEPS = [1, 2, 5, 10, 20, 50, 100]  # how many ticks to count as one "day"


def correlation(x, lag):
    return float(np.corrcoef(x[:-lag], x[lag:])[0, 1])


def patterns(series):
    """series: a list of return arrays. Patterns are averaged across them."""
    together = np.concatenate([(r - r.mean()) / r.std() for r in series])
    return {
        # 0 for a bell curve. Higher means more extreme days than a bell curve.
        "fat_tails": float(np.mean(together**4) - 3),
        # Does today's return predict tomorrow's? Real markets: hardly.
        "return_correlation": float(np.mean([correlation(r, 1) for r in series])),
        # Do wild days follow wild days? Real markets: yes.
        "volatility_clustering": float(
            np.mean([np.mean([correlation(abs(r), lag) for lag in range(1, 6)]) for r in series])
        ),
    }


def real_returns():
    text = urllib.request.urlopen(SOURCE, timeout=30).read().decode()
    rows = [row for row in list(csv.reader(io.StringIO(text)))[1:] if row[1] not in ("", ".")]
    prices = np.array([float(price) for _, price in rows])
    return [date for date, _ in rows][1:], np.diff(np.log(prices))


def simulated_prices(crash, sessions=100):
    for i in range(sessions):
        config = cl.Config()
        config.seed = 900_000 + i  # used only here
        config.crash = crash
        market = cl.Market(config)
        market.run()
        yield market.price.astype(float)


def distance(a, b):
    """How different two sets of patterns are. Tails are compared on a log scale."""
    return (
        abs(np.log1p(max(a["fat_tails"], 0)) - np.log1p(max(b["fat_tails"], 0)))
        + abs(a["return_correlation"] - b["return_correlation"])
        + abs(a["volatility_clustering"] - b["volatility_clustering"])
    )


def main():
    dates, returns = real_returns()
    half = len(returns) // 2
    real = {
        "first_period": {"from": dates[0], "to": dates[half - 1], **patterns([returns[:half]])},
        "second_period": {"from": dates[half], "to": dates[-1], **patterns([returns[half:]])},
    }
    prices = {name: list(simulated_prices(crash)) for name, crash in cl.CrashType.__members__.items()}
    prices["ALL"] = [p for group in list(prices.values()) for p in group]
    simulated = {
        name: {step: patterns([np.diff(np.log(p[::step])) for p in group]) for step in STEPS}
        for name, group in prices.items()
    }
    # Our only tuning: how many ticks make one "day". Chosen on the first
    # period, then checked on the second.
    chosen = min(STEPS, key=lambda s: distance(simulated["ALL"][s], real["first_period"]))
    result = {"source": SOURCE, "real": real, "ticks_per_day": chosen, "simulated": simulated}
    out = ROOT / "research" / "output"
    out.mkdir(exist_ok=True)
    (out / "reality_check.json").write_text(json.dumps(result, indent=2))

    show = lambda name, p: print(f"{name:28}" + "".join(f"{p[k]:12.2f}" for k in list(p)[-3:]))
    print(f"{'':28}{'fat tails':>12}{'return corr':>12}{'vol cluster':>12}")
    for name, p in real.items():
        show(f"S&P {p['from'][:7]} to {p['to'][:7]}", p)
    for name, steps in simulated.items():
        for step, p in steps.items():
            if name in ("ALL", "NONE") or step == chosen:
                show(f"{name.lower()}, {step} ticks", p)
    print("chosen ticks per day:", chosen)


if __name__ == "__main__":
    main()

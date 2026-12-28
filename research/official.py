"""Gives leaderboard entries their official scores, on private crashes.

GitHub runs this on a schedule (.github/workflows/official-scores.yml). It needs
three secrets: SUPABASE_URL, SUPABASE_SECRET_KEY and PRIVATE_SEED.
"""

import json
import os
import sys
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from evaluate import COST, FIRST_SEED, NO_RULE, run_rule, score

ENGINE_VERSION = "1"  # also in the website and the edge function; a test compares them
PUBLIC_PER_CRASH = 4  # the website's 20 public tests
PRIVATE_PER_CRASH = 200  # 1,000 sessions, as many as the experiment
MOST_PER_RUN = 40  # keeps one run well under an hour


def private_seed(text):
    """The first private crash. Large, so nobody can find it by trying numbers."""
    if not text or not text.isdecimal() or not 2**40 <= int(text) < 2**62:
        raise SystemExit("PRIVATE_SEED must be a whole number from 2^40 up to 2^62.")
    return int(text)


def to_engine(rule):
    """The website's names for the six controls, turned into the engine's."""
    return {
        "halt_fall_bps": rule["haltFallBps"],
        "window": rule["window"],
        "halt_length": rule["haltLength"],
        "max_halts": rule["maxHalts"],
        "ban_always": rule["banAlways"],
        "ban_fall_bps": rule["banFallBps"],
        "ban_length": rule["banLength"],
    }


def make_scorer(first_private_seed):
    """Returns a function that gives a rule its public and official scores."""
    FIRST_SEED["public"] = 400_000
    FIRST_SEED["private"] = first_private_seed
    sets = {"public": PUBLIC_PER_CRASH, "private": PRIVATE_PER_CRASH}
    without = {which: run_rule(NO_RULE, which, n)[:, COST] for which, n in sets.items()}

    def score_rule(rule):
        return {
            which: round(float(score(run_rule(to_engine(rule), which, n)[:, COST], without[which])), 1)
            for which, n in sets.items()
        }

    return score_rule


def make_database(url, key):
    """Returns a function that reads and changes the leaderboard's tables."""

    def ask(method, query, body=None, table="submissions"):
        request = urllib.request.Request(
            f"{url.rstrip('/')}/rest/v1/{table}?{query}",
            method=method,
            data=None if body is None else json.dumps(body).encode(),
            headers={"apikey": key, "Content-Type": "application/json", "User-Agent": "crash-lab-scorer"},
        )
        with urllib.request.urlopen(request, timeout=30) as response:
            text = response.read()
        return json.loads(text) if text else None

    return ask


def forget_callers(ask, now=None):
    """Delete the rate limit's codes after a day, even if nobody else enters."""
    yesterday = (now or datetime.now(timezone.utc)) - timedelta(days=1)
    ask("DELETE", f"created_at=lt.{yesterday:%Y-%m-%dT%H:%M:%SZ}", table="submission_attempts")


def score_waiting(ask, first_private_seed):
    waiting = ask("GET", f"select=id,rule&status=eq.waiting&order=created_at&limit={MOST_PER_RUN}")
    if not waiting:
        print("Nothing is waiting.")
        return 0
    score_rule = make_scorer(first_private_seed)
    for entry in waiting:
        scores = score_rule(entry["rule"])
        # "status=eq.waiting" again, so an entry hidden meanwhile stays hidden.
        ask("PATCH", f"id=eq.{entry['id']}&status=eq.waiting", {
            "provisional_score": scores["public"],
            "official_score": scores["private"],
            "engine_version": ENGINE_VERSION,
            "status": "scored",
        })
    print(f"Scored {len(waiting)} entries.")
    return len(waiting)


if __name__ == "__main__":
    seed = private_seed(os.environ.get("PRIVATE_SEED"))
    database = make_database(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"])
    forget_callers(database)
    score_waiting(database, seed)

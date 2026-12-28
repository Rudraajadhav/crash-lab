"""Checks on the official leaderboard scorer. No network is used."""

import re
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import official
from evaluate import COST, FIRST_SEED, NO_RULE, run_rule, score

ROOT = Path(__file__).resolve().parents[2]
AI_RULE = {"haltFallBps": 0, "window": 51, "haltLength": 5, "maxHalts": 1,
           "banAlways": False, "banFallBps": 201, "banLength": 274}
FAKE_SEED = 2**41  # only for this test


def test_public_score_is_the_one_the_website_shows(monkeypatch):
    monkeypatch.setattr(official, "PRIVATE_PER_CRASH", 1)
    # The website's own tests expect 19.5 for this rule on the same 20 crashes.
    assert official.make_scorer(FAKE_SEED)(AI_RULE)["public"] == 19.5


def test_official_score_uses_the_private_crashes(monkeypatch):
    monkeypatch.setattr(official, "PRIVATE_PER_CRASH", 2)
    got = official.make_scorer(FAKE_SEED)(AI_RULE)["private"]
    assert FIRST_SEED["private"] == FAKE_SEED
    ban = {"window": 51, "ban_fall_bps": 201, "ban_length": 274}
    expected = score(run_rule(ban, "private", 2)[:, COST], run_rule(NO_RULE, "private", 2)[:, COST])
    assert got == round(float(expected), 1)


@pytest.mark.parametrize("bad", [None, "", "abc", "7", "-5", "400000", str(2**62), "1.5"])
def test_refuses_a_seed_that_could_be_guessed(bad):
    with pytest.raises(SystemExit):
        official.private_seed(bad)


def test_scores_everyone_waiting_and_leaves_hidden_entries_alone(monkeypatch):
    monkeypatch.setattr(official, "PRIVATE_PER_CRASH", 1)
    calls = []

    def ask(method, query, body=None):
        calls.append((method, query, body))
        return [{"id": "a", "rule": AI_RULE}, {"id": "b", "rule": AI_RULE}] if method == "GET" else None

    assert official.score_waiting(ask, FAKE_SEED) == 2
    writes = [c for c in calls if c[0] == "PATCH"]
    assert [q for _, q, _ in writes] == ["id=eq.a&status=eq.waiting", "id=eq.b&status=eq.waiting"]
    assert writes[0][2]["status"] == "scored" and writes[0][2] == writes[1][2]


def test_forgets_callers_after_a_day():
    calls = []
    now = official.datetime(2026, 12, 28, 9, 30, tzinfo=official.timezone.utc)
    official.forget_callers(lambda *a, **k: calls.append((a, k)), now)
    assert calls == [(("DELETE", "created_at=lt.2026-12-27T09:30:00Z"), {"table": "submission_attempts"})]


def test_does_no_work_when_nothing_is_waiting(monkeypatch):
    monkeypatch.setattr(official, "make_scorer", lambda _: pytest.fail("should not run"))
    assert official.score_waiting(lambda *_: [], FAKE_SEED) == 0


def test_engine_version_matches_everywhere():
    function = (ROOT / "supabase/functions/submit/check.ts").read_text()
    site = (ROOT / "web/src/board/leaderboard.ts").read_text()
    for text in (function, site):
        assert re.search(r"ENGINE_VERSION = '(.+?)'", text)[1] == official.ENGINE_VERSION

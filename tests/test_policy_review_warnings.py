import json
from datetime import UTC, datetime
from importlib.resources import files

import pytest

from pro_meta_intelligence.cli import main
from pro_meta_intelligence.publishing import assess_oe_feed_health, assess_publication_watchdog
from pro_meta_intelligence.publishing.health import policy_review_warnings
from pro_meta_intelligence.sources.registry import PolicyGate, SourceRegistry

REVIEWED_AT = "2026-11-03T14:05:00Z"  # 30-day interval -> expires 2026-12-03T14:05:00Z
EXPIRES_AT = "2026-12-03T14:05:00+00:00"
OE = "oracles-elixir-match-data"


def _raw_registry(reviewed_at: str = REVIEWED_AT) -> dict:
    raw = json.loads(
        files("pro_meta_intelligence").joinpath("config/source_registry.json").read_text("utf-8")
    )
    for source in raw["sources"]:
        source["policy_reviewed_at"] = reviewed_at
        source["review_interval_days"] = 30
    return raw


def _registry(reviewed_at: str = REVIEWED_AT) -> SourceRegistry:
    return SourceRegistry._from_raw(_raw_registry(reviewed_at))


def _at(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(UTC)


def test_no_warning_while_expiry_is_more_than_seven_days_away() -> None:
    assert policy_review_warnings(_registry(), _at("2026-11-26T14:04:59Z")) == []


def test_warns_with_expiry_date_inside_the_seven_day_window() -> None:
    warnings = policy_review_warnings(_registry(), _at("2026-11-26T14:05:00Z"))

    ids = {warning["source_id"] for warning in warnings}
    # Only ENABLED sources warn; REVIEW_REQUIRED sources are already blocked by status.
    assert ids == {"oracles-elixir-match-data", "riot-data-dragon", "lol-esports-schedule"}
    oe = next(warning for warning in warnings if warning["source_id"] == OE)
    assert oe == {
        "id": "POLICY_REVIEW_EXPIRING",
        "severity": "WARNING",
        "source_id": OE,
        "policy_reviewed_at": "2026-11-03T14:05:00+00:00",
        "review_interval_days": 30,
        "expires_at": EXPIRES_AT,
        "days_remaining": 7.0,
        "collection_blocked": False,
        "action": "HUMAN_POLICY_REVIEW_REQUIRED",
    }


def test_expiry_boundary_matches_policy_gate() -> None:
    registry = _registry()
    gate = PolicyGate(registry)

    at_expiry = _at("2026-12-03T14:05:00Z")
    last_moment = next(
        w for w in policy_review_warnings(registry, at_expiry) if w["source_id"] == OE
    )
    assert last_moment["id"] == "POLICY_REVIEW_EXPIRING"
    assert last_moment["collection_blocked"] is False
    assert gate.evaluate(OE, "FETCH_PUBLISHED_CSV", at_expiry).allowed is True

    after = _at("2026-12-04T00:00:00Z")
    expired = next(w for w in policy_review_warnings(registry, after) if w["source_id"] == OE)
    assert expired["id"] == "POLICY_REVIEW_EXPIRED"
    assert expired["collection_blocked"] is True
    assert expired["days_remaining"] < 0
    # The warning does not relax the fail-closed gate.
    decision = gate.evaluate(OE, "FETCH_PUBLISHED_CSV", after)
    assert decision.allowed is False
    assert decision.reason_code == "POLICY_REVIEW_EXPIRED"


def test_warnings_reject_naive_time_and_nonpositive_window() -> None:
    with pytest.raises(ValueError, match="timezone-aware"):
        policy_review_warnings(_registry(), datetime(2026, 11, 30))
    with pytest.raises(ValueError, match="positive"):
        policy_review_warnings(_registry(), _at("2026-11-30T00:00:00Z"), warning_days=0)
    assert policy_review_warnings(None, _at("2026-11-30T00:00:00Z")) == []


def test_health_reports_carry_warnings_without_changing_health_status() -> None:
    now = _at("2026-11-30T00:00:00Z")

    without = assess_oe_feed_health(None, None, None, None, checked_at=now)
    with_registry = assess_oe_feed_health(
        None, None, None, None, checked_at=now, source_registry=_registry()
    )
    assert without["policy_review_warnings"] == []
    assert with_registry["policy_review_warnings"]
    assert with_registry["failed_checks"] == without["failed_checks"]
    assert with_registry["status"] == without["status"]
    assert with_registry["next_action"] == without["next_action"]

    watchdog = assess_publication_watchdog(
        None, None, None, None, None, None, None, checked_at=now, source_registry=_registry()
    )
    assert {w["expires_at"] for w in watchdog["policy_review_warnings"]} == {EXPIRES_AT}


def test_check_oe_feed_health_cli_emits_policy_review_warnings(tmp_path) -> None:
    registry_path = tmp_path / "registry.json"
    registry_path.write_text(json.dumps(_raw_registry()), encoding="utf-8")
    run_dir = tmp_path / "runs"
    feed_dir = tmp_path / "feed"
    run_dir.mkdir()
    feed_dir.mkdir()
    output = tmp_path / "health.json"

    exit_code = main(
        [
            "check-oe-feed-health",
            "--run-dir",
            str(run_dir),
            "--feed-dir",
            str(feed_dir),
            "--now",
            "2026-11-30T00:00:00Z",
            "--registry",
            str(registry_path),
            "--output",
            str(output),
        ]
    )

    assert exit_code == 2  # artifacts are missing; warnings never decide the exit code
    report = json.loads(output.read_text(encoding="utf-8"))
    oe = next(w for w in report["policy_review_warnings"] if w["source_id"] == OE)
    assert oe["id"] == "POLICY_REVIEW_EXPIRING"
    assert oe["expires_at"] == EXPIRES_AT

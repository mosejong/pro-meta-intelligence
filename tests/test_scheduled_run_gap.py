from datetime import UTC, datetime, timedelta

import pytest

from ops.oe_publication_change import HEARTBEAT_INTERVAL, should_publish
from pro_meta_intelligence.publishing.health import (
    OE_PUBLICATION_HEARTBEAT_HOURS,
    assess_publication_watchdog,
    assess_scheduled_run,
)

NOW = datetime(2026, 12, 4, 12, 0, tzinfo=UTC)


def _collection_status(
    started_at: datetime | None,
    *,
    state: str = "CURRENT",
    reason_code: str = "NONE",
    acquisition_status: str = "DOWNLOADED",
) -> dict:
    started = started_at.isoformat() if started_at else None
    finished = (started_at + timedelta(minutes=5)).isoformat() if started_at else None
    return {
        "schema_version": "1",
        "artifact_type": "oe-collection-status",
        "updated_at": finished,
        "state": state,
        "reason_code": reason_code,
        "last_attempt": {
            "started_at": started,
            "finished_at": finished,
            "job_status": "SUCCEEDED",
            "exit_code": 0,
            "network_request_performed": acquisition_status == "DOWNLOADED",
        },
        "source": {
            "source_id": "oracles-elixir-match-data",
            "acquisition_status": acquisition_status,
            "last_verified_at": started,
            "next_attempt_at": None,
        },
        "publication": {
            "result_status": "PUBLISHED",
            "head_accepted": True,
            "history_status": "HISTORY_NOT_READY",
        },
        "automation": {
            "retry_mode": "AUTOMATIC_POLICY_GATED",
            "operator_action_required": False,
        },
        "boundary": "Collection availability only.",
    }


def test_heartbeat_constant_matches_publication_skip_policy() -> None:
    assert timedelta(hours=OE_PUBLICATION_HEARTBEAT_HOURS) == HEARTBEAT_INTERVAL


def test_recent_attempt_is_on_schedule_even_with_hosted_cron_delay() -> None:
    report = assess_scheduled_run(_collection_status(NOW - timedelta(hours=5, minutes=30)), NOW)

    assert report["status"] == "ON_SCHEDULE"
    assert report["reason_code"] == "NONE"
    assert report["unpublished_scheduled_slots"] == 0
    assert report["on_schedule_within_hours"] == 6
    assert report["gap_suspected_after_hours"] == 18


@pytest.mark.parametrize(
    ("state", "reason_code", "acquisition_status"),
    [
        ("CURRENT", "NONE", "REUSED_DAILY_CACHE"),
        ("SOURCE_DELAYED", "PROVIDER_QUOTA_OR_HTML_RESPONSE", "REUSED_CACHE_AFTER_SOURCE_ERROR"),
        (
            "SOURCE_DELAYED",
            "POLICY_INTERVAL_ACTIVE_AFTER_SOURCE_ERROR",
            "REUSED_CACHE_DURING_SOURCE_BACKOFF",
        ),
    ],
)
def test_three_hourly_runs_with_skipped_publication_are_not_reported_as_missed(
    state: str, reason_code: str, acquisition_status: str
) -> None:
    # Repeated identical results (healthy, provider error, or policy interval) only refresh run
    # timestamps, so ops/oe_publication_change.py keeps the previously published status until the
    # 12-hour heartbeat. Replay that policy over several heartbeats and check that the public
    # status never reads as a missed run while the scheduler is actually running.
    def status(started_at: datetime) -> dict:
        value = _collection_status(
            started_at,
            state=state,
            reason_code=reason_code,
            acquisition_status=acquisition_status,
        )
        value["source"]["last_verified_at"] = "2026-12-01T00:00:00+00:00"
        return value

    start = NOW - timedelta(hours=90)
    published = status(start)
    published_count = 0
    for run in range(1, 31):
        run_started = start + timedelta(hours=3 * run)
        publish, _ = should_publish(
            published, status(run_started), run_started + timedelta(minutes=5)
        )
        if publish:
            published = status(run_started)
            published_count += 1
        # Check right before the next scheduled run, plus an hour of hosted cron delay.
        report = assess_scheduled_run(published, run_started + timedelta(hours=4))
        assert report["status"] in {"ON_SCHEDULE", "UNCONFIRMED"}, (run, report)
        assert report["reason_code"] != "SCHEDULED_RUN_OR_PUBLICATION_MISSING"
    # The replay really exercised skipped publications, not one publish per run.
    assert 0 < published_count < 30


def test_gap_hidden_by_publication_skip_is_unconfirmed() -> None:
    report = assess_scheduled_run(_collection_status(NOW - timedelta(hours=11)), NOW)

    assert report["status"] == "UNCONFIRMED"
    assert report["reason_code"] == "RUN_NOT_VISIBLE_IN_PUBLIC_STATUS"
    assert report["action"] == "KEEP_MONITORING"
    assert report["unpublished_scheduled_slots"] is None


def test_gap_beyond_heartbeat_is_suspected_not_asserted_as_missed_runs() -> None:
    # 12-02~12-04 pattern: about one public OE attempt a day instead of eight.
    report = assess_scheduled_run(_collection_status(NOW - timedelta(hours=24)), NOW)

    assert report["status"] == "SCHEDULE_GAP_SUSPECTED"
    assert report["reason_code"] == "SCHEDULED_RUN_OR_PUBLICATION_MISSING"
    assert report["action"] == "INSPECT_SCHEDULER_AND_PUBLICATION_RUNS"
    assert report["hours_since_last_attempt"] == 24
    # Scheduled slots since the 12-hour heartbeat with no published status: (24 - 12) // 3.
    assert report["unpublished_scheduled_slots"] == 4
    assert "minimum_missed_runs" not in report
    assert report["last_attempt_at"] == (NOW - timedelta(hours=24)).isoformat()


def test_collection_running_but_delivery_failing_is_not_called_a_missed_run() -> None:
    # Collection keeps running every 3 hours and should_publish() asks to publish at the
    # heartbeat, but the build/commit/deploy step fails, so the served status never changes.
    served = _collection_status(NOW - timedelta(hours=24))
    served["source"]["last_verified_at"] = "2026-12-01T00:00:00+00:00"
    publish_requested = False
    for run in range(1, 9):
        run_started = NOW - timedelta(hours=24) + timedelta(hours=3 * run)
        candidate = _collection_status(run_started)
        candidate["source"]["last_verified_at"] = served["source"]["last_verified_at"]
        publish, _ = should_publish(served, candidate, run_started + timedelta(minutes=5))
        publish_requested = publish_requested or publish
        # Delivery fails: `served` is intentionally left unchanged.

    report = assess_scheduled_run(served, NOW)

    assert publish_requested is True
    assert report["status"] == "SCHEDULE_GAP_SUSPECTED"
    assert report["reason_code"] == "SCHEDULED_RUN_OR_PUBLICATION_MISSING"
    assert "PUBLICATION" in report["action"]
    assert report["status"] != "SCHEDULE_MISSED"


def test_stopped_scheduler_turns_from_unconfirmed_to_suspected_gap() -> None:
    status = _collection_status(NOW - timedelta(hours=18))

    assert assess_scheduled_run(status, NOW)["status"] == "UNCONFIRMED"
    assert (
        assess_scheduled_run(status, NOW + timedelta(minutes=1))["status"]
        == "SCHEDULE_GAP_SUSPECTED"
    )


@pytest.mark.parametrize(
    ("state", "reason_code", "acquisition_status"),
    [
        ("SOURCE_DELAYED", "PROVIDER_QUOTA_OR_HTML_RESPONSE", "REUSED_CACHE_AFTER_SOURCE_ERROR"),
        (
            "SOURCE_DELAYED",
            "POLICY_INTERVAL_ACTIVE_AFTER_SOURCE_ERROR",
            "REUSED_CACHE_DURING_SOURCE_BACKOFF",
        ),
    ],
)
def test_source_outage_and_policy_block_are_not_counted_as_missed_runs(
    state: str, reason_code: str, acquisition_status: str
) -> None:
    on_time = assess_scheduled_run(
        _collection_status(
            NOW - timedelta(hours=1),
            state=state,
            reason_code=reason_code,
            acquisition_status=acquisition_status,
        ),
        NOW,
    )
    missed = assess_scheduled_run(
        _collection_status(
            NOW - timedelta(hours=20),
            state=state,
            reason_code=reason_code,
            acquisition_status=acquisition_status,
        ),
        NOW,
    )

    assert on_time["status"] == "ON_SCHEDULE"
    assert on_time["collection_reason_code"] == reason_code
    # A schedule gap keeps a code distinct from the source/policy reason it sits beside.
    assert missed["reason_code"] == "SCHEDULED_RUN_OR_PUBLICATION_MISSING"
    assert missed["collection_reason_code"] == reason_code
    assert missed["reason_code"] != missed["collection_reason_code"]


@pytest.mark.parametrize(
    "collection_status",
    [None, {"last_attempt": {}}, _collection_status(NOW + timedelta(hours=1))],
)
def test_missing_or_future_attempt_time_is_unknown(collection_status) -> None:
    report = assess_scheduled_run(collection_status, NOW)

    assert report["status"] == "UNKNOWN"
    assert report["reason_code"] == "LAST_ATTEMPT_UNKNOWN"
    assert report["unpublished_scheduled_slots"] is None


def test_finished_at_is_used_when_started_at_is_missing() -> None:
    status = _collection_status(NOW - timedelta(hours=20))
    status["last_attempt"]["started_at"] = None

    report = assess_scheduled_run(status, NOW)

    assert report["last_attempt_at"] == (NOW - timedelta(hours=19, minutes=55)).isoformat()
    assert report["status"] == "SCHEDULE_GAP_SUSPECTED"


def test_rejects_naive_time_and_invalid_interval() -> None:
    with pytest.raises(ValueError):
        assess_scheduled_run(None, datetime(2026, 12, 4))
    with pytest.raises(ValueError):
        assess_scheduled_run(None, NOW, expected_interval_hours=0)
    with pytest.raises(ValueError):
        assess_scheduled_run(None, NOW, grace_intervals=0.5)
    with pytest.raises(ValueError):
        assess_scheduled_run(None, NOW, publication_heartbeat_hours=-1)


def test_watchdog_reports_schedule_gap_without_changing_health_or_next_action() -> None:
    def watchdog(started_at: datetime) -> dict:
        return assess_publication_watchdog(
            None, None, None, None, None, None, _collection_status(started_at), checked_at=NOW
        )

    on_time = watchdog(NOW - timedelta(hours=1))
    missed = watchdog(NOW - timedelta(hours=20))

    assert on_time["scheduled_run"]["status"] == "ON_SCHEDULE"
    assert missed["scheduled_run"]["status"] == "SCHEDULE_GAP_SUSPECTED"
    assert missed["scheduled_run"]["reason_code"] == "SCHEDULED_RUN_OR_PUBLICATION_MISSING"
    assert missed["healthy"] == on_time["healthy"]
    assert missed["failed_checks"] == on_time["failed_checks"]
    assert missed["next_action"] == on_time["next_action"]

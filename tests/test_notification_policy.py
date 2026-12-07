from copy import deepcopy

import pytest

from pro_meta_intelligence.operations.notifications import (
    is_repeated_combined_incident,
    is_repeated_incident,
    is_source_delay_only,
)


def test_repeated_incident_ignores_age_and_retry_guidance_but_detects_changed_checks() -> None:
    previous = (
        "- Status: UNHEALTHY\n- Failed checks: RADAR_PUBLICATION_FRESHNESS\n"
        "- Next action: RUN_OE_SYNC_NOW\n- Radar age (hours): 143.356\n"
    )
    report = {
        "status": "UNHEALTHY",
        "healthy": False,
        "failed_checks": ["RADAR_PUBLICATION_FRESHNESS"],
        "next_action": "WAIT_FOR_SOURCE_RETRY_WINDOW",
    }
    assert is_repeated_incident(report, previous)
    assert not is_repeated_incident(report, "")
    assert not is_repeated_incident(report, previous.replace("UNHEALTHY", "ENDPOINT_FETCH_FAILED"))
    report["failed_checks"].append("SCHEDULE_PUBLICATION_FRESHNESS")
    assert not is_repeated_incident(report, previous)
    assert is_repeated_incident(
        report,
        "- Status: UNHEALTHY\n"
        "- Failed checks: SCHEDULE_PUBLICATION_FRESHNESS, RADAR_PUBLICATION_FRESHNESS\n",
    )


@pytest.mark.parametrize("failed", [None, [], "RADAR_PUBLICATION_FRESHNESS", [None]])
def test_missing_or_malformed_assessment_never_suppresses_notification(failed) -> None:
    report = {"status": "UNHEALTHY", "healthy": False, "failed_checks": failed}
    assert not is_repeated_incident(report, "- Status: UNHEALTHY\n- Failed checks: \n")


@pytest.mark.parametrize(
    "acquisition", ["REUSED_CACHE_AFTER_SOURCE_ERROR", "REUSED_CACHE_DURING_SOURCE_BACKOFF"]
)
def test_collector_defers_only_accepted_source_delay_to_public_watchdog(acquisition) -> None:
    sync = {
        "status": "SUCCEEDED",
        "exit_code": 0,
        "result": {"status": "PUBLISHED", "source_acquisition": {"status": acquisition}},
    }
    health = {
        "status": "UNHEALTHY",
        "healthy": False,
        "failed_checks": ["SOURCE_SNAPSHOT_FRESHNESS"],
    }
    collection = {"state": "SOURCE_DELAYED"}
    assert is_source_delay_only(sync, health, collection)
    for changed in (
        {**sync, "status": "FAILED"},
        {**sync, "exit_code": 2},
        {**sync, "result": None},
        {**sync, "result": {"status": "REJECTED_READINESS"}},
    ):
        assert not is_source_delay_only(changed, health, collection)
    for changed in (
        {},
        {**health, "failed_checks": ["LAST_JOB_SUCCEEDED"]},
        {**health, "failed_checks": ["SOURCE_SNAPSHOT_FRESHNESS", "PUBLIC_FEED_READY"]},
    ):
        assert not is_source_delay_only(sync, changed, collection)
    for state in ("PUBLICATION_REJECTED", "SOURCE_UNAVAILABLE", "RUN_FAILED"):
        assert not is_source_delay_only(sync, health, {"state": state})
    downloaded = deepcopy(sync)
    downloaded["result"]["source_acquisition"]["status"] = "DOWNLOADED"
    assert not is_source_delay_only(downloaded, health, collection)


FEED_FAILED = {
    "status": "UNHEALTHY",
    "healthy": False,
    "failed_checks": ["RADAR_PUBLICATION_FRESHNESS"],
}
FEED_OK = {"status": "HEALTHY", "healthy": True, "failed_checks": []}
BODY_FEED_FAILED = "- Status: UNHEALTHY\n- Failed checks: RADAR_PUBLICATION_FRESHNESS\n"
BODY_FEED_OK = "- Status: HEALTHY\n- Failed checks: \n"


def test_combined_incident_repeats_only_when_feed_and_room_are_both_unchanged() -> None:
    same_room = BODY_FEED_FAILED + "- Friend room failed checks: none\n"
    assert is_repeated_combined_incident(FEED_FAILED, "none", same_room)
    # The feed incident persists but the room newly fails: must alert.
    assert not is_repeated_combined_incident(FEED_FAILED, "HEALTH, CORS_PREFLIGHT_SITE", same_room)
    both = BODY_FEED_FAILED + "- Friend room failed checks: CORS_PREFLIGHT_SITE, HEALTH\n"
    assert is_repeated_combined_incident(FEED_FAILED, "HEALTH, CORS_PREFLIGHT_SITE", both)
    # Room check set changed, or room recovered while the feed still fails: not a repeat.
    assert not is_repeated_combined_incident(FEED_FAILED, "HEALTH", both)
    assert not is_repeated_combined_incident(FEED_FAILED, "none", both)
    # Feed changed with the same room state: not a repeat.
    changed = dict(FEED_FAILED, failed_checks=["SCHEDULE_PUBLICATION_FRESHNESS"])
    assert not is_repeated_combined_incident(changed, "HEALTH, CORS_PREFLIGHT_SITE", both)


def test_room_only_incident_and_unknown_feed() -> None:
    room_only = BODY_FEED_OK + "- Friend room failed checks: HEALTH\n"
    assert is_repeated_combined_incident(FEED_OK, "HEALTH", room_only)
    assert not is_repeated_combined_incident(FEED_OK, "ROOM_CHECK_NOT_RUN", room_only)
    # The feed newly fails while the room failure persists: must alert.
    assert not is_repeated_combined_incident(FEED_FAILED, "HEALTH", room_only)
    # A healthy feed and room never form an incident to suppress.
    assert not is_repeated_combined_incident(FEED_OK, "none", BODY_FEED_OK)
    # No feed report (download failed) is never suppressed.
    assert not is_repeated_combined_incident(None, "HEALTH", room_only)
    # An older incident body without a room line counts as "none".
    assert is_repeated_combined_incident(FEED_FAILED, "none", BODY_FEED_FAILED)
    assert not is_repeated_combined_incident(FEED_FAILED, "HEALTH", BODY_FEED_FAILED)
    # Ambiguous bodies never suppress.
    twice = room_only + "- Friend room failed checks: HEALTH\n"
    assert not is_repeated_combined_incident(FEED_OK, "HEALTH", twice)

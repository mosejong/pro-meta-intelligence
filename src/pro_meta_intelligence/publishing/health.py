"""Operational health assessment for the unattended Oracle's Elixir feed."""

from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta
from typing import Any

from pro_meta_intelligence.creator import CreatorBriefBuilder
from pro_meta_intelligence.sources.registry import SourceRegistry, SourceStatus
from pro_meta_intelligence.temporal import parse_datetime

POLICY_REVIEW_WARNING_DAYS = 7
# The hosted OE publication cron fires every 3 hours; two intervals absorb hosted cron delay.
OE_SCHEDULE_INTERVAL_HOURS = 3
SCHEDULE_GRACE_INTERVALS = 2
# Must match ops/oe_publication_change.py HEARTBEAT_INTERVAL: a run whose collection status only
# refreshed timestamps is not republished until 12 hours after the last published status, so the
# public last attempt can lag the real last run by up to this long.
OE_PUBLICATION_HEARTBEAT_HOURS = 12


def assess_scheduled_run(
    collection_status: dict[str, Any] | None,
    now: datetime,
    *,
    expected_interval_hours: float = OE_SCHEDULE_INTERVAL_HOURS,
    grace_intervals: float = SCHEDULE_GRACE_INTERVALS,
    publication_heartbeat_hours: float = OE_PUBLICATION_HEARTBEAT_HOURS,
) -> dict[str, Any]:
    """Tell a suspected scheduled-run gap apart from a source outage or a policy block.

    Uses only the last attempt timestamp in the public collection status. A run that started on
    time but met a provider error or a policy interval still counts as on schedule: its own
    ``reason_code`` explains that outcome.

    The public status is not republished for timestamp-only changes until the heartbeat is due,
    so a stale public attempt does not prove a missed run by itself:

    - age <= grace (6h): ``ON_SCHEDULE``.
    - grace < age <= heartbeat + grace (18h): ``UNCONFIRMED`` /
      ``RUN_NOT_VISIBLE_IN_PUBLIC_STATUS``; runs may have happened with publication skipped,
      so nothing is asserted.
    - age > heartbeat + grace: ``SCHEDULE_GAP_SUSPECTED`` /
      ``SCHEDULED_RUN_OR_PUBLICATION_MISSING``. A run after the heartbeat came due should have
      republished the status, so either scheduled runs did not start or their build, commit, or
      deploy step failed. The public status alone cannot tell which, so the action asks to inspect
      both the scheduler and the publication runs; no missed-run count is asserted, only the
      number of scheduled slots since the heartbeat that left no published status.

    This report never changes health status, never triggers a collection, and never relaxes
    source request limits.
    """

    if now.tzinfo is None or now.utcoffset() is None:
        raise ValueError("now must be timezone-aware")
    if expected_interval_hours <= 0 or grace_intervals < 1 or publication_heartbeat_hours < 0:
        raise ValueError("invalid scheduled-run interval")
    grace_hours = expected_interval_hours * grace_intervals
    threshold_hours = publication_heartbeat_hours + grace_hours
    attempt = (
        collection_status.get("last_attempt") if isinstance(collection_status, dict) else None
    )
    collection_reason = (
        collection_status.get("reason_code") if isinstance(collection_status, dict) else None
    )
    last_attempt_at: datetime | None = None
    if isinstance(attempt, dict):
        for key in ("started_at", "finished_at"):
            value = attempt.get(key)
            if _is_timestamp(value):
                last_attempt_at = parse_datetime(value)
                break
    age_hours = (
        round((now - last_attempt_at).total_seconds() / 3600, 3)
        if last_attempt_at is not None
        else None
    )
    if age_hours is None or age_hours < 0:
        status, reason_code, action = (
            "UNKNOWN",
            "LAST_ATTEMPT_UNKNOWN",
            "RESTORE_COLLECTION_STATUS",
        )
        unpublished_slots = None
    elif age_hours > threshold_hours:
        status, reason_code, action = (
            "SCHEDULE_GAP_SUSPECTED",
            "SCHEDULED_RUN_OR_PUBLICATION_MISSING",
            "INSPECT_SCHEDULER_AND_PUBLICATION_RUNS",
        )
        # Scheduled slots after the heartbeat came due that left no published status. These are
        # not proven missed runs: collection may have run while build or deploy failed.
        unpublished_slots = max(
            1, int((age_hours - publication_heartbeat_hours) // expected_interval_hours)
        )
    elif age_hours > grace_hours:
        status, reason_code, action = (
            "UNCONFIRMED",
            "RUN_NOT_VISIBLE_IN_PUBLIC_STATUS",
            "KEEP_MONITORING",
        )
        unpublished_slots = None
    else:
        status, reason_code, action = "ON_SCHEDULE", "NONE", "NONE"
        unpublished_slots = 0
    return {
        "id": "OE_SCHEDULED_RUN",
        "severity": "WARNING",
        "status": status,
        "reason_code": reason_code,
        "last_attempt_at": last_attempt_at.isoformat() if last_attempt_at else None,
        "hours_since_last_attempt": age_hours,
        "expected_interval_hours": expected_interval_hours,
        "on_schedule_within_hours": grace_hours,
        "publication_heartbeat_hours": publication_heartbeat_hours,
        "gap_suspected_after_hours": threshold_hours,
        "unpublished_scheduled_slots": unpublished_slots,
        "collection_reason_code": collection_reason if isinstance(collection_reason, str) else None,
        "action": action,
        "boundary": (
            "Scheduler cadence only; source outages and policy intervals are reported by the "
            "collection reason_code and do not count as missed runs. Timestamp-only runs are "
            "published only on heartbeat, and a failed build or deploy also leaves the public "
            "status stale, so a gap never proves a missed run on its own."
        ),
    }


def policy_review_warnings(
    registry: SourceRegistry | None,
    now: datetime,
    *,
    warning_days: float = POLICY_REVIEW_WARNING_DAYS,
) -> list[dict[str, Any]]:
    """Warn before an ENABLED source's policy review lapses.

    Warnings never change health status and never relax the PolicyGate: once the review interval
    has passed, collection is still refused (POLICY_REVIEW_EXPIRED / POLICY_BLOCKED). The warning
    only gives an operator lead time to re-review the source policy by hand.
    """

    if now.tzinfo is None or now.utcoffset() is None:
        raise ValueError("now must be timezone-aware")
    if warning_days <= 0:
        raise ValueError("warning_days must be positive")
    if registry is None:
        return []
    window = timedelta(days=warning_days)
    warnings: list[dict[str, Any]] = []
    for registration in registry.registrations():
        if registration.status is not SourceStatus.ENABLED:
            continue
        expires_at = registration.policy_review_expires_at
        remaining = expires_at - now
        if remaining > window:
            continue
        expired = not registration.is_review_current(now)
        warnings.append(
            {
                "id": "POLICY_REVIEW_EXPIRED" if expired else "POLICY_REVIEW_EXPIRING",
                "severity": "WARNING",
                "source_id": registration.source_id,
                "policy_reviewed_at": registration.policy_reviewed_at.isoformat(),
                "review_interval_days": registration.review_interval_days,
                "expires_at": expires_at.isoformat(),
                "days_remaining": round(remaining.total_seconds() / 86400, 3),
                "collection_blocked": expired,
                "action": "HUMAN_POLICY_REVIEW_REQUIRED",
            }
        )
    return warnings


def assess_oe_feed_health(
    latest_job: dict[str, Any] | None,
    current_feed: dict[str, Any] | None,
    history_status: dict[str, Any] | None,
    decision_outcomes: dict[str, Any] | None,
    *,
    checked_at: datetime | None = None,
    maximum_job_age_hours: float = 30,
    maximum_source_age_hours: float = 50,
    source_registry: SourceRegistry | None = None,
) -> dict[str, Any]:
    """Return a public-safe, scheduler-friendly health report.

    An incomplete history benchmark is an expected collection phase, not an outage. Only broken,
    rejected, missing, or stale operational artifacts fail the health check.
    """

    now = checked_at or datetime.now(UTC)
    if now.tzinfo is None or now.utcoffset() is None:
        raise ValueError("checked_at must be timezone-aware")
    if maximum_job_age_hours <= 0 or maximum_source_age_hours <= 0:
        raise ValueError("maximum ages must be positive")

    checks = [
        _job_result_check(latest_job),
        _freshness_check(
            "JOB_FRESHNESS",
            latest_job.get("finished_at") if isinstance(latest_job, dict) else None,
            now,
            maximum_job_age_hours,
        ),
        _publication_check(current_feed),
        _history_artifact_check(history_status),
        _decision_outcomes_artifact_check(decision_outcomes),
        _history_outcomes_pair_check(history_status, decision_outcomes),
        _public_boundary_check(current_feed, history_status, decision_outcomes),
        _freshness_check(
            "SOURCE_SNAPSHOT_FRESHNESS",
            history_status.get("as_of") if isinstance(history_status, dict) else None,
            now,
            maximum_source_age_hours,
        ),
    ]
    failed = [check["id"] for check in checks if not check["passed"]]
    benchmark_ready = bool(
        isinstance(history_status, dict) and history_status.get("benchmark_ready") is True
    )
    healthy = not failed
    return {
        "schema_version": "1",
        "artifact_type": "oe-feed-health",
        "checked_at": now.isoformat(),
        "status": "HEALTHY" if healthy else "UNHEALTHY",
        "healthy": healthy,
        "phase": "BENCHMARK_READY" if benchmark_ready else "COLLECTING_HISTORY",
        "checks": checks,
        "failed_checks": failed,
        "policy_review_warnings": policy_review_warnings(source_registry, now),
        "next_action": _next_action(failed, history_status, latest_job, now),
        "summary": {
            "last_job_status": latest_job.get("status") if isinstance(latest_job, dict) else None,
            "patch_id": current_feed.get("patch_id") if isinstance(current_feed, dict) else None,
            "history_status": history_status.get("status")
            if isinstance(history_status, dict)
            else None,
            "history_next_action": history_status.get("next_action")
            if isinstance(history_status, dict)
            else None,
            "decision_outcomes_status": decision_outcomes.get("status")
            if isinstance(decision_outcomes, dict)
            else None,
        },
        "boundary": (
            "Operational freshness and publication health only; not evidence of predictive quality."
        ),
    }


def assess_publication_watchdog(
    current_feed: dict[str, Any] | None,
    creator_feed: dict[str, Any] | None,
    history_status: dict[str, Any] | None,
    decision_outcomes: dict[str, Any] | None,
    schedule_feed: dict[str, Any] | None,
    ai_validation: dict[str, Any] | None,
    collection_status: dict[str, Any] | None = None,
    *,
    checked_at: datetime | None = None,
    maximum_radar_age_hours: float = 50,
    maximum_schedule_age_hours: float = 30,
    source_registry: SourceRegistry | None = None,
) -> dict[str, Any]:
    """Assess only public artifacts so a hosted runner can detect a stalled publisher.

    The local feed health command remains authoritative for the collector process and its private
    audit record. This watchdog deliberately checks the independently served publication surface:
    paired Radar/Creator heads, history metadata, official schedule, freshness, and public-data
    boundaries. An incomplete historical benchmark is still an expected collection state.
    """

    now = checked_at or datetime.now(UTC)
    if now.tzinfo is None or now.utcoffset() is None:
        raise ValueError("checked_at must be timezone-aware")
    if maximum_radar_age_hours <= 0 or maximum_schedule_age_hours <= 0:
        raise ValueError("maximum ages must be positive")

    checks = [
        _publication_check(current_feed),
        _creator_publication_check(creator_feed, current_feed),
        _paired_publication_check(current_feed, creator_feed),
        _history_artifact_check(history_status),
        _history_publication_pair_check(current_feed, history_status),
        _decision_outcomes_artifact_check(decision_outcomes),
        _history_outcomes_pair_check(history_status, decision_outcomes),
        _schedule_publication_check(schedule_feed),
        _ai_validation_artifact_check(ai_validation),
        _collection_status_artifact_check(collection_status),
        _freshness_check(
            "RADAR_PUBLICATION_FRESHNESS",
            current_feed.get("cutoff") if isinstance(current_feed, dict) else None,
            now,
            maximum_radar_age_hours,
        ),
        _freshness_check(
            "SCHEDULE_PUBLICATION_FRESHNESS",
            schedule_feed.get("retrieved_at") if isinstance(schedule_feed, dict) else None,
            now,
            maximum_schedule_age_hours,
        ),
        _public_artifact_boundary_check(
            {
                "radar": current_feed,
                "creator": creator_feed,
                "history": history_status,
                "decision_outcomes": decision_outcomes,
                "schedule": schedule_feed,
                "ai_validation": ai_validation,
                "collection_status": collection_status,
            }
        ),
    ]
    failed = [check["id"] for check in checks if not check["passed"]]
    benchmark_ready = bool(
        isinstance(history_status, dict) and history_status.get("benchmark_ready") is True
    )
    healthy = not failed
    return {
        "schema_version": "1",
        "artifact_type": "public-publication-watchdog",
        "checked_at": now.isoformat(),
        "status": "HEALTHY" if healthy else "UNHEALTHY",
        "healthy": healthy,
        "phase": "BENCHMARK_READY" if benchmark_ready else "COLLECTING_HISTORY",
        "checks": checks,
        "failed_checks": failed,
        "policy_review_warnings": policy_review_warnings(source_registry, now),
        "scheduled_run": assess_scheduled_run(collection_status, now),
        "next_action": _public_watchdog_next_action(failed, collection_status, now),
        "summary": {
            "patch_id": current_feed.get("patch_id") if isinstance(current_feed, dict) else None,
            "radar_cutoff": current_feed.get("cutoff") if isinstance(current_feed, dict) else None,
            "history_status": history_status.get("status")
            if isinstance(history_status, dict)
            else None,
            "decision_outcomes_status": decision_outcomes.get("status")
            if isinstance(decision_outcomes, dict)
            else None,
            "schedule_retrieved_at": schedule_feed.get("retrieved_at")
            if isinstance(schedule_feed, dict)
            else None,
            "ai_validation_status": ai_validation.get("status")
            if isinstance(ai_validation, dict)
            else None,
            "collection_state": collection_status.get("state")
            if isinstance(collection_status, dict)
            else None,
        },
        "boundary": (
            "Public endpoint availability, pairing, and freshness only; not evidence of predictive "
            "quality or collector-process health."
        ),
    }


def _job_result_check(latest_job: dict[str, Any] | None) -> dict[str, Any]:
    status = latest_job.get("status") if isinstance(latest_job, dict) else None
    exit_code = latest_job.get("exit_code") if isinstance(latest_job, dict) else None
    passed = status == "SUCCEEDED" and exit_code == 0
    return _check(
        "LAST_JOB_SUCCEEDED",
        passed,
        {"status": status, "exit_code": exit_code},
        "status=SUCCEEDED and exit_code=0",
    )


def _publication_check(current_feed: dict[str, Any] | None) -> dict[str, Any]:
    readiness = (
        current_feed.get("publication_readiness") if isinstance(current_feed, dict) else None
    )
    ready = readiness.get("ready_for_radar") if isinstance(readiness, dict) else None
    fixture_only = current_feed.get("fixture_only") if isinstance(current_feed, dict) else None
    schema_version = current_feed.get("schema_version") if isinstance(current_feed, dict) else None
    patch_id = current_feed.get("patch_id") if isinstance(current_feed, dict) else None
    entries = current_feed.get("entries") if isinstance(current_feed, dict) else None
    passed = (
        schema_version == "1"
        and fixture_only is False
        and ready is True
        and isinstance(patch_id, str)
        and bool(patch_id)
        and isinstance(entries, list)
        and bool(entries)
    )
    return _check(
        "PUBLIC_FEED_READY",
        passed,
        {
            "schema_version": schema_version,
            "fixture_only": fixture_only,
            "ready_for_radar": ready,
            "patch_id": patch_id,
            "entry_count": len(entries) if isinstance(entries, list) else 0,
        },
        "schema_version=1, fixture_only=false, ready_for_radar=true, nonempty patch and entries",
    )


def _creator_publication_check(
    creator_feed: dict[str, Any] | None,
    current_feed: dict[str, Any] | None = None,
) -> dict[str, Any]:
    schema_version = creator_feed.get("schema_version") if isinstance(creator_feed, dict) else None
    mode = creator_feed.get("mode") if isinstance(creator_feed, dict) else None
    publication_ready = (
        creator_feed.get("publication_ready") if isinstance(creator_feed, dict) else None
    )
    human_review_required = (
        creator_feed.get("human_review_required") if isinstance(creator_feed, dict) else None
    )
    source_snapshot = (
        creator_feed.get("source_snapshot") if isinstance(creator_feed, dict) else None
    )
    topics = creator_feed.get("topic_candidates") if isinstance(creator_feed, dict) else None
    header_ok = (
        schema_version == "1"
        and mode == "CREATOR"
        and publication_ready is False
        and human_review_required is True
        and isinstance(source_snapshot, dict)
        and isinstance(topics, list)
    )
    if header_ok and topics:
        creator_state = "TOPICS_AVAILABLE"
    elif header_ok and _is_confirmed_empty_creator(creator_feed, current_feed):
        creator_state = "EMPTY_CONFIRMED"
    else:
        creator_state = "NOT_READY"
    return _check(
        "CREATOR_FEED_READY",
        creator_state != "NOT_READY",
        {
            "schema_version": schema_version,
            "mode": mode,
            "publication_ready": publication_ready,
            "human_review_required": human_review_required,
            "topic_count": len(topics) if isinstance(topics, list) else 0,
            "creator_state": creator_state,
        },
        (
            "schema_version=1, mode=CREATOR, publication_ready=false, "
            "human_review_required=true, source snapshot, and nonempty topics; or empty topics "
            "exactly matching CreatorBriefBuilder output for a paired Radar whose entries all "
            "have boolean eligible_for_review=false"
        ),
    )


def _is_confirmed_empty_creator(
    creator_feed: dict[str, Any] | None,
    current_feed: dict[str, Any] | None,
) -> bool:
    """Accept an empty Creator feed only when it is the builder's legitimate no-candidate output.

    The paired Radar must be versioned, non-fixture, and carry hashed source versions; every entry
    must state ``eligible_for_review`` as an explicit boolean ``False``; and rebuilding the brief
    from that Radar must reproduce the published Creator payload exactly, including the
    ``NO_ELIGIBLE_CANDIDATES`` warning and source snapshot. Anything else stays unhealthy.
    """

    if not isinstance(creator_feed, dict) or not isinstance(current_feed, dict):
        return False
    if current_feed.get("schema_version") != "1" or current_feed.get("fixture_only") is not False:
        return False
    for key in ("patch_id", "cutoff"):
        value = current_feed.get(key)
        if not isinstance(value, str) or not value:
            return False
    entries = current_feed.get("entries")
    if not isinstance(entries, list):
        return False
    for entry in entries:
        if not isinstance(entry, dict) or not isinstance(entry.get("metrics"), dict):
            return False
        if entry.get("eligible_for_review") is not False:
            return False
    evidence_index = current_feed.get("evidence_index")
    source_versions = (
        evidence_index.get("source_versions") if isinstance(evidence_index, dict) else None
    )
    if not isinstance(source_versions, list) or not source_versions:
        return False
    for version in source_versions:
        if not isinstance(version, dict):
            return False
        content_hash = version.get("content_hash")
        if not isinstance(content_hash, str) or not re.fullmatch(
            r"sha256:[0-9a-f]{64}", content_hash
        ):
            return False
    warnings = creator_feed.get("warnings")
    if not isinstance(warnings, list) or "NO_ELIGIBLE_CANDIDATES" not in warnings:
        return False
    try:
        expected = CreatorBriefBuilder().build(current_feed).to_dict()
    except (KeyError, TypeError, ValueError):
        return False
    return expected.get("topic_candidates") == [] and expected == creator_feed


def _paired_publication_check(
    current_feed: dict[str, Any] | None,
    creator_feed: dict[str, Any] | None,
) -> dict[str, Any]:
    source = creator_feed.get("source_snapshot") if isinstance(creator_feed, dict) else None
    radar_patch = current_feed.get("patch_id") if isinstance(current_feed, dict) else None
    radar_cutoff = current_feed.get("cutoff") if isinstance(current_feed, dict) else None
    creator_patch = source.get("patch_id") if isinstance(source, dict) else None
    creator_cutoff = source.get("cutoff") if isinstance(source, dict) else None
    creator_fixture = source.get("fixture_only") if isinstance(source, dict) else None
    passed = (
        isinstance(radar_patch, str)
        and bool(radar_patch)
        and isinstance(radar_cutoff, str)
        and bool(radar_cutoff)
        and radar_patch == creator_patch
        and radar_cutoff == creator_cutoff
        and creator_fixture is False
    )
    return _check(
        "RADAR_CREATOR_PAIRED",
        passed,
        {
            "radar_patch_id": radar_patch,
            "creator_patch_id": creator_patch,
            "radar_cutoff": radar_cutoff,
            "creator_cutoff": creator_cutoff,
            "creator_fixture_only": creator_fixture,
        },
        "exact matching non-fixture Radar and Creator patch/cutoff",
    )


def _history_publication_pair_check(
    current_feed: dict[str, Any] | None,
    history_status: dict[str, Any] | None,
) -> dict[str, Any]:
    radar_cutoff = current_feed.get("cutoff") if isinstance(current_feed, dict) else None
    history_as_of = history_status.get("as_of") if isinstance(history_status, dict) else None
    passed = isinstance(radar_cutoff, str) and bool(radar_cutoff) and radar_cutoff == history_as_of
    return _check(
        "RADAR_HISTORY_PAIRED",
        passed,
        {"radar_cutoff": radar_cutoff, "history_as_of": history_as_of},
        "exact matching Radar cutoff and history as_of",
    )


def _schedule_publication_check(schedule_feed: dict[str, Any] | None) -> dict[str, Any]:
    schema_version = (
        schedule_feed.get("schema_version") if isinstance(schedule_feed, dict) else None
    )
    artifact_type = schedule_feed.get("artifact_type") if isinstance(schedule_feed, dict) else None
    source_id = schedule_feed.get("source_id") if isinstance(schedule_feed, dict) else None
    events = schedule_feed.get("events") if isinstance(schedule_feed, dict) else None
    content_hash = schedule_feed.get("content_hash") if isinstance(schedule_feed, dict) else None
    passed = (
        schema_version == "1"
        and artifact_type == "pro-schedule-snapshot"
        and source_id == "lol-esports-schedule"
        and isinstance(events, list)
        and isinstance(content_hash, str)
        and bool(re.fullmatch(r"sha256:[0-9a-f]{64}", content_hash))
    )
    return _check(
        "SCHEDULE_FEED_READY",
        passed,
        {
            "schema_version": schema_version,
            "artifact_type": artifact_type,
            "source_id": source_id,
            "event_count": len(events) if isinstance(events, list) else 0,
            "content_hash_valid": isinstance(content_hash, str)
            and bool(re.fullmatch(r"sha256:[0-9a-f]{64}", content_hash)),
        },
        "versioned official schedule snapshot with events list and SHA-256 content hash",
    )


def _ai_validation_artifact_check(ai_validation: dict[str, Any] | None) -> dict[str, Any]:
    expected_gate_ids = {
        "PAIRED_HOLDOUT_SAMPLE",
        "REPRESENTATIVE_HOLDOUT",
        "ZERO_CRITICAL_ERRORS",
        "CLAIM_ACCURACY_NONINFERIOR",
        "EVIDENCE_ACCURACY_NONINFERIOR",
        "BOUNDARY_RETENTION",
        "HUMAN_TIME_SAVED",
        "SYSTEM_VERSION_PINNED",
    }
    if not isinstance(ai_validation, dict):
        return _check(
            "AI_VALIDATION_STATUS_VALID",
            False,
            {"present": False},
            "public-safe, fail-closed AI validation status",
        )
    gates = ai_validation.get("gates")
    gate_ids = (
        {gate.get("id") for gate in gates if isinstance(gate, dict)}
        if isinstance(gates, list)
        else set()
    )
    gates_valid = (
        isinstance(gates, list)
        and len(gates) == len(expected_gate_ids)
        and gate_ids == expected_gate_ids
        and all(
            isinstance(gate, dict)
            and isinstance(gate.get("passed"), bool)
            and "observed" in gate
            and "required" in gate
            for gate in gates
        )
    )
    gates_by_id = (
        {
            gate["id"]: gate
            for gate in gates
            if isinstance(gate, dict) and isinstance(gate.get("id"), str)
        }
        if isinstance(gates, list)
        else {}
    )
    status = ai_validation.get("status")
    enabled = ai_validation.get("ai_features_enabled")
    task_type = ai_validation.get("task_type")
    case_count = ai_validation.get("paired_holdout_case_count")
    policy = ai_validation.get("policy")
    minimum_cases = policy.get("minimum_paired_holdout_cases") if isinstance(policy, dict) else None
    sample_gate = gates_by_id.get("PAIRED_HOLDOUT_SAMPLE")
    sample_consistent = (
        type(case_count) is int
        and case_count >= 0
        and type(minimum_cases) is int
        and minimum_cases > 0
        and isinstance(sample_gate, dict)
        and sample_gate.get("observed") == case_count
        and isinstance(sample_gate.get("required"), dict)
        and sample_gate["required"].get("minimum") == minimum_cases
        and sample_gate.get("passed") is (case_count >= minimum_cases)
    )
    representative_gate = gates_by_id.get("REPRESENTATIVE_HOLDOUT")
    minimum_coverage = policy.get("minimum_stratum_coverage") if isinstance(policy, dict) else None
    representative_observed = (
        representative_gate.get("observed") if isinstance(representative_gate, dict) else None
    )
    representative_consistent = (
        minimum_coverage == 1.0
        and isinstance(representative_observed, dict)
        and type(representative_observed.get("coverage")) in (int, float)
        and 0 <= representative_observed["coverage"] <= 1
        and type(representative_observed.get("covered_strata")) is int
        and 0 <= representative_observed["covered_strata"] <= 30
        and representative_observed.get("required_strata") == 30
        and type(representative_observed.get("duplicate_count")) is int
        and representative_observed["duplicate_count"] >= 0
        and type(representative_observed.get("unknown_count")) is int
        and representative_observed["unknown_count"] >= 0
        and isinstance(representative_gate.get("required"), dict)
        and representative_gate["required"].get("minimum_coverage") == minimum_coverage
        and representative_gate.get("passed")
        is (
            representative_observed["coverage"] >= minimum_coverage
            and (minimum_coverage == 0 or representative_observed["unknown_count"] == 0)
        )
    )
    failed_gates = ai_validation.get("failed_gates")
    expected_failed_gates = (
        [gate["id"] for gate in gates if isinstance(gate, dict) and gate.get("passed") is False]
        if isinstance(gates, list)
        else []
    )
    failure_list_consistent = failed_gates == expected_failed_gates
    lifecycle_valid = (
        (
            status == "VALIDATED"
            and enabled is True
            and gates_valid
            and sample_consistent
            and all(gate["passed"] for gate in gates)
        )
        or (
            status == "NOT_VALIDATED"
            and enabled is False
            and gates_valid
            and sample_consistent
            and sample_gate["passed"] is False
            and any(not gate["passed"] for gate in gates)
        )
        or (
            status == "REJECTED"
            and enabled is False
            and gates_valid
            and sample_consistent
            and sample_gate["passed"] is True
            and any(not gate["passed"] for gate in gates)
        )
    )
    dataset_fingerprint = ai_validation.get("dataset_fingerprint")
    system_fingerprint = ai_validation.get("system_fingerprint")
    fingerprints_valid = (
        isinstance(dataset_fingerprint, str)
        and bool(re.fullmatch(r"sha256:[0-9a-f]{64}", dataset_fingerprint))
        and (
            system_fingerprint is None
            or isinstance(system_fingerprint, str)
            and bool(re.fullmatch(r"sha256:[0-9a-f]{64}", system_fingerprint))
        )
        and (status != "VALIDATED" or system_fingerprint is not None)
    )
    passed = (
        ai_validation.get("schema_version") == "1"
        and ai_validation.get("artifact_type") == "ai-human-validation-status"
        and ai_validation.get("evaluation_mode") == "PAIRED_HUMAN_HOLDOUT"
        and task_type in {"EVIDENCE_LOCKED_BRIEF", "PLAYER_TENDENCY_QA"}
        and type(ai_validation.get("paired_holdout_case_count")) is int
        and ai_validation["paired_holdout_case_count"] >= 0
        and failure_list_consistent
        and representative_consistent
        and lifecycle_valid
        and fingerprints_valid
    )
    return _check(
        "AI_VALIDATION_STATUS_VALID",
        passed,
        {
            "status": status,
            "task_type": task_type,
            "ai_features_enabled": enabled,
            "paired_holdout_case_count": case_count,
            "gate_count": len(gates) if isinstance(gates, list) else 0,
            "failure_list_consistent": failure_list_consistent,
        },
        "paired human holdout status that enables AI only when every release gate passes",
    )


def _collection_status_artifact_check(
    collection_status: dict[str, Any] | None,
) -> dict[str, Any]:
    if not isinstance(collection_status, dict):
        return _check(
            "COLLECTION_STATUS_VALID",
            False,
            {"present": False},
            "public-safe collection state with timestamps and automatic retry policy",
        )
    attempt = collection_status.get("last_attempt")
    source = collection_status.get("source")
    publication = collection_status.get("publication")
    automation = collection_status.get("automation")
    state = collection_status.get("state")
    allowed_states = {
        "CURRENT",
        "SOURCE_DELAYED",
        "SOURCE_UNAVAILABLE",
        "PUBLICATION_REJECTED",
        "RUN_FAILED",
        "UNKNOWN",
    }
    allowed_reason_codes = {
        "NONE",
        "PROVIDER_QUOTA_OR_HTML_RESPONSE",
        "PROVIDER_SCHEMA_REJECTED",
        "PROVIDER_REQUEST_FAILED",
        "POLICY_INTERVAL_ACTIVE_AFTER_SOURCE_ERROR",
        "READINESS_GATE_REJECTED",
        "COLLECTOR_JOB_FAILED",
        "UNKNOWN_RESULT",
    }
    timestamp_values = [
        collection_status.get("updated_at"),
        attempt.get("started_at") if isinstance(attempt, dict) else None,
        attempt.get("finished_at") if isinstance(attempt, dict) else None,
    ]
    timestamps_valid = all(_is_timestamp(value) for value in timestamp_values)
    last_verified_at = source.get("last_verified_at") if isinstance(source, dict) else None
    last_verified_at_valid = last_verified_at is None or _is_timestamp(last_verified_at)
    next_attempt_at = source.get("next_attempt_at") if isinstance(source, dict) else None
    next_attempt_at_valid = next_attempt_at is None or _is_timestamp(next_attempt_at)
    passed = (
        collection_status.get("schema_version") == "1"
        and collection_status.get("artifact_type") == "oe-collection-status"
        and state in allowed_states
        and collection_status.get("reason_code") in allowed_reason_codes
        and timestamps_valid
        and last_verified_at_valid
        and next_attempt_at_valid
        and isinstance(attempt, dict)
        and isinstance(attempt.get("job_status"), str)
        and (attempt.get("exit_code") is None or type(attempt.get("exit_code")) is int)
        and isinstance(attempt.get("network_request_performed"), bool)
        and isinstance(source, dict)
        and isinstance(source.get("source_id"), str)
        and isinstance(source.get("acquisition_status"), str)
        and isinstance(publication, dict)
        and isinstance(publication.get("result_status"), str)
        and isinstance(publication.get("head_accepted"), bool)
        and isinstance(automation, dict)
        and automation.get("retry_mode") == "AUTOMATIC_POLICY_GATED"
        and isinstance(automation.get("operator_action_required"), bool)
    )
    return _check(
        "COLLECTION_STATUS_VALID",
        passed,
        {
            "state": state,
            "reason_code": collection_status.get("reason_code"),
            "last_verified_at": last_verified_at if last_verified_at_valid else None,
            "next_attempt_at": next_attempt_at if next_attempt_at_valid else None,
            "timestamps_valid": (
                timestamps_valid and last_verified_at_valid and next_attempt_at_valid
            ),
        },
        "versioned collection state with bounded codes, valid timestamps, and retry policy",
    )


def _history_artifact_check(history_status: dict[str, Any] | None) -> dict[str, Any]:
    artifact_type = (
        history_status.get("artifact_type") if isinstance(history_status, dict) else None
    )
    schema_version = (
        history_status.get("schema_version") if isinstance(history_status, dict) else None
    )
    gates = history_status.get("gates") if isinstance(history_status, dict) else None
    gate_ids = (
        {gate.get("id") for gate in gates if isinstance(gate, dict)}
        if isinstance(gates, list)
        else set()
    )
    passed = (
        schema_version == "1"
        and artifact_type == "oe-history-status"
        and isinstance(history_status.get("history_ready"), bool)
        and isinstance(history_status.get("benchmark_ready"), bool)
        and isinstance(gates, list)
        and len(gates) == 4
        and all(_is_history_gate(gate) for gate in gates)
        and gate_ids == {"RETRIEVALS", "UNIQUE_STATES", "COLLECTION_SPAN", "MATURED_CUTOFFS"}
    )
    return _check(
        "HISTORY_STATUS_VALID",
        passed,
        {
            "schema_version": schema_version,
            "artifact_type": artifact_type,
            "gate_count": len(gates) if isinstance(gates, list) else 0,
        },
        "schema_version=1, artifact_type=oe-history-status, and four valid named gates",
    )


def _decision_outcomes_artifact_check(
    decision_outcomes: dict[str, Any] | None,
) -> dict[str, Any]:
    artifact_type = (
        decision_outcomes.get("artifact_type") if isinstance(decision_outcomes, dict) else None
    )
    schema_version = (
        decision_outcomes.get("schema_version") if isinstance(decision_outcomes, dict) else None
    )
    status = decision_outcomes.get("status") if isinstance(decision_outcomes, dict) else None
    benchmark_ready = (
        decision_outcomes.get("benchmark_ready") if isinstance(decision_outcomes, dict) else None
    )
    evaluations = (
        decision_outcomes.get("evaluations") if isinstance(decision_outcomes, dict) else None
    )
    summary = decision_outcomes.get("summary") if isinstance(decision_outcomes, dict) else None
    summary_fields = (
        "evaluated_cutoff_count",
        "selected_candidate_count",
        "hit_count",
        "false_alert_count",
        "missed_adoption_count",
    )
    summary_valid = isinstance(summary, dict) and all(
        type(summary.get(field)) is int and summary[field] >= 0 for field in summary_fields
    )
    evaluations_valid = isinstance(evaluations, list) and all(
        _is_decision_outcome_evaluation(item) for item in evaluations
    )
    expected_summary = _decision_outcomes_summary(evaluations) if evaluations_valid else None
    summary_consistent = (
        summary_valid
        and expected_summary is not None
        and all(summary[field] == expected_summary[field] for field in summary_fields)
    )
    lifecycle_valid = (
        benchmark_ready is False
        and status in {"HISTORY_NOT_READY", "NO_EVALUABLE_CUTOFFS"}
        and evaluations == []
    ) or (
        benchmark_ready is True
        and status == "COMPLETE"
        and isinstance(evaluations, list)
        and bool(evaluations)
    )
    passed = (
        schema_version == "1"
        and artifact_type == "team-decision-outcomes"
        and isinstance(decision_outcomes.get("as_of"), str)
        and bool(decision_outcomes["as_of"])
        and isinstance(benchmark_ready, bool)
        and summary_consistent
        and evaluations_valid
        and lifecycle_valid
    )
    return _check(
        "DECISION_OUTCOMES_VALID",
        passed,
        {
            "schema_version": schema_version,
            "artifact_type": artifact_type,
            "status": status,
            "benchmark_ready": benchmark_ready,
            "evaluation_count": len(evaluations) if isinstance(evaluations, list) else 0,
        },
        "versioned decision outcomes with a valid history lifecycle, summary, and evaluations",
    )


def _history_outcomes_pair_check(
    history_status: dict[str, Any] | None,
    decision_outcomes: dict[str, Any] | None,
) -> dict[str, Any]:
    history_as_of = history_status.get("as_of") if isinstance(history_status, dict) else None
    outcomes_as_of = decision_outcomes.get("as_of") if isinstance(decision_outcomes, dict) else None
    history_ready = (
        history_status.get("benchmark_ready") if isinstance(history_status, dict) else None
    )
    outcomes_ready = (
        decision_outcomes.get("benchmark_ready") if isinstance(decision_outcomes, dict) else None
    )
    passed = (
        isinstance(history_as_of, str)
        and bool(history_as_of)
        and history_as_of == outcomes_as_of
        and isinstance(history_ready, bool)
        and history_ready == outcomes_ready
    )
    return _check(
        "HISTORY_OUTCOMES_PAIRED",
        passed,
        {
            "history_as_of": history_as_of,
            "outcomes_as_of": outcomes_as_of,
            "history_benchmark_ready": history_ready,
            "outcomes_benchmark_ready": outcomes_ready,
        },
        "exact matching history/outcomes as_of and benchmark_ready",
    )


def _public_boundary_check(
    current_feed: dict[str, Any] | None,
    history_status: dict[str, Any] | None,
    decision_outcomes: dict[str, Any] | None,
) -> dict[str, Any]:
    blocked_paths: list[str] = []
    for root_name, artifact in (
        ("current", current_feed),
        ("history", history_status),
        ("decision_outcomes", decision_outcomes),
    ):
        if isinstance(artifact, dict):
            for field_path, value in _string_leaves(artifact, root_name):
                if _BLOCKED_PUBLIC_VALUE.search(value):
                    blocked_paths.append(field_path)
    return _check(
        "PUBLIC_BOUNDARY_SAFE",
        not blocked_paths,
        {"blocked_field_count": len(blocked_paths), "blocked_field_paths": blocked_paths[:10]},
        "no local path, provider CSV path, or product-login branding",
    )


def _public_artifact_boundary_check(
    artifacts: dict[str, dict[str, Any] | None],
) -> dict[str, Any]:
    blocked_paths: list[str] = []
    for root_name, artifact in artifacts.items():
        if not isinstance(artifact, dict):
            continue
        for field_path, value in _string_leaves(artifact, root_name):
            if _BLOCKED_PUBLIC_VALUE.search(value):
                blocked_paths.append(field_path)
    return _check(
        "PUBLIC_BOUNDARY_SAFE",
        not blocked_paths,
        {"blocked_field_count": len(blocked_paths), "blocked_field_paths": blocked_paths[:10]},
        "no local path, provider CSV path, or product-login branding in any public artifact",
    )


def _string_leaves(value: object, path: str):
    if isinstance(value, str):
        yield path, value
    elif isinstance(value, dict):
        for key, child in value.items():
            yield from _string_leaves(child, f"{path}.{key}")
    elif isinstance(value, list):
        for index, child in enumerate(value):
            yield from _string_leaves(child, f"{path}[{index}]")


_BLOCKED_PUBLIC_VALUE = re.compile(
    r"(?:(?<![A-Za-z])[A-Za-z]:[\\/]|file://|\.csv(?:\b|$)|chatgpt|openai|"
    r"gpt\s*(?:login|로그인)|sign in)",
    re.IGNORECASE,
)


def _is_history_gate(value: object) -> bool:
    if not isinstance(value, dict):
        return False
    return (
        isinstance(value.get("id"), str)
        and type(value.get("current")) in (int, float)
        and type(value.get("required")) in (int, float)
        and isinstance(value.get("unit"), str)
        and isinstance(value.get("passed"), bool)
    )


def _is_decision_outcome_evaluation(value: object) -> bool:
    if not isinstance(value, dict):
        return False
    if not all(
        isinstance(value.get(field), str) and bool(value[field])
        for field in ("evaluation_id", "cutoff", "outcome_end", "patch_id")
    ):
        return False
    selected = value.get("selected_candidates")
    missed = value.get("missed_adoptions")
    source_versions = value.get("source_versions")
    if not isinstance(selected, list) or not isinstance(missed, list):
        return False
    if not isinstance(source_versions, list) or not all(
        isinstance(item, dict)
        and isinstance(item.get("source_id"), str)
        and isinstance(item.get("content_hash"), str)
        and bool(re.fullmatch(r"sha256:[0-9a-f]{64}", item["content_hash"]))
        for item in source_versions
    ):
        return False
    return all(_is_selected_outcome(item) for item in selected) and all(
        _is_adoption_outcome(item) for item in missed
    )


def _is_selected_outcome(value: object) -> bool:
    return (
        isinstance(value, dict)
        and isinstance(value.get("champion_id"), str)
        and isinstance(value.get("role"), str)
        and value.get("outcome") in {"HIT", "FALSE_ALERT"}
    )


def _is_adoption_outcome(value: object) -> bool:
    return (
        isinstance(value, dict)
        and isinstance(value.get("champion_id"), str)
        and isinstance(value.get("role"), str)
    )


def _decision_outcomes_summary(evaluations: list[object]) -> dict[str, int]:
    selected = [
        candidate
        for evaluation in evaluations
        if isinstance(evaluation, dict)
        for candidate in evaluation.get("selected_candidates", [])
        if isinstance(candidate, dict)
    ]
    return {
        "evaluated_cutoff_count": len(evaluations),
        "selected_candidate_count": len(selected),
        "hit_count": sum(candidate.get("outcome") == "HIT" for candidate in selected),
        "false_alert_count": sum(
            candidate.get("outcome") == "FALSE_ALERT" for candidate in selected
        ),
        "missed_adoption_count": sum(
            len(evaluation.get("missed_adoptions", []))
            for evaluation in evaluations
            if isinstance(evaluation, dict)
        ),
    }


def _freshness_check(
    check_id: str,
    timestamp: object,
    now: datetime,
    maximum_age_hours: float,
) -> dict[str, Any]:
    age_hours: float | None = None
    parsed: datetime | None = None
    if isinstance(timestamp, str):
        try:
            parsed = parse_datetime(timestamp)
            age_hours = round((now - parsed).total_seconds() / 3600, 3)
        except (TypeError, ValueError):
            pass
    passed = age_hours is not None and 0 <= age_hours <= maximum_age_hours
    return _check(
        check_id,
        passed,
        {"timestamp": parsed.isoformat() if parsed else None, "age_hours": age_hours},
        {"maximum_age_hours": maximum_age_hours},
    )


def _is_timestamp(value: object) -> bool:
    if not isinstance(value, str) or not value:
        return False
    try:
        parse_datetime(value)
    except (TypeError, ValueError):
        return False
    return True


def _check(check_id: str, passed: bool, observed: object, required: object) -> dict[str, Any]:
    return {
        "id": check_id,
        "passed": passed,
        "severity": "CRITICAL",
        "observed": observed,
        "required": required,
    }


def _next_action(
    failed: list[str],
    history_status: dict[str, Any] | None,
    latest_job: dict[str, Any] | None,
    now: datetime,
) -> str:
    # Only a fresh successful job with no other broken artifacts can justify
    # waiting. Stale evidence continues to fail health during this interval.
    if failed == ["SOURCE_SNAPSHOT_FRESHNESS"] and isinstance(latest_job, dict):
        result = latest_job.get("result")
        acquisition = result.get("source_acquisition") if isinstance(result, dict) else None
        if isinstance(acquisition, dict):
            retry_at = acquisition.get("next_attempt_at")
            if (
                acquisition.get("status") == "REUSED_CACHE_DURING_SOURCE_BACKOFF"
                and result.get("network_collection_performed") is False
                and _is_timestamp(retry_at)
                and parse_datetime(retry_at) > now
            ):
                return "WAIT_FOR_SOURCE_RETRY_WINDOW"
    if "LAST_JOB_SUCCEEDED" in failed:
        return "INSPECT_LAST_JOB"
    if "JOB_FRESHNESS" in failed or "SOURCE_SNAPSHOT_FRESHNESS" in failed:
        return "RUN_SYNC_NOW"
    if "PUBLIC_BOUNDARY_SAFE" in failed:
        return "HALT_PUBLICATION"
    if "PUBLIC_FEED_READY" in failed:
        return "RESTORE_PUBLIC_FEED"
    if "HISTORY_STATUS_VALID" in failed:
        return "REBUILD_HISTORY_STATUS"
    if "DECISION_OUTCOMES_VALID" in failed:
        return "REBUILD_DECISION_OUTCOMES"
    if "HISTORY_OUTCOMES_PAIRED" in failed:
        return "RESTORE_PAIRED_DECISION_OUTCOMES"
    if isinstance(history_status, dict) and isinstance(history_status.get("next_action"), str):
        return history_status["next_action"]
    return "KEEP_DAILY_COLLECTION"


def _public_watchdog_next_action(
    failed: list[str], collection_status: dict[str, Any] | None, now: datetime
) -> str:
    if "PUBLIC_BOUNDARY_SAFE" in failed:
        return "HALT_PUBLICATION"
    if "COLLECTION_STATUS_VALID" in failed:
        return "RESTORE_COLLECTION_STATUS"
    if "PUBLIC_FEED_READY" in failed:
        return "RESTORE_RADAR_FEED"
    if "CREATOR_FEED_READY" in failed or "RADAR_CREATOR_PAIRED" in failed:
        return "RESTORE_PAIRED_CREATOR_FEED"
    if "HISTORY_STATUS_VALID" in failed or "RADAR_HISTORY_PAIRED" in failed:
        return "REBUILD_HISTORY_STATUS"
    if "DECISION_OUTCOMES_VALID" in failed:
        return "REBUILD_DECISION_OUTCOMES"
    if "HISTORY_OUTCOMES_PAIRED" in failed:
        return "RESTORE_PAIRED_DECISION_OUTCOMES"
    if "SCHEDULE_FEED_READY" in failed:
        return "RESTORE_SCHEDULE_FEED"
    if "AI_VALIDATION_STATUS_VALID" in failed:
        return "RESTORE_FAIL_CLOSED_AI_STATUS"
    if "RADAR_PUBLICATION_FRESHNESS" in failed:
        source = collection_status.get("source", {}) if collection_status else {}
        next_attempt = source.get("next_attempt_at")
        if (
            collection_status
            and collection_status.get("state") == "SOURCE_DELAYED"
            and _is_timestamp(next_attempt)
            and parse_datetime(next_attempt) > now
        ):
            # Stale evidence still fails health; only the safe operational action changes.
            if "SCHEDULE_PUBLICATION_FRESHNESS" in failed:
                return "RUN_SCHEDULE_REFRESH_NOW"
            return "WAIT_FOR_SOURCE_RETRY_WINDOW"
        return "RUN_OE_SYNC_NOW"
    if "SCHEDULE_PUBLICATION_FRESHNESS" in failed:
        return "RUN_SCHEDULE_REFRESH_NOW"
    return "KEEP_MONITORING"

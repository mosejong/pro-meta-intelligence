"""Keep operational health separate from repeated Actions email notifications."""

from __future__ import annotations

import argparse
import json
from pathlib import Path


def is_repeated_incident(report: dict, previous_body: str) -> bool:
    """Suppress only a complete unhealthy assessment already in an open incident."""

    failed = report.get("failed_checks")
    if (
        report.get("status") != "UNHEALTHY"
        or report.get("healthy") is not False
        or not isinstance(failed, list)
        or not failed
        or not all(isinstance(item, str) and item for item in failed)
    ):
        return False
    lines = previous_body.splitlines()
    statuses = [line.removeprefix("- Status: ") for line in lines if line.startswith("- Status: ")]
    checks = [
        line.removeprefix("- Failed checks: ")
        for line in lines
        if line.startswith("- Failed checks: ")
    ]
    return (
        statuses == ["UNHEALTHY"] and len(checks) == 1 and set(checks[0].split(", ")) == set(failed)
    )


ROOM_PREFIX = "- Friend room failed checks: "


def _room_checks(text: str) -> set[str]:
    return set() if text in ("", "none") else set(text.split(", "))


def is_repeated_combined_incident(feed: dict | None, room_failed: str, previous_body: str) -> bool:
    """Suppress only when BOTH the feed assessment and the friend-room failed checks are unchanged.

    `feed` is the publication health report (None when it could not be produced: never suppressed).
    `room_failed` is "none" for a healthy or unconfigured room server, otherwise its failed
    check IDs joined by ", " (or a single state such as ROOM_CHECK_NOT_RUN). An older
    incident body without a room line counts as "none".
    """

    lines = previous_body.splitlines()
    rooms = [line.removeprefix(ROOM_PREFIX) for line in lines if line.startswith(ROOM_PREFIX)]
    if len(rooms) > 1:
        return False
    if _room_checks(rooms[0] if rooms else "none") != _room_checks(room_failed):
        return False
    if feed is None:
        return False
    if feed.get("status") == "UNHEALTHY":
        return is_repeated_incident(feed, previous_body)
    # Healthy feed: a room-only incident repeats only if the open incident also had a healthy feed.
    statuses = [line.removeprefix("- Status: ") for line in lines if line.startswith("- Status: ")]
    checks = [
        line.removeprefix("- Failed checks: ")
        for line in lines
        if line.startswith("- Failed checks: ")
    ]
    return (
        feed.get("status") == "HEALTHY"
        and feed.get("healthy") is True
        and statuses == ["HEALTHY"]
        and checks == [""]
        and bool(_room_checks(room_failed))
    )


def is_source_delay_only(sync: dict, health: dict, collection: dict) -> bool:
    """The public watchdog owns source-freshness alerts after an accepted cache publish."""

    result = sync.get("result", {})
    if not isinstance(result, dict):
        return False
    acquisition = result.get("source_acquisition", {})
    return (
        sync.get("status") == "SUCCEEDED"
        and type(sync.get("exit_code")) is int
        and sync["exit_code"] == 0
        and result.get("status") == "PUBLISHED"
        and isinstance(acquisition, dict)
        and acquisition.get("status")
        in {"REUSED_CACHE_AFTER_SOURCE_ERROR", "REUSED_CACHE_DURING_SOURCE_BACKOFF"}
        and health.get("status") == "UNHEALTHY"
        and health.get("healthy") is False
        and health.get("failed_checks") == ["SOURCE_SNAPSHOT_FRESHNESS"]
        and collection.get("state") == "SOURCE_DELAYED"
    )


def _read_report(path: str) -> dict:
    value = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError("notification policy requires a JSON object")
    return value


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    watchdog = commands.add_parser("watchdog")
    watchdog.add_argument("report")
    watchdog.add_argument("previous_body")
    combined = commands.add_parser("watchdog-combined")
    combined.add_argument("previous_body")
    combined.add_argument(
        "--feed", help="publication health report (omit when it was not produced)"
    )
    combined.add_argument("--room-failed", required=True)
    collector = commands.add_parser("collector")
    collector.add_argument("sync")
    collector.add_argument("health")
    collector.add_argument("collection")
    args = parser.parse_args()
    if args.command == "watchdog-combined":
        quiet = is_repeated_combined_incident(
            _read_report(args.feed) if args.feed else None,
            args.room_failed,
            Path(args.previous_body).read_text(encoding="utf-8"),
        )
    elif args.command == "watchdog":
        quiet = is_repeated_incident(
            _read_report(args.report), Path(args.previous_body).read_text(encoding="utf-8")
        )
    else:
        quiet = is_source_delay_only(
            _read_report(args.sync), _read_report(args.health), _read_report(args.collection)
        )
    print("true" if quiet else "false")


if __name__ == "__main__":
    main()

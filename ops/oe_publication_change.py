"""Decide whether a hosted OE run changed the public collection status enough to publish.

A run that only refreshed run timestamps (same state, reason, source and publication
fields) is not committed or redeployed, except as a periodic heartbeat so the site's
36-hour collection-status age check keeps proving that automation is alive.
"""

from __future__ import annotations

import argparse
import copy
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

# Fields that change on every run even when nothing meaningful happened.
VOLATILE_FIELDS = (("updated_at",), ("last_attempt", "started_at"), ("last_attempt", "finished_at"))
# Well inside the web app's 36-hour COLLECTION_STATUS_MAX_AGE_MS, even with missed schedules.
HEARTBEAT_INTERVAL = timedelta(hours=12)


def _without_volatile(status: dict[str, Any]) -> dict[str, Any]:
    stripped = copy.deepcopy(status)
    for path in VOLATILE_FIELDS:
        parent: Any = stripped
        for key in path[:-1]:
            parent = parent.get(key) if isinstance(parent, dict) else None
        if isinstance(parent, dict):
            parent.pop(path[-1], None)
    return stripped


def _parse(value: Any) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else None


def should_publish(
    previous: dict[str, Any] | None,
    current: dict[str, Any] | None,
    now: datetime,
) -> tuple[bool, str]:
    if not isinstance(previous, dict) or not isinstance(current, dict):
        return True, "STATUS_ADDED_OR_UNREADABLE"
    if _without_volatile(previous) != _without_volatile(current):
        return True, "STATUS_CHANGED"
    published_at = _parse(previous.get("updated_at"))
    if published_at is None or now - published_at >= HEARTBEAT_INTERVAL:
        return True, "HEARTBEAT_DUE"
    return False, "TIMESTAMPS_ONLY"


def _load(path: Path) -> dict[str, Any] | None:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return value if isinstance(value, dict) else None


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--previous", type=Path, required=True)
    parser.add_argument("--current", type=Path, required=True)
    args = parser.parse_args(argv)
    publish, reason = should_publish(_load(args.previous), _load(args.current), datetime.now(UTC))
    print(f"{'true' if publish else 'false'} {reason}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

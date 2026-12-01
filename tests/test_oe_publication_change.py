from datetime import UTC, datetime, timedelta
from pathlib import Path

from ops.oe_publication_change import HEARTBEAT_INTERVAL, main, should_publish

ROOT = Path(__file__).resolve().parents[1]
NOW = datetime(2026, 12, 2, 12, 0, tzinfo=UTC)


def _status(updated_at: datetime, **overrides):
    stamp = updated_at.isoformat()
    status = {
        "state": "SOURCE_DELAYED",
        "reason_code": "POLICY_INTERVAL_ACTIVE_AFTER_SOURCE_ERROR",
        "updated_at": stamp,
        "last_attempt": {
            "started_at": stamp,
            "finished_at": stamp,
            "job_status": "SUCCEEDED",
            "network_request_performed": False,
        },
        "source": {"next_attempt_at": "2026-12-02T09:51:03+00:00"},
    }
    status.update(overrides)
    return status


def test_timestamp_only_change_is_skipped_until_heartbeat_is_due():
    previous = _status(NOW - timedelta(hours=3))
    assert should_publish(previous, _status(NOW), NOW) == (False, "TIMESTAMPS_ONLY")
    stale = _status(NOW - HEARTBEAT_INTERVAL)
    assert should_publish(stale, _status(NOW), NOW) == (True, "HEARTBEAT_DUE")


def test_state_failure_or_network_change_is_always_published():
    previous = _status(NOW - timedelta(hours=1))
    assert should_publish(previous, _status(NOW, state="RUN_FAILED"), NOW)[0]
    current = _status(NOW)
    current["last_attempt"]["network_request_performed"] = True
    assert should_publish(previous, current, NOW) == (True, "STATUS_CHANGED")


def test_missing_or_unreadable_previous_status_publishes(tmp_path, capsys):
    assert should_publish(None, _status(NOW), NOW)[0]
    current = tmp_path / "current.json"
    current.write_text("{}", encoding="utf-8")
    assert main(["--previous", str(tmp_path / "absent.json"), "--current", str(current)]) == 0
    assert capsys.readouterr().out.startswith("true ")


def test_workflow_gates_commit_and_scheduled_deploy_on_the_decision():
    workflow = (ROOT / ".github/workflows/hosted-oe-sync.yml").read_text(encoding="utf-8")
    assert "python ops/oe_publication_change.py" in workflow
    assert 'echo "published=true" >> "$GITHUB_OUTPUT"' in workflow
    deploy_gate = (
        "needs.sync.outputs.published == 'true' || github.event_name == 'workflow_dispatch'"
    )
    assert deploy_gate in workflow

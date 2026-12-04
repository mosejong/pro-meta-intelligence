"""웹 테스트(`npm --prefix web test`)를 pytest 자동 검수에 포함한다(LM11).

자동 검수 명령은 셸 연결(`&&` 등)을 쓸 수 없으므로, pytest가 웹 테스트를
하위 프로세스로 실행한다. 다음 경우에만 건너뛴다.

- 환경 변수 `CI`가 있음: CI는 웹 테스트를 따로 실행하므로 중복을 피한다.
- `web/node_modules`가 없음: 웹 의존성이 설치되지 않은 로컬 환경이다.

실행 대상 환경인데 `npm`을 찾지 못하면 검수 누락을 막기 위해 실패한다.
"""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path
from typing import Any, Callable, Mapping

import pytest

REPO_ROOT = Path(__file__).resolve().parents[1]
WEB_TIMEOUT_SECONDS = 900
TAIL_LINES = 80


def web_suite_skip_reason(env: Mapping[str, str], repo_root: Path) -> str | None:
    """웹 테스트를 건너뛸 이유를 돌려준다. 실행해야 하면 None."""
    if "CI" in env:
        return "환경 변수 CI가 있음: CI는 웹 테스트를 따로 실행한다"
    if not (repo_root / "web" / "node_modules").is_dir():
        return "web/node_modules 없음: 웹 의존성이 설치되지 않았다"
    return None


def output_tail(text: str, lines: int = TAIL_LINES) -> str:
    """출력의 끝부분 `lines`줄만 돌려준다."""
    return "\n".join(text.splitlines()[-lines:])


def run_web_suite(
    npm_path: str | None,
    repo_root: Path,
    runner: Callable[..., Any] = subprocess.run,
) -> str | None:
    """웹 테스트를 실행한다. 성공하면 None, 실패하면 실패 메시지를 돌려준다."""
    if not npm_path:
        return (
            "`web/node_modules`가 있는데 npm 실행 파일을 PATH에서 찾지 못했다. "
            "Node.js/npm 설치와 PATH 설정을 확인하라."
        )
    try:
        result = runner(
            [npm_path, "--prefix", "web", "test"],
            cwd=repo_root,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=WEB_TIMEOUT_SECONDS,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        partial = exc.output or ""
        if isinstance(partial, bytes):
            partial = partial.decode("utf-8", errors="replace")
        return (
            f"`npm --prefix web test`가 {WEB_TIMEOUT_SECONDS}초 안에 끝나지 않았다.\n"
            f"--- 출력 끝부분 ---\n{output_tail(partial)}"
        )
    if result.returncode != 0:
        return (
            f"`npm --prefix web test` 실패(종료 코드 {result.returncode}).\n"
            f"--- 출력 끝부분({TAIL_LINES}줄) ---\n{output_tail(result.stdout or '')}"
        )
    return None


# --- 건너뛰기 조건 ---


def test_skip_when_ci_env_present(tmp_path: Path) -> None:
    (tmp_path / "web" / "node_modules").mkdir(parents=True)
    reason = web_suite_skip_reason({"CI": "true"}, tmp_path)
    assert reason is not None and "CI" in reason


def test_skip_when_ci_env_empty_string(tmp_path: Path) -> None:
    (tmp_path / "web" / "node_modules").mkdir(parents=True)
    assert web_suite_skip_reason({"CI": ""}, tmp_path) is not None


def test_skip_when_node_modules_missing(tmp_path: Path) -> None:
    (tmp_path / "web").mkdir()
    reason = web_suite_skip_reason({}, tmp_path)
    assert reason is not None and "node_modules" in reason


def test_runs_when_all_conditions_met(tmp_path: Path) -> None:
    (tmp_path / "web" / "node_modules").mkdir(parents=True)
    assert web_suite_skip_reason({"PATH": "x"}, tmp_path) is None


# --- 실행·실패 처리(하위 프로세스는 가짜로 대체) ---


class _FakeResult:
    def __init__(self, returncode: int, stdout: str) -> None:
        self.returncode = returncode
        self.stdout = stdout


def test_npm_missing_is_failure_not_skip(tmp_path: Path) -> None:
    def runner(*_args: Any, **_kwargs: Any) -> Any:
        raise AssertionError("npm이 없으면 실행하지 않아야 한다")

    message = run_web_suite(None, tmp_path, runner)
    assert message is not None and "npm" in message


def test_runner_called_with_expected_command(tmp_path: Path) -> None:
    calls: list[tuple[Any, dict[str, Any]]] = []

    def runner(args: Any, **kwargs: Any) -> _FakeResult:
        calls.append((args, kwargs))
        return _FakeResult(0, "ok")

    assert run_web_suite("C:/node/npm.cmd", tmp_path, runner) is None
    assert len(calls) == 1
    args, kwargs = calls[0]
    assert args == ["C:/node/npm.cmd", "--prefix", "web", "test"]
    assert kwargs["cwd"] == tmp_path
    assert kwargs["timeout"] == WEB_TIMEOUT_SECONDS
    assert kwargs.get("shell", False) is False


def test_nonzero_exit_reports_output_tail(tmp_path: Path) -> None:
    output = "\n".join(f"line {i}" for i in range(200))

    def runner(*_args: Any, **_kwargs: Any) -> _FakeResult:
        return _FakeResult(1, output)

    message = run_web_suite("npm", tmp_path, runner)
    assert message is not None
    assert "종료 코드 1" in message
    assert "line 199" in message
    assert f"line {199 - TAIL_LINES + 1}" in message
    assert f"line {199 - TAIL_LINES}\n" not in message


def test_timeout_reports_partial_output(tmp_path: Path) -> None:
    def runner(*args: Any, **_kwargs: Any) -> Any:
        raise subprocess.TimeoutExpired(args[0], WEB_TIMEOUT_SECONDS, output=b"partial out")

    message = run_web_suite("npm", tmp_path, runner)
    assert message is not None
    assert str(WEB_TIMEOUT_SECONDS) in message
    assert "partial out" in message


def test_output_tail_keeps_last_lines() -> None:
    text = "\n".join(f"line {i}" for i in range(200))
    assert output_tail(text, 3) == "line 197\nline 198\nline 199"


# --- 실제 웹 테스트 ---


def test_web_suite_passes() -> None:
    reason = web_suite_skip_reason(os.environ, REPO_ROOT)
    if reason is not None:
        pytest.skip(reason)
    message = run_web_suite(shutil.which("npm"), REPO_ROOT)
    if message is not None:
        pytest.fail(message, pytrace=False)

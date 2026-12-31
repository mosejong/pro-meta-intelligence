"""웹 테스트(`npm --prefix web test`)를 pytest 자동 검수에 포함한다(LM11).

자동 검수 명령은 셸 연결(`&&` 등)을 쓸 수 없으므로, pytest가 웹 테스트를
하위 프로세스로 실행한다. 다음 경우에만 건너뛴다.

- 환경 변수 `CI`가 있음: CI는 웹 테스트를 따로 실행하므로 중복을 피한다.
- `web/node_modules`가 없음: 웹 의존성이 설치되지 않은 로컬 환경이다.

실행 대상 환경인데 `npm`을 찾지 못하면 검수 누락을 막기 위해 실패한다.
"""

from __future__ import annotations

import importlib.util
import os
import shutil
import subprocess
import sys
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any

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


# LM39: AIWS 작업 결과에는 전체 출력의 끝부분만 남는다. 러너가 맨 끝에 찍는
# 진단 요약 줄을 실패 메시지 맨 끝에 한 번 더 붙여 잘리지 않게 한다.
SUMMARY_MARKER = "[test-timing] summary"
SUMMARY_MAX_LINES = 3
# 3줄 × 800자 + 구분선·pytest 마지막 통계 줄이 AIWS가 남기는 끝 3000자 안에 들어가게 한다.
SUMMARY_MAX_CHARS = 800
# conftest.py의 pytest_terminal_summary 훅이 이 이름의 user_properties를 읽어
# pytest 출력 맨 끝(짧은 요약 다음)에 찍는다. 통과한 실행에도 남는다.
TIMING_PROPERTY = "web_timing_summary"


def timing_summary(text: str) -> str:
    """출력에서 마지막 진단 요약 줄(최대 3줄, 줄당 800자)을 돌려준다. 없으면 빈 문자열."""
    if not isinstance(text, str) or not text:
        return ""
    found = [line for line in text.splitlines() if line.startswith(SUMMARY_MARKER)]
    return "\n".join(line[:SUMMARY_MAX_CHARS] for line in found[-SUMMARY_MAX_LINES:])


def with_summary(message: str, output: str) -> str:
    """실패 메시지 맨 끝에 진단 요약을 붙인다. 요약이 없으면 그대로 돌려준다."""
    summary = timing_summary(output)
    if not summary:
        return message
    return f"{message}\n--- 진단 요약(맨 끝 반복) ---\n{summary}"


def run_web_suite(
    npm_path: str | None,
    repo_root: Path,
    runner: Callable[..., Any] = subprocess.run,
    record: Callable[[str], None] | None = None,
) -> str | None:
    """웹 테스트를 실행한다. 성공하면 None, 실패하면 실패 메시지를 돌려준다.

    `record`가 있으면 성공·실패·시간 초과 모두에서 진단 요약(없으면 호출 안 함)을 넘긴다.
    """

    def keep(output: str) -> None:
        summary = timing_summary(output)
        if record is not None and summary:
            record(summary)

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
        keep(partial)
        return with_summary(
            f"`npm --prefix web test`가 {WEB_TIMEOUT_SECONDS}초 안에 끝나지 않았다.\n"
            f"--- 출력 끝부분 ---\n{output_tail(partial)}",
            partial,
        )
    output = result.stdout or ""
    if not isinstance(output, str):
        output = ""
    keep(output)
    if result.returncode != 0:
        return with_summary(
            f"`npm --prefix web test` 실패(종료 코드 {result.returncode}).\n"
            f"--- 출력 끝부분({TAIL_LINES}줄) ---\n{output_tail(output)}",
            output,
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


def test_failure_message_ends_with_timing_summary(tmp_path: Path) -> None:
    summary = [
        "[test-timing] summary end=deadline elapsed=300.0s",
        "[test-timing] summary-env node=v22 temp=ok",
        "[test-timing] summary-hints MACHINE_LOAD(cpu 99%)",
    ]
    # 요약 뒤에 npm 오류 줄이 이어져도 메시지 맨 끝에는 요약이 다시 온다.
    output = "\n".join(
        [
            "[test-timing] summary end=old",
            *[f"line {i}" for i in range(200)],
            *summary,
            "npm error code 124",
        ]
    )

    def runner(*_args: Any, **_kwargs: Any) -> _FakeResult:
        return _FakeResult(124, output)

    message = run_web_suite("npm", tmp_path, runner)
    assert message is not None
    assert message.endswith("\n".join(summary))
    assert "summary end=old" not in message.split("--- 진단 요약(맨 끝 반복) ---")[1]


def test_timing_summary_bounds_and_missing() -> None:
    assert timing_summary("") == ""
    assert timing_summary(None) == ""  # type: ignore[arg-type]
    assert timing_summary("no diagnostics here\nline") == ""
    long_line = "[test-timing] summary " + "x" * 5000
    assert len(timing_summary(long_line)) == SUMMARY_MAX_CHARS
    many = "\n".join(f"[test-timing] summary {i}" for i in range(10))
    assert timing_summary(many).splitlines() == [f"[test-timing] summary {i}" for i in range(7, 10)]
    assert with_summary("msg", "plain") == "msg"


def test_timeout_message_ends_with_timing_summary(tmp_path: Path) -> None:
    def runner(*args: Any, **_kwargs: Any) -> Any:
        raise subprocess.TimeoutExpired(
            args[0], WEB_TIMEOUT_SECONDS, output=b"x\n[test-timing] summary end=deadline\n"
        )

    message = run_web_suite("npm", tmp_path, runner)
    assert message is not None
    assert message.endswith("[test-timing] summary end=deadline")


def test_success_records_summary_and_failure_paths_record_too(tmp_path: Path) -> None:
    summary_line = "[test-timing] summary end=exit-0 elapsed=200.0s"
    recorded: list[str] = []

    def ok_runner(*_args: Any, **_kwargs: Any) -> _FakeResult:
        return _FakeResult(0, f"spec ok\n{summary_line}\n")

    assert run_web_suite("npm", tmp_path, ok_runner, record=recorded.append) is None
    assert recorded == [summary_line]

    def timeout_runner(*args: Any, **_kwargs: Any) -> Any:
        raise subprocess.TimeoutExpired(args[0], WEB_TIMEOUT_SECONDS, output=f"{summary_line}\n")

    run_web_suite("npm", tmp_path, timeout_runner, record=recorded.append)
    assert recorded == [summary_line, summary_line]

    # 요약이 없거나 출력 형식이 다르면 기록하지 않고, 실패 판정은 그대로다.
    def odd_runner(*_args: Any, **_kwargs: Any) -> _FakeResult:
        return _FakeResult(1, None)  # type: ignore[arg-type]

    message = run_web_suite("npm", tmp_path, odd_runner, record=recorded.append)
    assert message is not None and "종료 코드 1" in message
    assert len(recorded) == 2


def _load_conftest() -> Any:
    spec = importlib.util.spec_from_file_location(
        "lm39_conftest_copy", REPO_ROOT / "tests" / "conftest.py"
    )
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class _Report:
    def __init__(self, props: Any) -> None:
        self.user_properties = props


def test_conftest_collects_only_well_formed_summaries() -> None:
    conftest = _load_conftest()
    assert conftest.TIMING_PROPERTY == TIMING_PROPERTY
    # 교차 검수 2회차: 훅의 상한은 줄 단위이고 이 파일의 상한과 같다.
    assert conftest.MAX_LINES == SUMMARY_MAX_LINES
    assert conftest.MAX_LINE_CHARS == SUMMARY_MAX_CHARS
    full = "\n".join(
        c * SUMMARY_MAX_CHARS for c in "xyz"
    )  # 이 파일이 만들 수 있는 최대 요약(2402자)
    four = "\n".join(["old", "p" * 900, "", "q", "r"])
    stats = {
        "passed": [
            _Report([(TIMING_PROPERTY, "a")]),
            _Report(None),
            _Report([("other", "x"), ("bad",), (TIMING_PROPERTY, 5)]),
        ],
        "failed": [
            _Report([(TIMING_PROPERTY, full)]),
            _Report([(TIMING_PROPERTY, "")]),
            _Report([(TIMING_PROPERTY, four)]),
        ],
        "skipped": [_Report([(TIMING_PROPERTY, "skip")])],
    }
    found = conftest.collect_timing_summaries(stats)
    assert found[0] == "a"
    assert len(found) == 3
    # 최대 길이 요약도 한 글자도 더 잘리지 않는다.
    assert found[1] == full
    # 4줄 이상이면 마지막 3줄(빈 줄 제외), 줄당 800자.
    assert found[2] == "\n".join(["p" * SUMMARY_MAX_CHARS, "q", "r"])
    assert conftest.collect_timing_summaries({}) == []
    assert conftest.collect_timing_summaries(None) == []


_FIXTURE_TEST = """
import os
import sys
from pathlib import Path

sys.path.insert(0, {tests_dir!r})
import pytest
import test_web_suite as ws

LINES = [
    "[test-timing] summary end=deadline MARK0 " + "a" * 900,
    "[test-timing] summary-env MARK1 " + "b" * 900,
    "[test-timing] summary-hints MARK2 " + "c" * 900,
]
FILLER = ["spec line %d " % i + "x" * 150 for i in range(300)]
OUTPUT = "\\n".join([*FILLER, *LINES, "npm error code 124"])


class Result:
    returncode = int(os.environ["LM39_FIXTURE_CODE"])
    stdout = OUTPUT


@pytest.mark.parametrize("i", range(10))
def test_skip(i):
    pytest.skip("long skip reason " + "s" * 150)


def test_web(record_property):
    message = ws.run_web_suite(
        "npm",
        Path("."),
        lambda *a, **k: Result(),
        record=lambda s: record_property(ws.TIMING_PROPERTY, s),
    )
    if message is not None:
        pytest.fail(message, pytrace=False)
"""


@pytest.mark.parametrize("code", [124, 0])
def test_real_pytest_output_tail_keeps_summary(tmp_path: Path, code: int) -> None:
    """실제 pytest 출력(-ra, 건너뜀 10개, 긴 실패 메시지)의 끝 3000자에 요약 3줄이 남는다."""
    (tmp_path / "pytest.ini").write_text("[pytest]\naddopts = -ra\n", encoding="utf-8")
    (tmp_path / "conftest.py").write_bytes((REPO_ROOT / "tests" / "conftest.py").read_bytes())
    fixture = tmp_path / "test_lm39_fixture.py"
    fixture.write_text(_FIXTURE_TEST.format(tests_dir=str(REPO_ROOT / "tests")), encoding="utf-8")
    env = {k: v for k, v in os.environ.items() if not k.startswith("PYTEST_")}
    env["LM39_FIXTURE_CODE"] = str(code)
    env["PYTHONIOENCODING"] = "utf-8"
    run = subprocess.run(
        [sys.executable, "-m", "pytest", "-p", "no:cacheprovider", str(fixture)],
        cwd=tmp_path,
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        timeout=120,
        check=False,
    )
    text = run.stdout.decode("utf-8", errors="replace")
    assert run.returncode == (1 if code else 0), text[-3000:]
    tail = text[-3000:]
    for mark, prefix in (
        ("MARK0", "[test-timing] summary end="),
        ("MARK1", "[test-timing] summary-env"),
        ("MARK2", "[test-timing] summary-hints"),
    ):
        assert f"{prefix}" in tail and mark in tail, tail
    assert "web suite timing summary (LM39)" in tail
    # 훅이 찍은 구역은 pytest 짧은 요약(-ra) 뒤에 오고, 각 줄은 800자로 잘린다.
    section = text.split("web suite timing summary (LM39)")[-1]
    assert "SKIPPED" not in section
    assert section.count("MARK") == 3
    assert (
        "a" * (SUMMARY_MAX_CHARS - len("[test-timing] summary end=deadline MARK0 ") + 1)
    ) not in section
    # 교차 검수 2회차: 길이 제한을 적용한 요약 3줄이 그 구역에 줄 단위로 빠짐없이 남는다.
    expected = [
        line[:SUMMARY_MAX_CHARS]
        for line in (
            "[test-timing] summary end=deadline MARK0 " + "a" * 900,
            "[test-timing] summary-env MARK1 " + "b" * 900,
            "[test-timing] summary-hints MARK2 " + "c" * 900,
        )
    ]
    section_lines = section.splitlines()
    for line in expected:
        assert line in section_lines, section[:400]
    assert (
        section_lines.index(expected[0])
        < section_lines.index(expected[1])
        < section_lines.index(expected[2])
    )
    for line in expected:
        assert line in tail.splitlines(), tail[:400]


def test_output_tail_keeps_last_lines() -> None:
    text = "\n".join(f"line {i}" for i in range(200))
    assert output_tail(text, 3) == "line 197\nline 198\nline 199"


# --- 실제 웹 테스트 ---


def test_web_suite_passes(record_property: Callable[[str, object], None]) -> None:
    reason = web_suite_skip_reason(os.environ, REPO_ROOT)
    if reason is not None:
        pytest.skip(reason)
    message = run_web_suite(
        shutil.which("npm"),
        REPO_ROOT,
        record=lambda summary: record_property(TIMING_PROPERTY, summary),
    )
    if message is not None:
        pytest.fail(message, pytrace=False)

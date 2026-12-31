"""pytest 공용 훅(LM39).

AIWS 작업 결과에는 pytest 출력의 끝부분만 남는다. `test_web_suite.py`가
`user_properties`에 남긴 웹 묶음 진단 요약을 pytest 출력 맨 끝(짧은 요약
`-ra` 다음, 마지막 통계 줄 바로 앞)에 다시 찍는다. 통과한 실행에도 찍힌다.
`user_properties`는 pytest-xdist 작업자에서 주 프로세스로 전달된다.
테스트 결과·선택·건너뛰기는 바꾸지 않는다.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest

# test_web_suite.TIMING_PROPERTY와 같은 값이어야 한다(test_web_suite의 테스트가 확인).
TIMING_PROPERTY = "web_timing_summary"
# 터미널 인코딩과 무관하게 찍히도록 ASCII 제목을 쓴다.
TIMING_SECTION = "web suite timing summary (LM39)"
# test_web_suite.SUMMARY_MAX_LINES·SUMMARY_MAX_CHARS와 같은 값이어야 한다
# (test_web_suite의 테스트가 확인). 전체 글자 수가 아니라 줄 단위로 자른다.
# 줄바꿈 때문에 마지막 줄 끝이 더 잘리는 일이 없다(교차 검수 2회차).
MAX_LINES = 3
MAX_LINE_CHARS = 800


def bound_summary(value: str) -> list[str]:
    """요약을 마지막 MAX_LINES줄, 줄당 MAX_LINE_CHARS자로 자른다(빈 줄은 버림)."""
    lines = [line for line in value.splitlines() if line.strip()]
    return [line[:MAX_LINE_CHARS] for line in lines[-MAX_LINES:]]


def collect_timing_summaries(stats: dict[str, Any]) -> list[str]:
    """보고서들의 user_properties에서 진단 요약 문자열만 모은다(형식이 다르면 건너뜀).

    돌려주는 값은 bound_summary로 자른 줄을 줄바꿈으로 이은 문자열이다."""
    found: list[str] = []
    if not isinstance(stats, dict):
        return found
    for key in ("passed", "failed"):
        for report in stats.get(key, []) or []:
            for item in getattr(report, "user_properties", None) or []:
                if not isinstance(item, (tuple, list)) or len(item) != 2:
                    continue
                name, value = item
                if name == TIMING_PROPERTY and isinstance(value, str):
                    lines = bound_summary(value)
                    if lines:
                        found.append("\n".join(lines))
    return found


@pytest.hookimpl(hookwrapper=True, tryfirst=True)
def pytest_terminal_summary(terminalreporter: Any) -> Iterator[None]:
    # tryfirst 훅 감싸기는 가장 바깥에서 돌아, yield 뒤 코드는 pytest의
    # 짧은 요약(-ra)보다 뒤에 실행된다.
    yield
    summaries = collect_timing_summaries(getattr(terminalreporter, "stats", {}))
    if not summaries:
        return
    terminalreporter.write_sep("-", TIMING_SECTION)
    for line in summaries[-1].splitlines():
        terminalreporter.write_line(line)

# 현재 인계 상태

- 갱신: 2026-12-04 · 브랜치 `dev/launch`
- 방금 끝낸 작업: LM3 — 예약 실행 누락 구분 표시(감시 보고서에만 표시, health 상태·종료 코드는 그대로).
  - `src/pro_meta_intelligence/publishing/health.py`: `assess_scheduled_run()`. `assess_publication_watchdog` 보고서에 `scheduled_run` 항목을 추가했다(원천·정책 사유는 `collection_reason_code`로 분리). 마지막 공개 시도 기준으로 6시간 이하는 `ON_SCHEDULE`, 6~18시간은 `UNCONFIRMED`(공개 생략 구간이라 판정 불가), 18시간 초과는 `SCHEDULE_GAP_SUSPECTED`/`SCHEDULED_RUN_OR_PUBLICATION_MISSING`(조치: 예약 실행과 공개 실행을 모두 점검). 예약 미실행과 배포 실패를 구분할 수 없어서 누락 확정이나 누락 횟수는 내지 않는다. `unpublished_scheduled_slots`는 미공개 예약 칸 수이며 실제 누락 횟수가 아니다.
  - 18시간은 `ops/oe_publication_change.py`의 12시간 heartbeat에 주기 2회분(6시간)을 더한 값이다. heartbeat 값이 바뀌면 `OE_PUBLICATION_HEARTBEAT_HOURS`도 함께 바꿔야 한다(테스트가 불일치를 잡는다).
  - `.github/workflows/production-watchdog.yml`: 실행 요약에 `OE scheduled run` 한 줄
  - `tests/test_scheduled_run_gap.py` 신규(17건, 수집은 되지만 배포가 실패하는 경우 포함)
  - 기록: `docs/DEVELOPMENT_LOG.md` 2026-12-04 LM3 항목
- 교차 검수(Codex) 반영:
  - 1차: 공개 생략 정책 때문에 6시간 기준이 오판하던 문제를 3구간 판정으로 고쳤다.
  - 2차: 18시간 초과를 '누락 확정'에서 '예약·공개 경로 간격 의심'으로 낮췄다.
- 검증(AIWS): 1차 수정 후 pytest 940 통과·10 건너뜀. 2차 수정 후 pytest·ruff는 미실행이라 AIWS 실행이 필요하다.
- 참고: 일정(8시간)·감시(6시간) 누락은 공개 산출물에 마지막 시도 시각이 없어서 아직 판정하지 못한다.
- 참고(LM2부터 이어짐): 기본 레지스트리의 ENABLED 원천 3개는 2026-12-03T14:05Z에 만료됐다. `POLICY_REVIEW_EXPIRED` 경고는 LM6 전까지 정상이다.
- 커밋 SHA: 미생성(AIWS 커밋 시 확정).
- 다음: ROADMAP 자동 작업 목록의 LM4 이후(AIWS 선택).

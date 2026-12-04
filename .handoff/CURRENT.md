# 현재 인계 상태

- 갱신: 2026-12-04 · 브랜치 `dev/launch`
- 방금 끝낸 작업: LM5 — 출시 전 전체 회귀 1회 기록(`docs/DEVELOPMENT_LOG.md` 2026-12-04 LM5 항목).
  - pytest(AIWS, 2회): `.venv/Scripts/python.exe -m pytest -q` → 두 번 모두 941 통과·0 실패·10 건너뜀. 1회차 pytest 보고 21.66초/AIWS 측정 22.5초, 2회차 21.37초/22.2초. `zstandard` 미설치 건너뜀 안내와 `asyncio_default_fixture_loop_scope` 경고는 실패가 아니다.
  - web(운영자 실행, 2026-12-04 오후, 빌드 포함): `npm --prefix web test` → tests 801, pass 801, fail 0, cancelled 0, skipped 0. 전체 89초(node duration 78.5초), 종료 코드 0.
  - 실패가 없어서 원인을 분류할 것도 없다.
  - 앱·테스트 코드 변경 없음. 문서 2개(개발일지·이 파일)만 바뀌었다.
- 주의(LM4부터): 출시 빌드에 방 서버 주소(`VITE_DRAFT_ROOM_ENDPOINT`)를 넣으면 LM4 친구 방 단언이 실패한다. 의도된 동작이다.
- 참고(LM3부터 이어짐): 일정(8시간)·감시(6시간) 예약 누락은 공개 산출물에 마지막 시도 시각이 없어서 아직 판정하지 못한다.
- 참고(LM2부터 이어짐): 기본 레지스트리의 ENABLED 원천 3개는 2026-12-03T14:05Z에 만료됐다. `POLICY_REVIEW_EXPIRED` 경고는 LM6 전까지 정상이다.
- 커밋 SHA: 미생성(AIWS 커밋 시 확정).
- 다음: ROADMAP 자동 작업 목록의 다음 작업(AIWS 선택).

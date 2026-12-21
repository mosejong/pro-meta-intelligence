# 다크모드 대비 측정 불가 목록·캡처(LM41a, 대표 결정 8)

이 폴더에서 대표가 다크모드 대비 E2E(`web/tests/e2e/dark-mode-contrast.spec.mjs`)의 측정 불가 항목을 직접 눈으로 확인한다.

- 만드는 방법: 환경 변수 `PMI_RECORD_CAPTURES`를 정확히 `1`로 두고, 그 E2E를 desktop 프로젝트로 실행한다. 이 값이 없으면 E2E는 이 폴더에 아무것도 쓰지 않는다(LM41e).
- 실행 한 번마다 새 하위 폴더 `run-<UTC 시각>-p<프로세스 번호>/`가 생긴다. 이미 있는 폴더·파일은 바꾸거나 지우지 않는다(이름이 겹치면 그 실행의 기록이 실패한다). 구현은 `web/tests/e2e/capture-record.mjs`에 있다.
- 각 실행 폴더의 파일:
  - `lm36b-unmeasurable-list.md`: 측정 불가 목록(한국어 표, 대표 확인용).
  - `lm36b-unmeasurable-list.json`: 같은 목록의 기계용 사본.
  - `lm36b-contrast-report.json`: 영역별 판정 보고.
  - `pc-…png`·`mobile-…png`: 그 실행에서 찍은 영역·항목 캡처.
  - `complete.json`: 맨 마지막에 게시한다(항목 수·캡처 이름·완료 시각·파일 목록). `complete.json.partial`에 다 쓴 뒤 이름을 바꾼다.
- 완료된 실행만 믿는다. 완료 조건은 `complete.json`이 있고, 올바른 JSON이며, `completedAt`과 `files`가 있고, `files`가 폴더의 나머지 파일과 정확히 같은 것이다(`capture-record.mjs`의 `readCompleteRun`). 이 조건에 맞지 않는 폴더(`complete.json` 없음, `complete.json.partial`만 있음 등)는 기록이 중간에 멈춘 것이다.
- E2E는 `docs/captures/` 밖에는 쓰지 않는다. 경로 검사의 기준점은 저장소 루트다. 저장소 루트에서 `docs`·`docs/captures`·이 폴더·실행 폴더까지 각 단계를 하나씩 확인하고, 그중 하나라도 링크·정션이거나 폴더가 아니면 기록하지 않고 실패한다(LM41a2). 저장소 루트보다 위의 폴더는 확인하지 않는다(신뢰). 확인과 폴더 만들기 사이에 누가 경로를 링크로 바꾸는 경합은 막지 못하고, 실행 폴더를 만든 직후 실제 경로를 비교해 드러낼 뿐이다.
- 현재 상태: 아직 기록한 실행이 없다(미측정). 운영 세션이 LM41a를 다시 돌리면 채워진다.

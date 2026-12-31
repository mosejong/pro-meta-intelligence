# Pro Meta Intelligence — 개발일지

## 2026-12-17 · 과거 연도 경기 자료 수집 재개 승인과 ROADMAP 반영(운영 세션)

- 대표 승인(2026-12-17, "ㅇㅇ"): Oracle's Elixir 과거 연도 CSV 수집 재개. 순서 2025 → 2024 → 2023 → 이전, 하루 1파일, 기존 정책 유지(원본 재배포 안 함). 운영 세션이 직접 실행(체인 아님), Hub 작업 0·여유 RAM 6.7GiB 이상일 때만.
- 중단 경위: 2014~2026 파일 ID는 등록됐지만 2022·2026만 실제 확보. 12-04 출시 우선 전환·12-07 수집 승인 규칙 뒤 재개 추적이 빠짐(운영 추적 누락).
- 2025 파일 첫 수집 시도(2026-12-17 18시경, 운영 세션 `fetch-oe --year 2025 --historical-usage-only`, 실제 실행): `SOURCE_UNAVAILABLE` — 제공처가 CSV 대신 HTML을 돌려줌(용량 제한 또는 대용량 확인 페이지로 추정, 원인 미확인). 하루 간격 규칙상 요청 기록이 진행돼 오늘은 재시도하지 않음. 내일 같은 명령 1회 재시도, 다시 HTML이면 원인 조사 작업을 ROADMAP에 등록.
- 원인 조사(2026-12-17 23시경, 운영 세션, 대표 지시 "원인파악해봐"): 공개 폴더 목록을 1회 조회해 보니 manifest의 파일 ID 13개(2014~2026)가 모두 현재 목록과 일치한다(실제 확인) → 파일 이동·삭제는 원인이 아님. 남은 후보는 Drive 내려받기 단계의 ① 내려받기 횟수 제한 페이지 ② 큰 파일 바이러스 검사 확인 페이지(`confirm=t`만으로 부족하고 양식 값 요구) 중 하나이며 미확인(실패 응답 본문을 저장하지 않음). 다음 재시도(12-18, 같은 1회 요청)에서 HTML이면 제목·양식 항목 이름만 기록해 판정한다. 별건: 공개 사이트 자동 수집(hosted-oe-sync)이 12-05~12-07 예약 실행 연속 실패 후 실행 기록 없음(`COLLECTOR_JOB_FAILED`, 미조사).
- ROADMAP: LM27 완료(1105168, 운영 세션 수동 커밋 — 체인 테스트 3~5회차 web 제한 초과, 직접 실행 860 pass·pytest 951 passed). LM36 다크모드 색 통일 추가, LM31에 자료 없는 연도 목록 제외 추가, LM10 의존에 LM36 추가.

## 2026-12-19 · LM39c LM39b 진단 도구 마무리(LM39b 분할 1/2) — 부분 작업 이식, 취소+종료 실패 종료 코드 1

상태: 구현 끝, 검수 대기. 원인 판정과 수정은 LM39d 몫이다. 이 세션은 테스트를 실행하지 않았다(AIWS가 실행). 시간 제한(300초·900초)·`NODE_TEST_FLAGS`·테스트 기준·보안 검사 설정·제품 코드는 그대로다.

### 한 일

- 이식: LM39b 부분 작업(`build/ref/lm39b-p1/`, git 없이 파일 읽기)의 `web/scripts/run-unit-tests.mjs`·`web/scripts/test-timing.mjs`·`web/tests/test-timing.test.mjs` 변경을 `lm39b-partial.diff`와 대조해 제자리에 옮겼다. 참고 폴더는 고치지 않았다. 옮긴 내용(LM39b 교차 검수 1차 F1~F11, 2차 F12~F22 반영 상태)은 아래 'LM39b 진단 내용'에 적었다.
- 남은 수정(종료 코드): 기준 파일 단독 실행이 SIGINT/SIGTERM으로 취소됐는데 그 뒤 종료 시도도 실패하면, 이전에는 `resolveExitCode`가 신호를 먼저 보아 **130(128+SIGINT)**으로 끝났다. 지금은 새 `referenceStopExitCode(ref)`가 종료 실패를 먼저 보아 **1**을 돌려준다. 신호만 있으면 128+신호 번호(그대로), 둘 다 없으면 `null`(묶음 시작)이다.
  - 이때 출력: `reference run of <파일> (pid N) did not exit after the kill attempt that followed SIGINT (<종료 결과>); it may still be running. The test suite was not started. This is a failure.`, 마지막 줄 `[test-timing] summary end=reference-kill-failed interrupted=SIGINT suite=not-started`.
  - 신호 없이 종료만 실패한 경우의 문구·마지막 줄(`end=reference-kill-failed suite=not-started`)은 LM39b 부분 작업 그대로다.
  - 묶음 자체(기준 실행이 아닌 본 실행)가 신호 뒤 종료 실패로 끝나는 경우의 종료 코드(`resolveExitCode`, 128+신호)는 이번 범위 밖이라 바꾸지 않았다.
- 벤치 CPU는 원인 확정이 아니라 보조 지표라는 설명(LM39b 검수 지적 반영 상태)을 코드 주석·문서에서 그대로 유지했다.

### LM39b 진단 내용(이식한 상태)

- `test-timing.mjs`:
  - `cpuBenchmark(options)`: 정해진 정수 계산(1억 회 × 3라운드)을 러너 프로세스에서 하고, CPU 시간이 가장 적은 라운드를 돌려준다. options가 일반 객체가 아니거나, 반복 1..10억·라운드 1..10 정수가 아니거나, 측정 함수가 함수가 아니거나 예외를 던지거나 값이 유한하지 않거나 음수면 계산 없이(또는 그 라운드를 빼고) `null`이다.
  - `benchText`(`off`/`n/a`/`cpu:Nms,wall:Nms`, 999999 상한), `referenceText`(`off`/`not-in-list`/`cpu:X.Xs,wall:X.Xs,<끝난 방식>`), `fingerprint`(SHA-256 앞 8자리), `shortPath`(30자)·`pathTag`, `nodeEnvNames`, `runDetailLine`(요약 앞 `run-detail` 한 줄, 2000자 상한).
  - `runtimeDetailText`: `bench`·`ref`·`exec-argv`(개수#지문)·`node-env`(이름 개수#지문)·`v8cov`·`as-node`·`uv-pool`·`ccache`(있음/없음)·`npm-config-vars`·`npm`·`npm-node`·`npm-node-same`·`npm-node-path`(지문)·`tmp-in-cwd`·`exec`·`cwd-path`·`tmp`·`npm-cli`. 변수 값은 찍지 않는다(버전 토큰과 줄인 경로만 예외).
  - `summaryLines` 첫 줄 `slowest`가 `<파일> 40.0s(cpu 8.0s)` 형식이다.
- `run-unit-tests.mjs` `main`: 진단이 켜졌을 때만, 묶음을 띄우기 **전에**(300초 제한 밖, pytest 900초 안) 벤치 1회와 기준 파일(`REFERENCE_FILE = tests/roster-search.test.mjs`)이 목록에 있을 때만 그 파일 단독 실행(60초 상한 + 종료 유예 10초, 최악 약 70초, 출력 버림)을 한다.
  - 종료 코드 정리(LM39c 기준):
    - 기준 실행 정상·실패·60초 초과(종료 성공): 종료 코드에 영향 없음, 묶음을 그대로 돈다.
    - 기준 실행 중 신호만: 프로세스 트리를 끝내고 묶음을 시작하지 않으며 128+신호 번호(SIGINT 130).
    - 기준 프로세스 종료 실패(신호가 있었든 없었든): PID·종료 결과를 출력하고 묶음을 시작하지 않으며 **1**. (LM39b 부분 작업은 신호와 함께일 때 130이었다. 이번에 정정했다.)
  - 인자 검사: `benchmark`·`referenceRun`이 함수가 아니면 사용법 오류(2).
- 판정 규칙(LM39d에서 사용): `bench`는 원인 후보를 좁히는 보조 지표이며 혼자서 원인을 확정하지 않는다. 먼저 `exec`·`npm-node`·`exec-argv`·`node-env` 지문과 핵심 변수 4개를 비교한다(다르면 갈래 B 후보). `node-env` 지문은 변수 **이름**만 대상이라 같아도 값(예: `NODE_OPTIONS`)이 같다는 뜻이 아니므로 값 차이는 따로 배제한다. 그 칸이 모두 같고 `bench`·`ref` CPU가 함께 AIWS 쪽에서 크면 실효 클럭 저하(갈래 A)가 유력 후보다(확정은 저장소 밖 확인 필요). `bench`는 비슷한데 `ref`만 다르면 갈래 B 후보(`cwd-path`·`tmp`·`tmp-in-cwd`), `ref`가 비슷하면 묶음 경합이나 완료 파일 수 차이에 의한 비교 착오일 수 있다.

### 테스트(`web/tests/test-timing.test.mjs`)

- LM39b에서 옮긴 것: 새 9개(`LM39b cpu benchmark …`, `LM39b runtime detail …`, `LM39b reference text …`, `LM39b run-detail line …`, `LM39b (F6/F10) summary-env …`, `LM39b reference file …`, `LM39b reference run …`, `LM39b review 2 (F13/F14) …`, `LM39b review 2 (F13): SIGINT during a real reference run …`)와 기존 3개 보강(`LM39 summary lines …`, `LM39 real runner normal exit …`, `runner test-only options are validated …`).
- LM39c 새 2개:
  - `LM39c reference stop exit code: a kill failure is 1 even after a signal, a signal alone is 128+signal`(`referenceStopExitCode` 단위, 잘못된 입력은 `null`)
  - `LM39c: a signal during the reference run whose kill then fails exits 1, prints the kill failure and never starts the suite`(`main` 경로, SIGINT·SIGTERM 각각: 종료 코드 1, 종료 실패 문구, `end=reference-kill-failed interrupted=<신호>`, 묶음 파일이 남기는 표지 파일 없음)
- LM39c 보강 1개: `LM39b reference run …`에 신호+종료 실패 결과가 `kill-failed`·`interruptedBy` 둘 다 남는지 확인을 더했다. F13/F14 테스트는 공용 도우미 `mainWithStoppedReference`로 옮겼다(단언 그대로).
- 실행 결과: AIWS 실측값은 완료 기록 참조(직접 실행 안 함). 미확인: 타입 검사·lint, 벤치·기준 실행이 늘린 전체 시간, 기준 실행이 캐시를 데우는 영향. 실제 프로세스로 '신호 뒤 종료 실패'를 만드는 테스트는 없다(가짜 결과 주입으로만 확인).

### AIWS 테스트 1회차(교차 검수 1회 PASS 뒤)

- 결과: `tests/test_web_suite.py::test_web_suite_passes`만 실패했다. 웹 묶음이 300초 제한으로 끝났다(`end=deadline`). 나머지 수치는 AIWS 완료 기록을 참조한다.
- LM39c 변경 때문이 아니라고 본 근거(출력 끝 요약 줄로 확인한 범위):
  - 벤치와 기준 실행은 묶음 시작 **전**에 돈다. 그래서 300초 제한 시간에 들어가지 않는다(`main`의 순서). 요약의 `elapsed`는 묶음만 잰 값이다.
  - 같은 증상이 LM39c 전에도 있었다. LM39 AIWS 실행(작업 2071)도 300.6초 제한 종료였고, 117개 중 102개가 끝났다. 이번에는 101/117이다.
  - 끝나지 못한 파일(`solo-draft-explanation-review`·`solo-draft-explanation`·`solo-draft-history-text`, 모두 `unknown`)은 LM39c가 건드리지 않은 기존 파일이다. `test-timing.test.mjs`는 그 목록에 없다.
  - 받은 출력은 끝부분뿐이라 앞부분 단언 실패 여부는 **미확인**이다. 따라서 `test-timing.test.mjs`가 통과했는지도 미확인이다(끝난 것만 확인).
- 처음 얻은 LM39b 진단 값(LM39d 판정 자료. 판정은 아직 하지 않음):
  - `bench=cpu:218ms,wall:228ms`
  - `ref=cpu:10.6s,wall:8.6s,exit-0`(`roster-search` 단독)
  - 실행 조건: `exec-argv=0`, `node-env=3#43f09bde`, 핵심 변수 4개 모두 `unset`, `node-options=unset`, `npm=11.12.1`, `npm-node=v24.15.0`, `npm-node-same=yes`, `priority=10`
  - `slowest`: `draft-room-persistence-v2` 21.9s(cpu 22.5s), `roster-observation-practice` 20.4s(cpu 20.4s), `practice-rename` 20.2s(cpu 16.5s)
  - 운영 세션 단독 실행의 같은 칸이 아직 없어 비교·판정은 하지 않았다(LM39d).
- 코드는 바꾸지 않았다. 300초 제한 초과의 원인 판정과 수정은 ROADMAP상 LM39d 범위다. 시간 제한·테스트 기준은 바꾸지 않는다.

## 2026-12-19 · LM39 AIWS 자동 테스트에서만 웹 묶음이 느려지는 원인 확인 — 진단 요약을 출력 맨 끝에, EACCES 오해 정리

상태: **진행 중(완료 아님).** ①·②는 처리했다. ③(AIWS 실행과 단독 실행의 차이)과 실제 지연 원인은 다음 AIWS 실행 로그로 판정한다. 시간 제한(300초·900초), `NODE_TEST_FLAGS`, 테스트 기준, 제품 코드는 그대로다.

### ① 진단 출력이 AIWS 결과에서 잘리는 문제 — 처리

- 근거: AIWS 작업 결과에는 출력 끝 3000자만 남는다(ROADMAP LM39). 제한 초과 때 러너 보고서는 '느린 파일 10줄 + 종료 마커 없는 프로세스 줄 + hints'로 그 자체가 3000자를 넘을 수 있고, 뒤에 러너 시간 초과 문구·npm 오류 줄·pytest 요약이 붙는다. 그래서 머리 줄(동시 실행 수)·load 줄(CPU)·hints가 잘릴 수 있다(구조 판단, 실제 잘린 지점은 미확인).
- 수정:
  - `web/scripts/run-unit-tests.mjs` `main`: 테스트 프로세스를 실행한 뒤에는(정상·실패·제한 초과·신호) 러너가 **맨 마지막에** 요약을 stderr로 찍는다. 마커 폴더를 지우기 전에 다시 읽어 만든다. 새 함수 `endLabel`(`deadline`·`exit-N`·`signal-X`·`spawn-error`·`kill-failed`). 줄 수는 경우마다 다르다(교차 검수 1회차 F3 정정, 처음 기록의 "어떻게 끝나든 3줄"은 과장이었다):
    - 진단이 켜져 있고 임시 폴더를 만들었으면 3줄(`summary`·`summary-env`·`summary-hints`)이다.
    - 진단을 껐거나(`PMI_TEST_TIMING=0`) 임시 폴더를 만들지 못했으면 2줄(`summary … diagnostics=off`·`summary-env`)이다.
    - 요약 생성이 실패하면 `summary failed …` 1줄이고, 종료 코드는 바꾸지 않는다.
    - 인자 오류(종료 코드 2)는 테스트 프로세스를 띄우기 전에 끝나므로 요약을 찍지 않는다.
  - `web/scripts/test-timing.mjs` 새 `summaryLines`(줄당 900자 상한):
    - `[test-timing] summary end=… elapsed=… processes=… exited=… no-exit-marker=… peak-concurrency=… cores=… cpuAvg=… cpuMax=… maxDrift=… file-cpu=… file-cpu-share=… file-cpu-coverage=… slowest: 상위 3개 | no-exit: 상위 3개`
    - `[test-timing] summary-env …`(③ 참고)
    - `[test-timing] summary-hints …`(기존 단서 그대로)
  - 새 관측값: `cpuAvg`는 첫 표본부터 끝까지 기계 전체 CPU 평균이다(기존은 최고·마지막만 있었다). `file-cpu`는 테스트 파일 프로세스가 스스로 보고한 CPU 시간 합계다. `file-cpu-share`는 그 값을 '경과 시간 × 코어 수'로 나눈 값이다. 빌드·러너·리포터, esbuild 같은 보조 자식 프로세스는 포함되지 않는다. 따라서 `cpuAvg`와의 차이를 곧바로 다른 프로그램 부하로 단정할 수 없다(단서일 뿐).
  - 교차 검수 1회차 F1·F8 반영: CPU 값이 없는 프로세스(시작 마커만 있음)와 종료 마커가 없어 마지막 값이 확정되지 않은 프로세스가 있다. 예를 들어 동기로 막혀 있다가 강제 종료되면, 시작 훅 뒤에 쓴 CPU 기록이 마지막 값으로 남는다. 이런 프로세스가 하나라도 있으면 합계가 실제보다 작을 수 있다. 그때는 `file-cpu-share=n/a(partial)`로 비율을 찍지 않고 `file-cpu-coverage=partial(missing=N,not-final=M)`로 빠진 수를 적는다. 마커가 없으면 `none`, 모두 확정이면 `complete`다. 제한 초과로 끝난 실행은 보통 진행 중 프로세스가 있어 `partial`이 된다. 처음 기록의 "비율 차이로 외부 부하를 본다"는 설명은 아래 ③에서 고쳤다.
  - 교차 검수 2회차 반영: 1회차 판정은 정상으로 읽힌 프로세스만 보았다. 마커가 손상되거나 아예 없는 프로세스는 빠질 수 있었다. 새 `cpuCoverage`는 아래를 모두 만족할 때만 `complete`로 보고 비율을 찍는다. 하나라도 어긋나면 `partial(missing=…,not-final=…[,bad-markers=N][,unmarked=N][,files=K/N])`로 찍는다.
    - CPU 값이 빠지거나 확정되지 않은 프로세스가 없다.
    - 시작·종료 마커 가운데 형식 오류로 버린 것이 없다(`bad-markers`). 새 `finalMarkerErrors`가 센다. 시작·종료 마커는 한 번만 읽으므로 버리면 되찾을 수 없다. 진행 마커와 파일 읽기 실패는 다음 검사 때 다시 읽으므로 세지 않는다. 끝내 못 읽으면 아래 파일 수 대조에서 드러난다.
    - 보고서 이벤트는 있는데 마커가 없는 파일이 없다(`unmarked`).
    - 마커를 남긴 파일 수가 러너가 받은 테스트 파일 수(중복 제외) 이상이다(`files=K/N`). 러너는 이 값을 `expectedFiles`로 넘긴다. 이 값이 없거나 정수가 아니면 범위를 입증하지 못한 것으로 보고 `files=K/?`를 찍는다.
    - 같은 파일을 다른 철자로 두 번 넘기면 기대 수가 커질 수 있다. 그때도 `complete`가 아니라 `partial`로만 기운다(보수적).
  - `tests/test_web_suite.py`: 실패·시간 초과 메시지 맨 끝에 출력 속 마지막 요약 줄(최대 3줄)을 `--- 진단 요약(맨 끝 반복) ---` 아래 한 번 더 붙인다(`timing_summary`·`with_summary`). 웹 실행 명령·900초 제한·통과 판정은 그대로다.
  - 교차 검수 1회차 F5·F6·F11 반영:
    - 통과한 실행에서도 요약을 남긴다. `run_web_suite`의 새 선택 인자 `record`가 성공·실패·시간 초과 모두에서 요약을 넘긴다. `test_web_suite_passes`는 이를 `record_property("web_timing_summary", …)`로 남긴다.
    - 새 `tests/conftest.py`의 `pytest_terminal_summary` 훅(가장 바깥 감싸기, `tryfirst`)이 그 값을 pytest 출력의 짧은 요약(`-ra`) **뒤**, 마지막 통계 줄 바로 앞에 찍는다. 제목은 `web suite timing summary (LM39)`이다. `user_properties`는 pytest-xdist 작업자에서 주 프로세스로 전달된다(xdist 실제 실행은 미확인).
    - 줄당 상한을 1000자에서 800자로 낮췄다. 3줄과 구분선·통계 줄이 끝 3000자 안에 들어가게 하려는 것이다.
    - 교차 검수 2회차 반영: 훅의 상한을 전체 2400자에서 줄 단위로 바꿨다(`MAX_LINES=3`, `MAX_LINE_CHARS=800`, `bound_summary`). 이전에는 줄바꿈 2자 때문에 최대 길이(2402자) 요약의 끝 2자가 더 잘렸다. 두 파일의 상한이 같은지는 테스트가 확인한다.
    - 새 테스트 `test_real_pytest_output_tail_keeps_summary`(실패·통과 2경우)가 실제 pytest를 하위 프로세스로 돌린다. `-ra`, 건너뜀 10개, 긴 실패 메시지, 줄당 900자 요약 3줄을 넣은 가짜 실행이다. 출력 마지막 3000자에 요약 3줄이 남는지 확인한다. AIWS의 실제 pytest 옵션(예: `-q`·`-p no:terminal`·다른 플러그인)에서도 같은지는 미확인이다.

### ② "could not create a temp directory (EACCES)" — 원인 확인, 오해를 부르는 출력 정리

- 판정: **진단이 꺼진 것이 아니다.** 이 문구는 실제 러너가 아니라 `web/tests/test-timing.test.mjs`의 "prepareTiming makes a unique dir per run …" 테스트가 일부러 `EACCES`를 던지는 가짜 `makeTempDir`로 실패 경로를 시험할 때 찍혔다. `prepareTiming`의 경고가 진짜 stderr로 나가서, 그 테스트 파일 출력으로 웹 묶음 로그에 섞였다.
- 근거:
  - 코드: 저장소에서 이 문구를 만드는 곳은 `run-unit-tests.mjs` `prepareTiming` 한 곳이다. `EACCES`를 만드는 곳은 위 테스트(가짜 함수)뿐이다(grep 확인).
  - 기록: 같은 문구가 보인 운영 세션 단독 실행에서도 "종료 마커 없는 프로세스 0, 최대 동시 4"가 집계됐다(`docs/DEVLOG.md` LM35 예외 커밋 항목). 이 값은 마커 폴더가 만들어져야 나온다. LM38 AIWS 1회차 결과에도 파일별 느린 파일 목록이 있었다.
  - 교차 검수 1회차 F2·F10 정정: 처음 기록의 "실제 러너가 실패했다면 `[test-timing]` 줄이 하나도 없어야 한다"는 이번 변경 뒤에는 틀린 설명이다. 이제 진단이 꺼져도 `summary … diagnostics=off` 줄이 나온다. 이 변경 전 실행에서는 실패하면 리포터·마커가 없어 파일별 `[test-timing]` 줄이 나오지 않았다. 이번 변경부터 실제 임시 폴더 실패는 요약의 `summary-env … temp=failed(코드)` 칸으로 판별한다(`ok` = 만듦, `off` = 끔).
  - 교차 검수 1회차 F7 정정(입증 범위): 확인한 것은 "이 문구는 테스트의 가짜 실패 경로에서 나올 수 있고 실제로 나온다"는 점이다. 또 근거로 든 실행(운영 세션 단독 실행·LM38 AIWS 1회차)에서는 진단이 동작했다. 과거의 **모든** 실행에서 실제 러너의 임시 폴더 생성 실패가 한 번도 없었다는 것까지는 입증하지 못했다(실행 로그 전체 미확인). 다음 실행부터는 `temp=` 칸으로 실행마다 확인한다.
- 수정: 그 테스트가 stderr를 가로채서 경고가 정확히 1번 나왔는지 단언한다. 그래서 로그에는 더 나오지 않는다. `prepareTiming` 반환값에 `status`(`ok`·`off`·`failed(코드)`, 코드는 20자 상한)를 더했다.

### ③ AIWS 실행과 단독 실행의 차이 — 관측 줄 추가, 판정 미확인

- 새 `runEnvironmentText`(요약 `summary-env` 줄): node 버전, OS, 작업 폴더 이름(마지막 이름만), 실행 우선순위(`os.getPriority`), 여유 메모리 비율, 임시 폴더 상태(`temp=`), 환경 변수 개수, 몇몇 변수의 **있음/없음만** 찍는다. 대상 변수는 `PYTEST_CURRENT_TEST`(pytest 아래 실행), `PYTEST_XDIST_WORKER`, `CI`, `NODE_OPTIONS`, `PMI_TEST_TIMING_DIR`이다. 값은 경로·비밀정보가 들어 있을 수 있어 찍지 않는다. 각 값을 읽다 실패하면 `?`/`n/a`로 찍는다.
- 같은 시간에 도는 다른 프로세스 목록은 찍지 않는다. 다른 프로세스 정보를 로그로 내보내게 되기 때문이다. 대신 `cpuAvg`·`cpuMax`·`file-cpu-share`(확정일 때만)·`maxDrift`·`mem-free`를 비교 단서로 쓴다. 출처를 단정하지는 않는다.
- 판정 방법(다음 AIWS 실행, 교차 검수 1회차 F8로 정정): AIWS 로그와 운영 세션 단독 실행 로그의 `summary`·`summary-env` 줄을 비교한다.
  - `file-cpu-share`는 `file-cpu-coverage=complete`일 때만 비교에 쓴다. 이 값을 외부 부하 판정의 단독 근거로 쓰지 않는다. 테스트 파일 밖 CPU(빌드·esbuild 등)가 빠져 있기 때문이다. `cpuAvg`·`maxDrift`·느린 파일 목록과 함께 본다.
  - `partial`이면 비율은 비교하지 않고 `cpuAvg`·`maxDrift`·`mem-free`·느린 파일 목록만 비교한다.
  - 환경 칸(`priority`·`pytest`·`xdist`·`temp` 등)이 다르면 그 환경 차이를 본다.
  - 이 판정은 아직 하지 않았다. 처음 기록의 "`cpuAvg`가 높고 `file-cpu-share`가 비슷하면 외부 부하 가능성"은 불완전한 집계에서 오판할 수 있어 위 조건으로 좁혔다.

### 완료 기준 대조

| 완료 기준 | 상태 |
| --- | --- |
| 원인 판정 근거를 DEVELOPMENT_LOG에 남김 | 부분 충족: ②는 판정과 근거를 남겼다. 실제 지연(①·③)의 원인 판정은 미확인이다 |
| 확인된 원인을 고침 | 부분 충족: ②(오해를 부르는 로그)와 ①(요약 잘림)은 고쳤다. 지연 원인 자체는 확인되지 않아 고치지 않았다 |
| AIWS 테스트에서 웹 묶음이 제한 안에 통과 | 미확인: AIWS 실측값은 완료 기록 참조. 이번 변경은 실행 시간을 줄이는 변경이 아니다 |

- 테스트: `web/tests/test-timing.test.mjs` 새 3개(`LM39 endLabel …`, `LM39 run environment line …`, `LM39 summary lines …`)와 기존 2개 보강(prepareTiming 경고 가로채기·`status`, 실제 러너 제한 초과의 마지막 3줄 요약 단언). `tests/test_web_suite.py` 새 3개(`test_failure_message_ends_with_timing_summary`, `test_timing_summary_bounds_and_missing`, `test_timeout_message_ends_with_timing_summary`). 실행 결과: AIWS 실측값은 완료 기록 참조(직접 실행 안 함). 미확인: 타입 검사·lint, 실제 300초 초과 상황의 AIWS 출력 끝부분.
- 교차 검수 1회차(FAIL, F1~F11) 반영 테스트:
  - `test-timing.test.mjs` 새 2개: `LM39 file CPU share is printed only when every process gave a final CPU value`(완료·확정 안 됨·마커 없음), `LM39 real runner normal exit: summary is last, …`(실제 러너 정상 종료 3줄, 진단 끔 2줄). 기존 `LM39 summary lines …`는 `partial` 기대로 고쳤다.
  - `test_web_suite.py` 새 3개(매개변수 포함 4건): `test_success_records_summary_and_failure_paths_record_too`, `test_conftest_collects_only_well_formed_summaries`, `test_real_pytest_output_tail_keeps_summary`(실패·통과).
  - 실행 결과: AIWS 실측값은 완료 기록 참조.
- 교차 검수 2회차(FAIL) 반영 테스트:
  - `test-timing.test.mjs` 새 1개: `LM39 review 2: a normal exit mixed with lost or missing markers never prints a share`. 정상 종료 1개에 다음 경우를 섞어 확인한다: 파일 수 부족, 시작·종료 마커 손상, 마커 없는 보고서 이벤트, 이상한 기대 수(없음·음수·소수·NaN·무한대·문자열).
  - 기존 `LM39 file CPU share …`·`LM39 summary lines …`에 `expectedFiles`를 넘기고, 기대 수가 없는 경우를 더했다.
  - `test_web_suite.py`: `test_conftest_collects_only_well_formed_summaries`에 상한 일치, 최대 길이 요약 무손실, 4줄 이상일 때 마지막 3줄 확인을 더했다. `test_real_pytest_output_tail_keeps_summary`는 자른 요약 3줄이 훅 구역과 끝 3000자에 줄 단위로 순서대로 남는지 단언한다.
  - 실행 결과: AIWS 실측값은 완료 기록 참조.

## 2026-12-18 · LM35 선수 로스터 팀·선수 이름 검색

- 근거: 2026-12-17 대표 PC 시험 의견 "팀과 선수를 직접 찾기 힘들다"(ROADMAP LM35).
- 새 `web/app/roster-search.ts`:
  - `normalizeRosterQuery(raw)`: 문자열이 아니면 빈 값. NFKC(분해된 한글 결합·전각 영문 변환) → `en-US` 소문자 → 공백 묶기·앞뒤 제거 → 40자(코드 포인트)상한(`MAX_ROSTER_QUERY_LENGTH`).
  - `searchRoster(index, teams, raw)`: 기존 `buildRosterIndex` 결과(슬롯 선택칸과 같은 관측 선수, 중복 관측 선수 제외)만 쓴다. 선수 이름·팀 이름 부분 일치. 팀 이름이 맞으면 그 팀 선수를 모두 보인다. 결과는 선수 이름 일치 먼저, 그다음 팀 이름·역할 순서·이름·ID 순. 30명 상한(`MAX_ROSTER_SEARCH_RESULTS`), `total`은 전체 수. 상태는 `EMPTY_QUERY`·`NO_MATCH`·`MATCH`. 이름은 맞지만 고를 수 있는 선수가 없는 팀도 `player_count: 0`으로 알린다. 깨진 팀 행(null·문자열 아닌 ID·이름)은 건너뛴다.
- `roster-workshop.tsx` 새 `RosterSearch`: 가상 로스터 편집 화면의 두 팀 편집칸 바로 위에 '팀·선수 찾기' 검색칸(`type="search"`, `maxLength` 40)을 둔다.
  - 빈 칸: 입력 안내. 결과 없음: "“…”와 맞는 팀·선수가 없습니다. 철자를 확인하거나 더 짧게 입력해 보세요. 지금 자료에 관측된 선수만 찾습니다." 30명 넘으면 "앞의 30명만 보입니다".
  - 결과마다 '블루/레드 ○○ 역할에 넣기' 버튼(관측 역할이 5개 역할 중 하나일 때만). 기존 선택칸과 같은 `choose` 검사(시즌 선수 충돌·이동 안내·기기 저장)를 그대로 탄다. 이미 그 자리에 있으면 '…에 있음'으로 비활성. 화면이 잠겼거나 파일을 읽는 중·복원 전이면 비활성.
  - 안내 문단은 `role="status"`가 아니라 `aria-live="polite"`다. 기존 e2e가 로스터 안의 status를 찾기 때문에 새 status를 만들지 않았다.
  - `roster-workshop.css`에 `.roster-search*` 규칙(기존 `--studio-*` 색 변수만 사용).
- 그대로: 로스터 자료·저장 형식·파일·밴픽·분석, 의존성.
- 테스트: 새 `web/tests/roster-search.test.mjs`(7개, `shared-vite.mjs` 공용 서버, package.json `test` 목록에 추가), 새 e2e `web/tests/e2e/roster-search.spec.mjs`(2개, 아래 1회차에서 1개 추가). 실행 결과: AIWS 실측값은 완료 기록 참조. 미확인: 타입 검사·lint, 실제 화면(다크·모바일), `sampleReport`로 `RosterWorkshop` 서버 렌더링이 오류 없이 되는지(테스트가 처음 확인함), 초성 검색(범위 밖, 미지원).
- 교차 검수 1회차 반영:
  - 렌더링 테스트 전제 오류 정정: `sampleReport`는 T1에만 `player_profiles`가 있어 "선수 있는 팀 2개 이상" 단언이 렌더링 전에 실패하는 구조였다. 이제 선수 있는 팀 1개(T1)와 ID가 다른 팀 1개를 고른다. 검증 내용은 그대로다.
  - e2e 1개 추가: 레드 선수를 검색해 '블루 … 넣기'를 누르면 블루 슬롯에 들어가고 레드 슬롯은 비며, '옮겼습니다'·기기 저장 안내가 나오고 버튼이 '블루 …에 있음'으로 바뀌는지 확인한다.
  - 시즌 선수 충돌 거부는 버튼 경로 테스트를 더하지 않았다. 버튼은 선택칸과 같은 `choose`를 부르고, e2e에서 시즌 자료를 불러와 배정하는 준비가 길다. 버튼 경로의 시즌 충돌 거부는 미검증이다.
- AIWS 테스트 1회차(교차 검수 2회차 PASS 뒤) 실패: 웹 단위 테스트 묶음이 300초 제한을 넘어 강제 종료됐다. 실패 줄은 `test_web_suite.py::test_web_suite_passes` 하나다(pytest 나머지는 통과).
  - 받은 출력 끝부분에는 단언 실패(✖)가 없다. 앞부분은 받지 못해 미확인이다.
  - 진단 힌트(`[test-timing]`)에 종료 마커가 없는 프로세스 기록으로 `team-selection-flow`(마지막 기록 `state=test-running`)·`solo-review-autosave`·`solo-review-retention`·`solo-role-candidates`가 나온다. 보고 시점에는 모두 `live=no`였으므로 "끝나지 않은 프로세스"라고 확정할 수 없고, 종료 경위는 미확인이다. `state=test-running`은 마지막 진행 기록일 뿐이다. 네 파일 모두 LM35 이전부터 있던 파일이다. 받은 출력에 `roster-search.test.mjs`는 나오지 않는다. 다만 이것만으로 이 파일의 정상 종료나 시간 영향 없음을 판단할 수는 없다.
  - 원인은 미확인이다. 평소 묶음 전체 실행 시간, LM35 새 파일의 소요 시간·종료 여부, 동시 부하 여부도 모두 미측정·미확인이다.
  - 코드·테스트는 바꾸지 않았다(원인 수정 아님, 기록만 추가). 이번 출력에서 LM35 코드나 테스트의 결함을 가리키는 근거를 찾지 못했다. 기존 설정 그대로의 재실행은 AIWS의 승인된 재실행 절차를 따른다(사용자 결정 대상 아님, 교차 검수 3회차 지적으로 '지금 결정 필요' 철회). 시간 제한 변경·묶음 나누기·테스트 제외는 운영 세션이 정할 별도 제안이며, 이것으로 해결될지도 미확인이다.

## 2026-12-18 · LM31 개발자 용어·긴 안내문 정리, 시즌 목록에서 자료 없는 연도 제외

- 범위(ROADMAP LM31): 화면의 개발자 용어를 LoL 사용자 말로 바꾸거나 '고급' 접기로 옮김. 긴 안내문은 "실제 경기 예측 아님" 뜻을 지키며 줄임. 시즌 선택 목록에서 `NOT_LOADED` 연도 제외. 계산·저장 형식·링크 형식은 바꾸지 않았다(문구와 표시만).
- 시즌 목록: `web/app/season-player-cards.ts`에 `loadedSeasonYears(catalog)`(`status === "LOADED"`이고 정수인 연도만, null·배열 아님·형식 틀린 행은 건너뜀)와 `shownSeasonYear(years, chosen)`(목록에 없으면 첫 연도, 빈 목록이면 null)를 더했다. `season-lineup-panel.tsx`는 이 목록만 옵션으로 보이고 '자료 미확보' 표시를 없앴다. 볼 연도가 없으면 선택을 끄고 "아직 볼 수 있는 시즌 자료가 없습니다."를 보인다. 별도 허용 목록이 없어서 카탈로그에서 연도가 `LOADED`로 바뀌면 자동으로 목록에 나타난다. 카탈로그 검증 규칙(`parseSeasonCardCatalog`)은 그대로다.
- 판단 근거: '골드'·'오브젝트'는 LoL 사용자가 바로 아는 말이라 그대로 쓰고, 앞에 '가상'을 붙여 실제 경기 수치가 아님을 드러냈다. '시드'는 '재현 번호'로 통일했다(이미 입력란 이름에 쓰던 말).
- 바꾼 문구 표:

| 이전 | 바꾼 뒤 | 위치(대표) |
|---|---|---|
| 모델 자원 | 가상 골드 (결과 칸은 '가상 골드 (실제 골드 아님)') | experiment-replay-panel·batch·comparison(-history)·resource-history·result-text·comparison-text |
| 추상 오브젝트 | 가상 오브젝트 | experiment-replay-panel·event-log·comparison·result-text |
| 가정 실험 (제목·버튼·재생 영역·요약 복사) | 가상 경기 (예: '가상 경기 실행', '가상 경기 재생', '가상 경기 요약 복사', 머리 줄 `[가상 경기 요약]`) | experiment-replay-panel·result-share-panel·result-text·input-link-panel·link-notice·draft-lab·simulation-example·simulation-readiness-panel·draft-practice-library-panel |
| 재현 번호 (시드) / 시드 / 고정 시드 / seed | 재현 번호 / 고정 재현 번호 | experiment-replay-panel·replay(오류 문구)·comparison(-text)·result-text·fixed-input·input-link-panel·link-notice·simulation-core |
| 추상 규칙 | 정해진 규칙 | experiment-replay-panel·result-text·fixed-input |
| 혼합 명단을 고정 참고 문맥으로 가정 실험에 사용 | 혼합 명단을 참고용으로 가상 경기에 사용 | simulation-readiness-panel |
| JSON 내보내기 / 검증 기록 JSON 내보내기 / 현재 JSON 내보내기 | 파일로 저장 / 검증 기록 파일로 저장 / 현재 연습 파일로 저장 | radar-dashboard·national-team-panel·player-practice-panel |
| 관측 문맥 개발자 값(context_key·digest·cutoff·analysis_as_of) | '고급: 자료 확인 값' 접기 안으로 이동 | roster-observation-panel |
| 시즌 선택 '20xx · 자료 미확보' 옵션 | 목록에서 제외 | season-lineup-panel |

- 줄인 안내문: 시뮬레이션 '모델 설명'(2문단), 시즌 선수 패널 첫 안내(4문장 → 2문장), 연습 보관함 안내(5문장 → 3문장), 관측 문맥 안내·카드 안내, 혼합 명단 안내, 링크 경고. "실제 경기 예측 아님", "결과는 저장되지 않음", "링크에 실행 원본·선수 정보 없음", "시즌 선수 실력은 계산하지 않음"은 남겼다.
- 그대로 둔 것: '모델 킬'·'모델 내부 승자'(LM19 단언 고정), 결과 경계 안내 문구(여러 테스트가 단언), 대회 시드를 뜻하는 worlds-preparation '시드', `player-season-panel.tsx`의 '2014년 이후 자료를 순차 확보 중'(LM31 대상 화면 밖, e2e 단언 있음), 가져오기 버튼 이름('JSON 가져오기'·'샘플 JSON').
- 테스트: `web/tests/season-player-cards.test.mjs`에 3개 추가(목록 함수 입력 경계, 표시 연도 대체, SeasonLineupPanel 서버 렌더링에서 2015·2022·2026만 옵션이고 '자료 미확보' 없음, 전부 NOT_LOADED면 안내 표시). 문구 단언 갱신: 단위 `experiment-replay`·`experiment-comparison-history`·`experiment-comparison-text`·`experiment-result-text`·`mixed-result-text`·`experiment-event-log`·`experiment-resource-history`·`rendered-html`(JSON 내보내기 → 파일로 저장)·`draft-assumption-suggestion`, e2e 14개(`재현 번호` 입력란 이름, 혼합 확인란, 요약 복사 버튼, `고정 재현 번호`, `roster-season-slots` 경계 문장 등). 실행 결과: AIWS 실측값은 완료 기록 참조(직접 실행 없음).
- 미확인: 복사 글 길이 상한(2000·6000·2400자) 여유(용어가 몇 글자 늘어남), 실제 화면 줄바꿈·접기 표시, grep에 안 잡히는 e2e 숨은 의존, 타입 검사·lint.

## 2026-12-18 · LM38 웹 단위 테스트 묶음 실행 시간 단축 — `rendered-html.test.mjs` 공용 준비 재사용, 후속으로 상위 파일 5개 Vite 서버 재사용

- 배경: LM30 운영 세션 단독 실행에서 웹 묶음이 273.5초였다(300초 제한까지 약 26초). 가장 느린 파일은 `web/tests/rendered-html.test.mjs`(126.8초, 52개)였다(운영 세션 실측, 이 작업에서 다시 재지 않음).
- 확인한 반복(코드 읽기 기준):
  - 테스트 35개가 각자 `createServer`로 Vite SSR 서버를 새로 띄우고 닫았다. 옵션 35개는 모두 같다(`root`·`configFile: false`·`publicDir: false`·`middlewareMode`·`appType: "custom"`·`logLevel: "silent"`). 서버마다 같은 모듈(`draft-agent.ts`·`draft-lab.tsx`·React 등)을 처음부터 다시 변환하고 파일 감시를 새로 시작한다.
  - `render()`는 호출마다 `dist/server/index.js`에 새 쿼리 문자열을 붙여 Worker 번들 전체를 다시 불러왔다(파일 안 `render(` 호출 약 20곳, 반복문 포함 실제 횟수는 더 많음). 불러온 번들은 프로세스가 끝날 때까지 메모리에 남는다.
  - 다른 웹 테스트 파일은 대부분 Vite 서버를 파일당 1개만 띄운다(`createServer(` 검색: `rendered-html` 35회, 나머지는 파일당 1~3회). 정정: 이 검색은 글자 수만 센 것이다. `withVite()`처럼 감싼 함수 안의 `createServer` 1곳이 테스트마다 서버를 새로 띄우는 파일이 있었다(아래 후속 구현).
- 바꾼 것(최초 구현, `web/tests/rendered-html.test.mjs`만. 후속 범위는 아래 '후속 구현'):
  - `openVite()`: 파일 안에서 Vite 서버를 처음 쓸 때 한 번 띄우고 같이 쓴다. 시작이 실패하면 실패 결과를 남기지 않아 다음 테스트가 `createServer`를 다시 부른다(같은 이유로 또 실패할 수 있고, 성공은 보장하지 않음). 돌려주는 객체의 `close()`는 아무 일도 하지 않는다. 그래서 기존 `finally { await vite.close(); }`는 그대로 두었다. 실제 종료는 파일 끝 `after()`에서 한 번 한다(시작 실패였으면 닫을 것이 없어 건너뜀).
  - `render()`: Worker 모듈을 파일당 한 번만 불러온다. 불러오기가 실패하면 다시 평가하지 않는다. 같은 주소의 실패한 모듈은 Node 모듈 캐시에 남아, 뒤 `render()` 호출도 같은 오류로 실패한다(재시도 없음). 요청(`Request`)·환경 객체는 예전처럼 호출마다 새로 만든다.
  - 35곳의 `createServer({...})`를 `openVite()`로 바꿨다. 옵션은 상수 `VITE_SSR_OPTIONS` 하나로 모았고 값은 같다.
- 그대로: 테스트 52개 이름·순서·단언·건너뛰기 조건, 시간 제한(300초·900초), `NODE_TEST_FLAGS`, `package.json` 테스트 목록, 제품 코드, 파일 분할 없음.
- 공유해도 되는지 본 근거(코드 읽기 기준, 실행 확인 아님): 이 파일의 테스트는 `vite.ssrLoadModule`·`vite.close`만 쓴다. 전역 객체·`process.env`를 바꾸는 곳이 없다. `web/app`의 모듈 수준 상태는 대부분 입력 객체별 `WeakMap` 캐시나 고정 목록이다. `usage-analytics.ts`의 `memoryOptOut`은 사용자 조작 때만 바뀌는데 이 파일은 조작하지 않는다. 예전 `render()`도 같은 밀리초 안의 두 호출은 같은 모듈을 썼다(`Date.now()` 쿼리).
- 위험: 공유 서버·Worker 번들로 불러온 모듈 상태도 테스트끼리 공유된다. 그래서 테스트 사이에 상태 영향이 생길 수 있고, 기존 단언만으로 그런 영향을 모두 잡는다고 보장할 수 없다(앞 테스트가 만든 상태가 뒤 테스트의 결함을 가릴 수도 있음). 실제 상태 오염 여부는 미확인이다.
- 교차 검수 1회차 반영(위 설명은 정정됨): 처음 기록의 "Worker 불러오기 실패는 저장하지 않아 다시 시도한다"는 틀렸다. ESM은 같은 주소의 실패를 캐시에 남기므로 다시 평가되지 않는다. 그래서 Worker 쪽 실패 초기화 코드를 지웠다. "공유 상태 영향은 단언 실패로 드러난다"도 보장이 아니어서 위처럼 고쳤다. 공용 준비의 시작·종료·실패 경로를 직접 확인하는 테스트는 없다(테스트 개수를 바꾸지 않는다는 완료 기준 때문에 더하지 않음, 미검증).
- 실행 결과: AIWS 실측값은 완료 기록 참조. 이 세션에서는 테스트를 실행하지 않았다. 시간 절감 폭과 완료 기준(단독 실행 200초 이하) 충족 여부는 미측정이다.
- AIWS 테스트 1회차 실패(교차 검수 PASS 뒤): pytest `test_web_suite_passes`가 다시 웹 묶음 300초 제한 초과로 실패했다. 받은 출력 끝부분에 단언 실패는 없다. 출력에서 읽은 것:
  - `SLOW_FILE` 상위 3개는 `draft-exchange`(33.5초)·`locale`(30.7초)·`roster-observation-practice`(30.3초)다. 셋 다 이 회차에 바꾸지 않은 파일이다. (이전 판의 "Vite 서버를 파일당 1개만 쓴다(코드 확인)"는 틀렸다. `draft-exchange`는 2개, `locale`은 4개를 만들었다. 아래 후속 구현 참조.)
  - `rendered-html.test.mjs`는 목록에 없다. `test-timing.mjs:snapshot()`은 시작·종료 표지가 모두 잡힌 프로세스만 순위에 넣는다. 그래서 실제로 끝났어도 종료 표지가 빠지면 목록에 없을 수 있다. 이 파일의 종료 여부·종료 표지 수집 여부·소요 시간은 모두 미확인이다(시간 상한을 추정할 수 없음).
  - 제한 시각에 `season-*` 파일 3개는 `state=unknown`, 진행 자료 없음, `live=no`였다. 이것이 시작 단계였다는 뜻은 아니다(실제 실행 상태 미확인). `MACHINE_LOAD`는 관측 최고 CPU 98%·동시 4개·8코어였다.
  - pytest 전체는 428.02초였다. 웹 러너 제한 300초와의 산술 차이는 약 128초다. 이 차이는 빌드·Python 테스트만의 실측이 아니다(수집·프로세스 준비·종료·진단 시간도 들어갈 수 있음). 그래서 다른 실행의 같은 계산값과 비교해 원인 근거로 쓰지 않는다.
  - 판단: 높은 CPU 사용이 관측됐다. 초과 원인(이 묶음 자체의 비용인지 다른 작업의 영향인지)은 미확인이다. `rendered-html` 분할 후보 철회와 다음 최적화 대상 확정은 전체 진단 기록 확인 전까지 보류했다. 이번 회차에는 코드를 바꾸지 않았다.
  - 정정(교차 검수 3차 지적): 이 항목의 이전 판은 "끝났다면 33.5초 이하", "시작 단계", "빌드와 Python에 약 128초, 단독 실행보다 약 5배 느림", "기계 전체 부하 문제", 운영 세션 단독 실측을 '지금 결정 필요'로 올림이라고 적었다. 앞의 넷은 근거가 부족해 위처럼 고쳤다. 마지막 것은 이미 완료 기준이 정한 검증이라 결정 요청이 필요 없었다(아래 운영 세션 측정으로 해소).
- 운영 세션 단독 측정(2026-12-18, 선택 A): `rendered-html.test.mjs`는 테스트 52개·단언 호출 1045개로 변경 전과 같고, 시간도 크게 줄었다(운영 세션 판정 "개선 유효"). 웹 묶음 전체는 완료 기준 200초를 넘었다(수치는 운영 세션 기록·AIWS 완료 기록 참조). 운영 세션은 상위 느린 파일들의 공통 준비 비용을 같은 방식으로 줄이라고 지시했다.
- 후속 구현(Codex, 운영 세션 지시):
  - 새 `web/tests/shared-vite.mjs`: `openVite()`가 같은 옵션(`root`=`web/`, `configFile: false`, `publicDir: false`, `middlewareMode`, `appType: "custom"`, `logLevel: "silent"`)의 Vite 서버를 파일(프로세스)당 1개 띄워 같이 쓴다. 시작 중인 Promise도 공유한다. 시작이 실패하면 초기화해서 다음 호출이 다시 시도한다(성공 보장 없음). 돌려주는 `close()`는 아무 일도 하지 않고, 실제 종료는 모듈의 `after()`에서 한다. 종료 실패는 훅 실패로 전달한다. 입력 인자는 없다.
  - 교체한 파일 5개: `team-selection-flow`(서버 준비 9회), `locale`·`legal-notice`(각 4회), `feed-display-label`(3회), `draft-exchange`(2회). 정상 실행에서 서버 준비는 합계 22회에서 5회로 준다(코드 구조 기준). 이전 기록의 "`draft-exchange`·`locale`은 Vite 서버를 파일당 1개만 쓴다"는 틀려서 정정한다.
  - 그대로 둔 것: 이미 파일당 서버 1개인 `solo-draft-explanation`·`practice-rename`·`roster-observation-practice`. 테스트 선언·단언·건너뛰기 조건, 시간 제한, `package.json` 테스트 목록, 제품 코드. 파일 감시 끄기(`server.watch`)는 설치된 Vite에서 모듈 캐시 끄기 경로와 이어져 있어 적용하지 않았다.
  - 위험: `rendered-html`과 같다. 파일 안 테스트끼리 모듈 상태를 공유하며, 기존 단언이 그 영향을 모두 잡는다는 보장은 없다(오염 여부 미확인). 공용 도우미의 시작·종료·실패 경로를 직접 확인하는 테스트는 없다(미검증).
  - 실행 결과: AIWS 실측값은 완료 기록 참조. 후속 변경 뒤 200초 기준 충족 여부는 미측정이다(운영 세션 단독 재측정으로 판정).

## 2026-12-18 · LM30 '연구 자료 · 검증 상태' 화면을 일반 사용자 메뉴에서 숨김(기본 꺼짐)

- 배경: 2026-12-17 대표 승인("ㅇㅇ"). 검증 상태(`/proof/`) 화면은 제출·검토용 자료라 일반 사용자 메뉴에서 뺀다. 자료·문서 파일은 저장소에 그대로 둔다.
- 새 `web/app/proof-launch.ts`: 빌드 변수 `VITE_PROOF_ENABLED`. 정확히 `true`(대소문자·앞뒤 공백 무시)만 켜고, 그 밖의 값은 모두 끈다. 기본은 꺼짐이다. 순수 판정 함수 `proofEnabled(raw)`, 상수 `PROOF_ENABLED`·`PROOF_UNAVAILABLE_TITLE`·`PROOF_UNAVAILABLE_DETAIL`이 있다. LM23 `creator-launch.ts`와 같은 방식이다. 빌드·배포 설정에는 변수를 넣지 않았다.
- 꺼지면 빠지는 것:
  - 위쪽 헤더 '연구 자료' 메뉴의 '검증 상태' 링크(`workspace-header.tsx`).
  - 아래쪽 '전체 메뉴'의 '검증 상태' 링크(`app-navigation.tsx`).
  - 밴픽 화면 상세 분석 탭의 '예측 검증 결과' 링크와 '검증 경계' 안내 끝의 '현재 제품 검증 상태 →' 링크(`draft-lab.tsx`). '검증 경계' 안내 문장은 그대로다.
  - `/proof/` 직접 접속: 제출 화면(`SubmissionProof`) 대신 짧은 안내('이 화면은 일반 메뉴에서 제공하지 않습니다'), 모의 밴픽으로 가는 링크, Riot 고지만 보인다(`radar-dashboard.tsx`).
- 그대로: `submission-proof.tsx`, `app/proof/page.tsx`, 정적 진입 `static-site/proof/index.html`(제목·OG 포함), 빌드 입력 목록, 이용 통계의 경로 허용 목록, 문서 파일. 변수를 `true`로 켠 빌드에서는 예전 화면과 링크가 모두 돌아온다(코드 경로 기준, 켠 빌드 실행은 미확인).
- 손대지 않음: 어느 경로도 렌더링하지 않는 `product-home.tsx`의 검증 링크 3개와 `home-intent.ts`의 '검증' 검색어. 헤더 메뉴 설명 '상대 분석·메타·검증 자료' 문구.
- 테스트:
  - 새 `web/tests/proof-launch.test.mjs`(2개, package.json 추가). 스위치 판정 경계값과 아래 메뉴의 검증 링크 유무(ko·zh-CN)를 본다.
  - `rendered-html.test.mjs`: 새 LM30 테스트 1개(꺼진 빌드 전용). 7개 경로에 검증 링크·제출 화면이 없는지, `/proof` 안내, 소스 조건을 본다. 기존 홈·`/draft` 메뉴 단언은 변수 조건으로 바꿨다. 제출 화면 테스트("server-renders a truthful submission proof …")는 켠 빌드에서만 돌아서 기본 실행에서 건너뜀이 1개 는다.
  - `workspace-header.test.mjs`: 헤더 메뉴 기대 목록을 변수 조건으로 바꾸고, 꺼진 빌드에서 검증 링크·라벨이 없음을 단언한다.
  - 실행 결과: AIWS 실측값은 완료 기록 참조. 켠 빌드 실행·타입 검사·lint·e2e·실제 화면: 미확인.
- 교차 검수 1회차(PASS) 설명 정정: 위 '정확히 `true`'는 '앞뒤 공백과 대소문자를 무시한 문자열 `true`'라는 뜻이다(`TRUE`·` True `도 켜짐, 테스트에 명시). `/proof/` 안내 화면에도 공통 헤더와 아래 메뉴는 그대로 보인다. 안내·모의 밴픽 링크·Riot 고지는 제출 본문 자리를 대신한다.
- AIWS 테스트 1회차 실패: pytest `test_web_suite_passes`가 웹 단위 테스트 전체 300초 제한 초과로 실패했다(LM27·LM29와 같은 증상). 받은 출력 끝부분에는 단언 실패(✖)가 없다. `[test-timing]` 단서는 `SLOW_FILE`(`draft-exchange.test.mjs` 30.5초), 강제 종료 때 실행 중이던 `rendered-html.test.mjs`의 기존 테스트 "replays the standard 20-turn draft …"(4.6초째), 진행·종료 표지가 없고 생존 확인이 `live=no`인 3개 파일(시작 단계에서 멈췄는지는 확정 못 함, 2회차에서 표현 정정), `MACHINE_LOAD`(CPU 99%, 동시 4개, 8코어)였다. 이번에 더한 LM30 테스트가 원인이라는 근거는 출력에 없다(원인 미확인). 다만 이번 변경이 늘린 중복 작업 횟수를 줄였다(시간 절감 효과는 미측정).
  - `rendered-html.test.mjs` LM30 테스트: 경로마다 한 번만 렌더링하고 `/proof`·`/draft` 결과를 다시 쓴다(Worker 다시 불러오기 9회 → 7회). 단언은 그대로다.
  - `proof-launch.test.mjs`: 두 테스트가 Vite 서버 하나를 같이 쓴다(`before`/`after`, 서버 시작 2회 → 1회). 단언은 그대로다.
  - 시간 제한(300초·900초)·테스트 플래그·제품 코드는 바꾸지 않았다. 같은 초과가 또 나오면 시간 제한 조정이나 묶음 나누기를 운영 세션이 정해야 한다(LM37 진단 로그로 판정).
- AIWS 테스트 2회차 실패: 다시 웹 단위 테스트 전체 300초 제한 초과다. 받은 출력 끝부분에 단언 실패(✖)는 없다. 단서는 다음과 같다.
  - `SLOW_FILE`: `draft-exchange.test.mjs` 32.8초, `locale.test.mjs` 32.1초, `mixed-simulation-input.test.mjs` 31.1초. 셋 다 LM30이 손대지 않은 파일이다.
  - 강제 종료 때 실행 중이던 테스트: `rendered-html.test.mjs`의 기존 "launch checklist: room entry stays 'preparing' …"(14.4초째)와 `roster-observation-context.test.mjs`의 기존 테스트.
  - 진행 표지가 없는 파일 2개(`live=no`), `MACHINE_LOAD`(CPU 100%, 동시 4개, 8코어).
  - 1회차와 멈춘 지점이 다르고, 걸린 테스트는 모두 LM30 이전부터 있던 것이다. LM30 테스트가 원인이라는 근거는 출력에 없다(원인 미확인).
  - 이번 회차에는 코드를 바꾸지 않았다. 남은 방법은 시간 제한 조정·묶음 나누기·운영 세션 직접 실행처럼 테스트 운영 방식을 바꾸는 것뿐인데, 이는 운영 세션이 정하기로 되어 있다(LM29·LM37). 그래서 '지금 결정 필요'로 올렸다.
  - 설명 정정(교차 검수 2회차 지적): 1회차의 '시작 단계 3개 파일'은 '진행·종료 표지가 없고 `live=no`인 파일'로 고쳤다. `proof-launch.test.mjs` 주석의 '서버 시작이 느린 부분'은 '시간 절감 미측정'으로 고쳤다.
- 운영 세션 진단 반영(2026-12-18). 위 1·2회차의 "원인 미확인", "LM30 테스트가 원인이라는 근거 없음", "단언 실패 없음"은 아래로 정정한다:
  - 300초 초과 원인: 같은 시간에 다른 AIWS 프로젝트가 `pytest -n 4`(1832초)를 돌려 CPU를 나눠 썼다. 그래서 파일 전체가 2.5~3배 느려졌다(운영 세션 판정, LM37 진단 근거). 시간 제한·묶음 구성은 바꾸지 않는다. 2회차에 올린 '지금 결정'(A·B·C)은 운영 세션이 "A·B 선택 안 함, C 아님"으로 답했다.
  - 실제 실패 1건(시간 초과 아님, 운영 세션이 Hub 작업 0에서 `npm --prefix web test` 직접 실행해 발견): `web/tests/locale.test.mjs` "navigation renders Korean by default and Chinese only when the provider is set to zh-CN"이 zh-CN 아래 메뉴에 `space.PROOF` 라벨이 있다고 기대했다. LM30이 기본 메뉴에서 검증 화면을 뺐으니 LM30 때문에 깨진 것이다. 1회차에 검증 링크를 기대하는 테스트를 찾을 때 이 파일을 빠뜨렸다.
  - 수정: 이 테스트에 `PROOF_ON`(`VITE_PROOF_ENABLED`, `proof-launch.ts`와 같은 판정)을 두었다. 켠 빌드에서는 예전처럼 zh-CN 번역 라벨 `space.PROOF`가 메뉴에 있는지 확인한다. 기본 빌드에서는 ko·zh-CN 메뉴 모두에 검증 라벨과 `proof/` 링크가 없음을 단언한다. 한글 잔존 금지·두 언어 href 동일·잘못된 언어 대체 단언은 그대로다.
  - 같은 원인 재확인: `web/tests` 전체를 `space.PROOF`·'검증 상태'·'验证状态'·`"PROOF"`·`proof/`·'예측 검증 결과'·'제품 검증 상태'로 grep했다. 남은 결과는 다음과 같고, 조건 없이 메뉴에 검증 항목을 기대하는 단언은 더 발견하지 못했다(grep·코드 읽기 기준, 실행 확인 아님. 교차 검수 3회차 지적으로 표현을 좁힘).
    - 이미 조건화한 곳: `rendered-html`·`workspace-header`·`proof-launch`.
    - 경로·정적 파일 확인만 하는 곳: `brand`·`pages-build`·`usage-analytics`·`rendered-html`의 경로 해석.
    - 현재 화면 값으로만 쓰는 곳: `creator-launch`, e2e `creator-off`(크리에이터 항목만 확인).
  - 켠 빌드(`VITE_PROOF_ENABLED=true`)로 실행한 적은 없다(미확인).
- AIWS 테스트 3회차(locale 수정 뒤, 2026-12-18): 다시 웹 묶음 300초 제한 초과다. 받은 출력 끝부분에 단언 실패(✖)는 없다. 제한에 걸렸을 때 실행 중이던 것은 `rendered-html` "builds deterministic creator scenes …", `solo-draft-explanation` "real feed …", `solo-fearless-denial` "seven opponents …", 그리고 불러오는 중이던 `solo-draft`다. 모두 LM30이 건드리지 않은 기존 테스트다. `solo-fearless-denial`은 제한 2.6초 전에야 시작했으니 묶음이 끝까지 가지 못했다.
  - 확인한 것: 새 `proof-launch.test.mjs`는 `after`에서 Vite 서버를 닫는다(`vite?.close()`). 그래서 이 파일이 프로세스를 붙잡는다는 근거는 찾지 못했다. 받은 출력은 끝부분뿐이라 이 파일의 종료 표지는 미확인이다.
  - 판단: 코드로 고칠 단언 실패가 없다. 시간 제한·묶음은 운영 세션 지시대로 바꾸지 않았다. 코드·테스트는 바꾸지 않고 기록만 더했다. 이번 실행 때도 다른 프로젝트가 동시에 돌고 있었는지는 미확인이다.

## 2026-12-18 · LM37 웹 묶음 300초 제한 초과 원인 조사 — 파일별 시간 진단 출력 추가

- 배경: LM27·LM29가 AIWS 테스트에서만 `test_web_suite_passes`가 멈췄다(운영 세션 단독 실행은 175~196초). 300초는 `web/scripts/run-unit-tests.mjs`의 `DEFAULT_DEADLINE_MS`(`node --test` 전체 제한)이고, 900초는 `tests/test_web_suite.py`의 `WEB_TIMEOUT_SECONDS`다. 둘 다 그대로 두었다. `NODE_TEST_FLAGS`(동시 4개, 테스트당 120초)와 종료 코드(시간 초과 124)도 그대로다.
- 원인 판정: **아직 미확인.** 이번 작업은 다음 AIWS 실행에서 원인을 가를 진단 출력만 넣었다. 판정은 그 실행 로그를 보고 한다.
- 왜 두 가지 자료를 쓰나: node:test는 보고 순서를 지키려고 파일별 이벤트를 모아 두었다가 보낼 수 있다. 그래서 리포터가 이벤트를 받은 시각은 실제 시각이 아니다. 실제 시각은 각 테스트 파일 프로세스가 직접 남긴다.
  - 새 `web/scripts/test-timing-probe.mjs`(`--import`로 각 파일 프로세스에 로드): 시작할 때 `start-<pid>.json`, 끝날 때 `exit-<pid>.json`을 실행마다 새로 만든 임시 폴더(`PMI_TEST_TIMING_DIR`)에 쓴다. 임시 파일에 쓴 뒤 이름을 바꾸므로 반쯤 쓴 파일을 읽지 않는다. 러너 부모 프로세스(`--test` 있음)에서는 아무것도 하지 않는다. 쓰기에 실패하면 stderr에 한 줄 남기고, 테스트 결과는 바꾸지 않는다.
  - 새 `web/scripts/test-timing-reporter.mjs`: spec 리포터 옆에 붙는 사용자 리포터다(stderr). 이벤트로는 파일별 최상위 테스트 수·실패 수·테스트 본문 시간 합(`duration_ms`, 파일 프로세스 안에서 잰 값)을 모은다.
  - 새 `web/scripts/test-timing.mjs`: 위 두 자료를 합치는 `FileTimingTracker`와 리포터 스트림·표지 쓰기·러너 보조 함수. import만 해서는 부작용이 없다.
- 출력(모두 `[test-timing]`으로 시작, 한 항목 한 줄, 제어 문자는 공백으로 바꾸고 120자에서 자름):
  - 30초마다 1줄: 경과 시간, 살아 있는 파일 프로세스 수와 각 나이, 끝난 수, 타이머 지연 최대값, 시스템 전체 CPU 사용률/코어 수.
  - 270초(제한 30초 전)에 한 번, 실행 끝에 한 번: 보고서. 프로세스 시간이 가장 긴 10개 파일(프로세스 시간·본문 시간·차이·테스트 수·실패 수·종료 코드), 살아 있는 프로세스 목록(나이·보고된 테스트 수·마지막 이벤트), 원인 단서 한 줄.
  - 러너가 제한 초과로 프로세스 트리를 끊으면 리포터도 같이 끝난다. 그래서 러너(`run-unit-tests.mjs` `main`)가 표지만으로 만든 보고서를 따로 출력한다. 이 보고서는 pytest가 보여 주는 출력 끝 80줄 안에 들어간다. 그 뒤 임시 폴더를 지운다(`pmi-test-timing-`로 시작하는 이 실행의 폴더만).
  - 원인 단서(`hints`): `SLOW_FILE`(프로세스 30초 이상), `PROCESS_OVERHEAD`(프로세스 시간 − 본문 시간 10초 이상 = import 또는 테스트 뒤 열린 핸들), `STILL_ALIVE`(60초 넘게 살아 있음 = 멈춘 테스트 또는 종료되지 않는 프로세스, 보고된 테스트 수로 구분), `MACHINE_LOAD`(타이머 지연 2초 이상 또는 CPU 90% 이상 = 동시 부하), `PROBE_MISSING`(표지 없음, 본문 시간만 표시). 단서는 볼 곳을 가리킬 뿐이고 판정은 사람이 한다.
- 끄기: `PMI_TEST_TIMING=0`이면 예전과 같은 명령(진단 인자 없음)으로 실행한다. 임시 폴더를 못 만들면 진단 없이 실행하고 이유를 한 줄 남긴다.
- 출력 형식 변화: 리포터를 명시하면 기본값이 바뀌므로 `--test-reporter=spec`(stdout)를 명시했다. 진단은 stderr로 나간다(pytest에서는 합쳐짐).
- 테스트: 새 `web/tests/test-timing.test.mjs`(15개, `package.json` test 목록 끝에 추가). 가짜 시계·가짜 표지로 단서 판정·경계값(NaN·음수·inf·bool·빈 파일 경로·깨진 JSON·pid 불일치·임시 파일·없는 폴더·Windows 대소문자)을 확인한다. 실제 `node --test` 1회로 표지 2개와 최종 보고서가 나오는지 확인한다. 실행 결과: AIWS 실측값은 완료 기록 참조.
- 미확인: 실제 300초 초과 상황에서의 출력(재현 필요), node:test가 파일별 `test:summary`를 부모 리포터로 넘기는지(넘기지 않으면 `slow-file` 즉시 줄만 빠지고 보고서는 표지로 나옴), 타입 검사·lint.
- 다음: 다음 AIWS 실행 로그의 `[test-timing]` 줄로 원인을 판정한다. 판정 전에는 시간 제한·테스트 기준을 바꾸지 않는다.
- 교차 검수 1회차(Codex FAIL) 반영 — 위 설명 중 표지·단서·테스트 수는 아래가 맞다:
  - 지적 F7/F15: 시작·종료 표지와 보고된 테스트 수만으로는 "테스트 본문이 멈춤"과 "테스트는 끝났는데 열린 핸들 때문에 프로세스가 안 끝남"을 가를 수 없었다. 부모가 이벤트를 모아 두므로 "보고된 테스트 수로 구분"이라는 처음 설명은 틀렸다.
    - 수정: 프로브가 `node:test`의 root `beforeEach`/`afterEach` 훅을 등록한다. 파일 프로세스 안에서 시작·끝난 테스트 수, 지금 실행 중인 테스트 이름과 시작 시각, 마지막 테스트가 끝난 시각, 프로세스 CPU 시간을 `progress-<pid>.json`에 쓴다. 쓰기는 상태가 바뀐 뒤 최대 0.5초마다이고, 로드 때 잡아 둔 `setTimeout`을 써서 가짜 타이머 영향을 받지 않는다. 같은 내용은 `exit-<pid>.json`에도 들어간다.
    - 리포터와 러너는 progress 표지를 exit 전까지 다시 읽는다. exit 뒤 늦게 온 progress는 무시한다.
    - 끝난 프로세스는 `after-tests=`(마지막 테스트가 끝난 뒤 프로세스가 끝날 때까지)와 `cpu=`를 보인다.
    - 끝나지 않은 프로세스는 `state=test-running`(실행 중인 테스트 이름과 경과 시간), `idle-after-tests`(마지막 테스트가 끝난 뒤 경과 시간), `no-test-started`, `unknown`(진행 자료 없음) 중 하나를 보인다.
    - 훅 등록에 실패하면 `hooks=unavailable`과 stderr 한 줄을 남긴다.
  - 지적 F8/F16: 제한 초과 때 리포터가 프로세스 트리와 함께 끝나면 타이머 지연·CPU 증거가 사라졌다.
    - 수정: 러너 `main`이 자기 프로세스에서 부하 샘플러(`startRunnerSampler`, 기본 30초 간격, unref)를 돌린다. 마감 보고서에 `load maxDrift= cpuMax= cpuLast= cores= samples=` 줄과 `MACHINE_LOAD` 단서가 남는다. 이 줄은 리포터 보고서에도 들어간다.
  - 지적 F9/F17: `alive`는 측정한 것보다 강한 말이었다. 측정한 것은 "종료 표지를 받지 못함"뿐이다.
    - 수정: 표기를 `no-exit-marker`로 바꿨다. 생존 여부는 보고서를 만들 때 `process.kill(pid, 0)`로 따로 확인해 `live=yes/no/unknown`으로 붙인다. ESRCH는 no, EPERM은 yes, 그 밖은 unknown이다.
    - `STILL_ALIVE` 단서는 `NO_EXIT_TEST_RUNNING`(60초 이상), `NO_EXIT_AFTER_TESTS`(10초 이상), `NO_EXIT_OTHER`(60초 이상)로 나눴다. 끝난 프로세스에는 `EXIT_DELAY_AFTER_TESTS`(after-tests 10초 이상)를 더했다.
    - `PROCESS_OVERHEAD`는 진행 자료가 없을 때만 쓰는 대체 단서다. 마감 보고서는 표지가 있는 모든 미종료 프로세스를 보이도록 임계값 0을 쓴다.
  - 지적 F13: CPU 사용률만으로는 외부 부하인지 이 실행의 부하인지 확정할 수 없다.
    - 부분 반영: `MACHINE_LOAD`에 `test processes peak N/C cores ≈ up to X%`(동시에 떠 있던 파일 프로세스 최대 수 ÷ 코어 수)를 함께 적는다. 이 값은 이 실행이 차지할 수 있는 상한일 뿐이다. 외부 프로그램 부하를 확정하는 측정은 없다(미확인, 판정은 사람이 한다).
  - 지적 F11/F12/F18: 두 지연 유형과 강제 종료 보고 경로를 실제로 확인하는 테스트가 없었다.
    - 수정: 러너 `main`에 테스트 전용 옵션 `deadlineMs`·`loadSampleMs`를 더했다. CLI는 기본값(300초·30초)만 쓴다.
    - fixture 테스트 ①: 테스트는 통과하고 타이머가 2.5초 동안 프로세스를 붙잡는 파일을 진단 인자와 함께 실제 `node --test`로 돌린다. `after-tests` 2초 이상이 측정되는지 확인한다.
    - fixture 테스트 ②: 별도 node 프로세스에서 러너 `main`을 6초 제한으로 돌린다. 대상은 두 번째 테스트가 60초 동안 멈추는 파일과, 테스트는 통과했지만 `setInterval`이 남는 파일이다. 종료 코드 124, 마감 보고서의 `state=test-running … current="hangs here"`와 `state=idle-after-tests … finished=1`, `live=`, `load` 줄, 두 `NO_EXIT_*` 단서, 보고서가 시간 초과 메시지보다 앞에 나오는지를 확인한다.
  - 테스트: `web/tests/test-timing.test.mjs`를 새 형식에 맞게 다시 썼다(총 22개). 새로 다루는 것은 진행 상태, 깨진 progress 표지, exit 뒤 늦은 progress, 경계값 10초, liveness, 러너 샘플러(stop 멱등), 러너 테스트 전용 옵션 검증(0·NaN·음수·소수·null → 종료 코드 2), fixture 2개다. 실행 결과: AIWS 실측값은 완료 기록 참조.
  - 미확인: root 훅이 `--import` 프로브에서 모든 파일에 실제로 걸리는지(fixture ①·②가 확인), Windows에서 `taskkill /T` 뒤 `live=` 값, 실제 300초 상황의 출력.
- 교차 검수 2회차(Codex FAIL) 반영. 위 1회차 설명 가운데 "0.5초마다 쓰기", `after-tests=`·`idle-after-tests`·`EXIT_DELAY_AFTER_TESTS`·`NO_EXIT_AFTER_TESTS`, "handles kept open", "≈ up to X%" 상한은 아래 내용으로 정정한다.
  - 지적 F25(동기 블로킹): 0.5초 타이머로 쓰면, 이벤트 루프를 동기로 막는 테스트가 시작됐다는 기록이 남지 않았다. 그러면 이전 테스트가 끝난 뒤 대기하는 것처럼 보였다.
    - 수정(`test-timing.mjs` `installProbe`): 타이머를 없앴다. 이제 매 `beforeEach`/`afterEach` 훅 안에서 progress 표지를 동기로 다시 쓴다(tmp → rename). 그래서 테스트 본문에 들어가기 전에 이름이 기록된다.
    - 쓰기에 실패하면 첫 번째만 stderr에 남긴다. 실패 횟수는 `progressFailures`로 세고, 보고서의 미종료 줄에 `progress-write-fails=N`으로 붙인다.
    - 비용은 테스트마다 작은 파일을 2번 쓰는 정도다. 실제 시간은 미측정이다.
    - 확인 fixture는 ②의 `fixture-block`이다. 60초 busy loop에서 `state=test-running … current="blocks sync"`를 확인한다.
  - 지적 F26: 프로세스 수 ÷ 코어 수로 낸 "상한"은 타당하지 않았다. 한 프로세스가 여러 스레드나 자식 프로세스를 쓸 수 있기 때문이다.
    - 수정: 상한 문구를 지웠다. 이제 `MACHINE_LOAD(…, peak test processes N, cores C, source not attributed)`처럼 관측한 수만 적는다.
  - 지적 F27: "handles kept open"은 단정이었다. 마지막 완료 훅 뒤에는 `after()` 정리(예: `vite.close()`)나 종료 작업도 들어간다. 또 종료할 때 아직 실행 중인 테스트가 있는지도 보지 않았다.
    - 수정: 이름을 바꿨다. 끝난 프로세스는 `after-last-test=`와 `active-at-exit=`, 미종료 프로세스는 `state=after-last-test-hook`을 쓴다.
    - 단서 이름도 바꿨다. `EXIT_DELAY_AFTER_LAST_TEST(cleanup, open handles or exit work: …)`와 `NO_EXIT_AFTER_LAST_TEST(cleanup, open handles or exit work: … waiting Xs finished=N)`다.
    - 종료할 때 실행 중인 테스트가 0개가 아니면 `after-last-test`를 `n/a`로 두고 단서도 내지 않는다.
    - 확인 fixture는 ①의 `fixture-cleanup`이다. 2.5초 걸리는 `after()` 정리에서 `after-last-test` 2초 이상, `active-at-exit=0`을 확인한다.
  - 지적 F28: 실행 중 목록에서 `pop()`을 쓰면 "A 시작 → B 시작 → A 종료" 순서에서 B가 빠졌다.
    - 수정(`createProgressState`, `test-timing-probe.mjs`): 훅의 test context 객체를 id로 써서 시작과 종료를 짝짓는다. 짝이 없으면 이름으로, 그것도 없으면 마지막 항목으로 맞춘다.
    - beforeEach와 afterEach가 같은 context 객체를 받는지는 미확인이다. 그래서 이름 대체를 둔다.
  - 지적 F30: 위 세 경우를 확인하는 테스트를 더했다.
    - 단위 테스트 2개: 시작 순서대로 끝나는 동시 테스트, 종료할 때 활성 테스트가 있는 경우.
    - installProbe 동기 쓰기 확인과 progress 쓰기 실패 확인.
    - `progress-write-fails` 표시 확인.
    - fixture 2개 추가(`fixture-cleanup`, `fixture-block`).
  - 테스트: `web/tests/test-timing.test.mjs`는 총 24개다. 실행 결과는 AIWS 실측값으로, 완료 기록을 참조한다.
  - 미확인: 실제 프로세스에서 두 훅이 같은 context를 받는지, 동기 쓰기 비용, Windows에서 동시 rename/읽기 경합 빈도(생기면 `scan-errors`·`progress-write-fails`로 셈), 실제 300초 상황의 출력.

## 2026-12-18 · LM29 첫 화면 팀 선택 기본값을 커스텀 팀으로

- 배경: 2026-12-17 대표 승인("ㅇㅇ"). 친구끼리 쓸 때 프로팀이 먼저 잡혀 있어 불편하던 문제.
- 새 `web/app/custom-teams.ts`: 커스텀 팀 2개(`banpix-custom-blue` '블루 팀', `banpix-custom-red` '레드 팀')는 기록이 모두 빈 보통 팀 항목이다(경기 0, 선수 기록 없음, 품질 표시 `CUSTOM_TEAM`). `withCustomTeams(report)`가 밴픽 화면의 자료 팀 목록 앞에 두 팀을 넣고 `team_count`를 목록 길이와 맞춘다. 입력은 바꾸지 않고, 같은 입력에는 같은 결과 객체를 돌려준다. 이미 두 팀이 있으면 그대로 돌려준다. `opponent_prep`이 없거나 팀 목록이 배열이 아니면 넣지 않는다. 자료 팀이 같은 ID를 이미 쓰는 경우에도 넣지 않는다(ID 중복은 저장 파일을 무효로 만든다). 이때 화면은 예전처럼 프로팀 기본값을 쓴다.
- 연결(`web/app/draft-lab.tsx`): 화면이 쓰는 자료(실시간·고정 세트 자료 모두)에 커스텀 팀을 넣는다. 저장·파일·공유 링크는 기존처럼 이 자료의 팀 목록으로 팀을 확인하므로 별도 경로가 없다. 친구 방은 서버가 따로 자료 파일을 읽으므로 서버 쪽 연결이 필요했다(아래 교차 검수 1회차). 자동 저장과 연습 보관함 선수 구성도 이 자료로 만든다(커스텀 팀 판이 올바른 저장 파일이 되게). 첫 기본값은 '블루 팀' vs '레드 팀'이다. 저장된 판이나 사용자가 고른 팀이 있으면 그 팀을 쓴다.
- 화면: 팀 선택 아래에 한 줄 안내 '커스텀 팀은 선수 기록이 없어 분석이 챔피언 위주로 나옵니다.'(한쪽이라도 커스텀일 때)를 둔다. 두 팀이 모두 커스텀이면 '프로팀 불러오기' 버튼이 보인다. 누르면 예전 기본 프로팀 대진(공개 표본이 가장 큰 팀과 그 상대)을 불러온다. 한쪽이라도 프로팀이면 '커스텀 팀으로' 버튼이 보인다. 두 버튼 모두 빈 판에서만 동작한다(진행 중인 판·세트·친구 방에서는 비활성). 팀 고르기 창(`team-chooser.tsx`)에는 프로팀만 나온다. 커스텀 팀이 선택돼 있으면 버튼에 그 이름과 '커스텀 팀 · 눌러서 프로팀 고르기'를 보인다(새 선택 속성 `customTeam`, 다른 화면은 기존과 같다). 한쪽에서 고른 팀이 반대쪽과 같으면, 반대쪽은 자기 진영의 커스텀 팀으로 바뀐다(예전에는 목록의 첫 다른 팀).
- 스타일: `draft-studio.css`에 `.draft-custom-teams` 규칙(기존 색 변수, 버튼 높이 44px)을 더했다.
- 바꾸지 않음: 레이더·팀 분석 등 다른 화면의 자료, 기본 프로팀 선정 규칙(`team-defaults.ts`), 저장 형식.
- 테스트: 새 단위 `web/tests/custom-teams.test.mjs`(5개, `package.json` test 목록에 추가). 넣기·멱등·바꿀 수 없는 자료·ID 판정과 기본 대진, 커스텀 팀 판의 저장→복원·공유 링크를 다룬다. `rendered-html.test.mjs`에 LM29 테스트 1개를 더했다(`/`·`/draft` 서버 렌더링에서 두 커스텀 팀·안내 1줄·'프로팀 불러오기', 고르기 창에 커스텀 팀 없음). 새 e2e `custom-team-default.spec.mjs`(2개)는 첫 방문 기본값·안내·커스텀 판 진행·새로고침 복원을 확인한다. 또 '프로팀 불러오기'·'커스텀 팀으로'·한쪽만 프로팀인 경우도 다룬다.
- 기존 e2e: 거의 모든 e2e가 예전 프로팀 기본값(선수·로스터 자료)을 전제로 한다. 그래서 공용 진입 도우미 `studio-panels.mjs`의 `enterDraftWorkspace`와 `enter-draft-review.mjs`의 `enterDraftForReview`를 고쳤다. 두 도우미는 팀 선택 화면에 '프로팀 불러오기'가 있으면 먼저 눌러 예전 기본 대진으로 시작한다(새 공용 `pro-teams.mjs`의 `loadProTeamsIfCustom`). 버튼이 없으면 아무것도 하지 않는다. 이미 팀을 골랐거나 저장된 판·링크로 열린 경우가 그렇다. 옵션 `{ customTeams: true }`로 끌 수 있다. 도우미 없이 팀을 직접 고르는 `team-selection-flow-review`(첫 테스트)·`solo-release-journey`에도 같은 호출을 넣었다. 기대값은 바꾸지 않았다.
- 테스트 결과: AIWS 실측값은 완료 기록 참조(이 세션에서는 실행하지 않음). 실제 화면·타입 검사·lint: 미확인. 도우미를 거치지 않고 기본 팀 이름·선수 자료에 기대는 다른 e2e가 남아 있는지는 전부 확인하지 못했다(미확인).
- 교차 검수 1회차(Codex FAIL) 반영:
  - 지적: 친구 방 서버(`web/server/run-draft-room.ts`)는 자료 파일을 그대로 읽어 방 자료로 쓴다. 커스텀 팀이 없으니 기본 커스텀 판으로 방을 만들면 `INVALID_SETUP`(400)이 났다. 처음 기록의 "친구 방은 기존 팀 확인 그대로 동작"은 틀렸다.
  - 수정: `web/server/draft-room-feed.ts`에 `screenReport(value)`를 더했다. 올바른 자료면 화면과 같은 `withCustomTeams`를 적용하고, 아니면 그대로 돌려준다(저장소가 계속 거부). 서버 시작(`run-draft-room.ts`)과 자료 다시 읽기(`reloadFeed`)에 적용했다. 그래서 새 방의 자료·자료 해시(`report_sha256`)가 화면 자료와 같다. 같으므로 화면은 방 자료를 따로 내려받지 않는다. 1회차에서는 `DraftRoomStore`를 바꾸지 않았다(2회차에 선택 옵션 하나 추가, 아래). 저장소 단위 테스트는 원본 자료 해시를 기대하므로 그대로 통과해야 한다.
  - 저장 파일(state v2·v3)과의 관계: 이미 있는 방은 만든 때의 자료 본문·해시를 그대로 쓴다. 재시작하면 활성 자료가 커스텀 팀이 든 자료로 바뀌고, 기존 규칙대로 그 자료를 먼저 저장한다. v1 파일 설명은 2회차에서 정정했다(아래).
  - 테스트: 새 `web/tests/draft-room-custom-teams.test.mjs`(3개, `test`·`test:room` 목록에 추가). 원본 자료 저장소가 커스텀 판을 거부함(원인 재현), `screenReport` 적용 후 생성·해시 일치·빈 값 통과, HTTP로 생성→참가→밴 2개→레드 재연결(방 자료 추가 요청 0회)·원본 자료 다시 읽기 뒤 생성, 저장 파일 재시작 두 번(LM29 이전 방 보존, 커스텀 방 팀·픽 복원 후 계속 진행, 같은 요청 번호 재전송은 한 번만 반영). `draft-room.spec.mjs`에 `{ customTeams: true }`로 커스텀 판 방 생성→레드 참가→밴 2개→레드 새로고침 재참가 e2e 1개(빌드된 방 서버 진입점, 원본 자료 파일). `custom-team-default.spec.mjs`에 같은 팀 선택 시 반대쪽이 자기 커스텀 팀으로 바뀜, 진행 중인 판에서 버튼·팀 고르기 잠김, 프로팀 판 저장 새로고침 복원 3개. `custom-teams.test.mjs`에 LM29 이전 저장(원본 자료·프로팀) 복원 1개.
  - 테스트 결과: AIWS 실측값은 완료 기록 참조(이 세션에서는 실행하지 않음).
- 교차 검수 2회차(Codex FAIL) 반영:
  - 지적: 1회차 기록의 "v1 파일은 첫 재시작에서 복원되지 않는다"는 영향을 줄여 적었다. v1 파일은 해시가 시작 자료와 다르면 `FEED_MISMATCH` 예외를 던지고, 이 예외가 저장소 생성자 밖으로 나가 서버가 아예 시작되지 않는다. 만료 여부를 보기 전에 검사하므로 기다려도 풀리지 않는다.
  - 수정: `DraftRoomStore` 선택 옵션 `feedFileReport`(가공 전 자료 파일)를 더했다. 이 옵션은 HTTP 서버 옵션으로도 넘긴다. `run-draft-room.ts`는 읽은 자료 파일 원본을 이 옵션으로 넘긴다. `draft-room-persistence.ts` `decodeState`는 v1 파일의 자료 식별값이 이 원본과 정확히 같으면 그 원본으로 방을 검증·복원한다. 원본은 v1 복원에만 쓰고 새 방 자료가 되지 않는다. 불러오기만으로는 파일을 다시 쓰지 않는다(기존 규칙). 다음 실제 변경 때 v3로 저장되며, 기존 방은 원본 자료 본문·해시를 유지한다. 다른 자료로 쓴 v1 파일과 올바르지 않은 원본은 예전처럼 `FEED_MISMATCH`로 시작을 거부한다(자료 갱신 때와 같은 기존 동작, 바꾸지 않음).
  - 테스트: `draft-room-custom-teams.test.mjs`에 2개를 더했다(총 5개). ① 원본 자료로 쓴 v1 파일(양쪽 좌석, 밴 1개)로 시작한다. 옵션이 없으면 `FEED_MISMATCH`가 난다(원인 재현). 옵션이 있으면 시작되고 좌석·픽·원본 해시가 유지되며 파일은 그대로다. 이어서 새 커스텀 방을 만들면 v3로 저장되고, 다시 시작해도 두 방이 모두 이어진다. 다른 자료와 빈 값·NaN·음수·잘못된 원본은 거부된다. ② 방이 모두 만료된 v1 파일로도 시작되고(검증 뒤 버림), 새 커스텀 방을 만들 수 있다.
  - 테스트 결과: AIWS 실측값은 완료 기록 참조(이 세션에서는 실행하지 않음).
- AIWS 테스트 1회차 실패(web 묶음) 반영:
  - 원인: `rendered-html.test.mjs` "server-renders an actual-turn-order Draft Lab …"이 `/draft` 첫 화면에서 Draft Agent의 '안전안'을 기대한다. 첫 화면이 커스텀 팀이 되자 안전안 후보(관찰 팀의 `priority_picks`)가 비어 안전안 카드가 사라졌다(압박안·실험안은 레이더에서 나와 남음). 테스트가 아니라 제품 쪽 빈칸으로 판단했다(커스텀 판 에이전트 카드가 2개뿐).
  - 수정: `web/app/draft-agent.ts` `buildDraftAgentFrame`에서 안전안의 관찰 팀(밴이면 상대, 픽이면 자기 팀)이 커스텀 팀이면 안전안 후보를 글로벌 레이더 순위로 쓴다. 안내 문구('챔피언 위주')와 같은 방향이다. 프로팀의 안전안·압박안·실험안 규칙은 그대로다(커스텀 팀 ID일 때만 바뀜). 근거 표시는 기존 문구('글로벌 레이더 #N 후보 · 직접 픽 근거 없음', 낮은 표본)를 그대로 쓴다.
  - 테스트: `custom-teams.test.mjs`에 1개를 더했다(총 7개). 커스텀 판의 블루 첫 밴·블루 첫 픽에서 세 카드가 서로 다른 챔피언이고, 잠긴 챔피언이 없고, 낮은 표본·팀 근거 0건인지 확인한다. 한쪽만 커스텀일 때 프로 상대를 관찰하는 안전안은 프로 판과 같은지도 본다. 기존 SSR 테스트의 기대값은 바꾸지 않았다. 재검수 제안(필수 아님)에 따라 같은 테스트에 이전 세트 잠금(`previousPicks`)이 걸린 챔피언을 제안하지 않는지, 검토 가능한 레이더 후보가 없으면 카드를 지어내지 않는지(빈 목록)도 더했다.
  - 테스트 결과: AIWS 실측값은 완료 기록 참조. 이번 실패 출력에 다른 web 실패가 더 있었는지는 출력이 잘려 미확인이다.
- 운영 세션 진단 반영(같은 SSR 테스트가 계속 실패):
  - 원인(운영 세션 실측): SSR 자료는 검토 대상(`eligible_for_review`) 레이더 후보가 2개뿐이다. 커스텀 판에서는 안전안·압박안이 그 2개를 가져가 실험안이 비었다(안전안=렉사이, 압박안=문도, 실험안 없음). 1회차 단위 테스트는 후보가 많은 `public/feed/current.json`으로 만들어 이 경우를 놓쳤다.
  - 수정(`web/app/draft-agent.ts`): 커스텀 팀이 낀 판에서만 검토 대상 레이더 뒤에 검토 기준 미달 레이더 항목(표본이 작은 항목, 레이더 순위순)을 예비 후보로 붙인다. 세 안 모두 같은 순서(검토 대상 먼저)다. 예비 후보 카드의 레이더 근거(`global_evidence_ids`)는 그 항목 자신의 근거이고, 관찰 문구에 '표본 부족'을 붙인다(근거 수준은 '낮은 표본'). 팀 근거(`team_evidence_ids`)는 따로 두며, 전체 근거 목록(`evidence_ids`)은 예전처럼 두 팀 기록과 레이더 근거를 합친다(교차 검수 1회차에서 이 설명을 정정, 아래). 프로팀끼리 판은 예비 후보를 쓰지 않아 동작이 같다. 레이더 항목이 아예 없으면 예전처럼 카드를 만들지 않는다.
  - 테스트(`custom-teams.test.mjs`, 새 함수 1개, 총 8개): "test run 2: with only two reviewable radar entries a custom board still offers all three lanes". 검토 대상이 2개뿐인 자료에서 세 안이 모두 나오고, 앞 두 안은 검토 대상이며 세 번째는 '표본 부족'·낮은 표본인지 확인한다. 20턴 판 전체에서 남은 챔피언이 3개 이상이면 매 턴 서로 다른 잠기지 않은 세 안이 나오는지, 같은 자료의 프로팀끼리 판은 '표본 부족' 후보를 쓰지 않는지도 본다. "test run 1"의 '레이더 후보 없음' 확인은 새 동작에 맞춰 '레이더 항목이 아예 없음 → 빈 목록'으로 바꿨다. 검토 기준 미달 항목만 있으면 이제 예비 후보가 나오기 때문이다. SSR 테스트의 기대값은 바꾸지 않았다.
  - 테스트 결과: 운영 세션 지시는 `npm --prefix web test`로 확인하는 것이었지만, 이 세션에는 명령 실행 도구가 없어 실행하지 못했다(미실행). AIWS 실측값은 완료 기록 참조. SSR 자료에 검토 기준 미달 레이더 항목이 실제로 있는지는 이 세션에서 확인하지 못했다(미확인). 없으면 실험안은 여전히 빈다.
  - 교차 검수 1회차(Codex FAIL) 반영: 검수 확인으로는 SSR 초기 자료(`sample-report.ts`)에 검토 대상 2개와 검토 기준 미달 항목(Zyra)이 있다(이 세션은 직접 확인하지 않음). 지적: 한쪽만 커스텀인 판에서 예비 후보 챔피언을 관찰 대상 프로팀이 픽한 기록이 있으면, 관찰 문구가 팀 기록 문구로 바뀌어 '표본 부족'이 빠지고 근거 수준도 팀 기록에 따라 '보통'·'높음'이 될 수 있었다. 수정(`draft-agent.ts:candidateOption`): 예비 후보로 뽑힌 항목이면(그 챔피언에 검토 대상 레이더 항목이 없을 때) 근거 수준을 항상 '낮은 표본'(LOW)으로 둔다. 팀 기록 문구 뒤에도 '· 글로벌 레이더 #N 표본 부족'을 붙인다. 팀 근거와 레이더 근거는 지금처럼 따로 표시한다. 위 설명("자기 근거만 쓴다")도 정정했다. 테스트: `custom-teams.test.mjs` 새 함수 "cross-review 1 (F6/F15): on a pro vs custom board a small-sample option stays '표본 부족' and LOW even with a strong pro record"(총 9개). 경기 10, 근거 3건인 프로 블루 팀과 커스텀 레드 팀 판에서, 블루 첫 픽 차례의 압박안이 예비 후보다. 이 카드가 팀 기록 문구와 '표본 부족'을 함께 보이고, LOW이며, 팀 근거 3건과 선택된 레이더 항목 자신의 근거를 따로 갖는지 확인한다. 같은 판의 안전안(프로 팀 기록, 예비 후보 아님)은 '높음'으로 그대로인지도 본다. "test run 2"의 근거 확인은 선택된 레이더 항목(순위·챔피언·근거 일치)과 정확히 비교하도록 바꿨다(공용 함수 `assertOwnRadarEvidence`).
  - 테스트 결과: AIWS 실측값은 완료 기록 참조(이 세션에서는 실행하지 않음).
- AIWS 테스트 2회차 실패(web 묶음, 시간 제한) 분석·조치:
  - 확인된 사실: `tests/test_web_suite.py` 하나만 실패했다. 원인은 `web/scripts/run-unit-tests.mjs`의 전체 시간 제한(300초)에 걸려 웹 단위 테스트 프로세스가 강제 종료된 것이다. 받은 출력 끝부분에는 실패(✖)한 하위 테스트가 없었고, 출력 앞부분은 받지 못했다. 그래서 단언 실패가 있었는지, 어느 파일이 오래 걸렸는지는 미확인이다. LM27 체인에서도 같은 시간 제한 초과가 3회 있었다(그때는 운영 세션 직접 실행으로 통과를 확인).
  - 이번 변경에서 살펴본 원인 후보: 이 LM29 체인에서 추가한 `custom-teams.test.mjs`의 드래프트 반복문 3개(test run 1의 첫 픽까지 진행, test run 2의 전체 드래프트, 혼합 판 테스트의 밴 6개)다. `applyDraftSelection`은 잠긴 챔피언이나 빈 값을 받으면 목록을 그대로 돌려준다. 그러면 이 반복문은 끝나지 않는다. 이 반복은 동기 코드라 테스트별 제한(`--test-timeout=120000`)이 끊지 못하고, 프로세스가 전체 제한까지 붙잡힌다. 코드상 지금 자료에서 이 경우가 생긴다는 증거는 찾지 못했다. 그래서 이것이 이번 시간 초과의 원인인지는 미확인이다.
  - 수정: `custom-teams.test.mjs`에 공용 함수 `advance`를 두고 세 반복문이 이 함수를 쓰게 했다. 이 함수는 한 번 둘 때마다 선택 수가 정확히 1 늘었는지, 고를 챔피언 값이 있는지, 20턴을 넘지 않는지 확인한다. 어긴 경우는 끝없이 도는 대신 해당 테스트의 단언 실패로 바로 끝난다. 기존 단언은 지우거나 약하게 바꾸지 않았다. 제품 코드는 바꾸지 않았다.
  - 바꾸지 않음: 전체 시간 제한 300초(`unit-test-runner.test.mjs`가 값을 고정함, LM27 때도 늘리지 않음). 테스트 파일 수와 구성.
  - 테스트 결과: AIWS 실측값은 완료 기록 참조(이 세션에서는 실행하지 않음).

## 2026-12-18 · LM28 픽 즉시 AI 추천 라인 자동 배정

- 배경: 2026-12-17 대표 승인("ㅇㅇ"). 픽 뒤 '미배정'·'픽 대기'가 오래 남고, 시뮬레이션 준비 탭에서 역할 10개를 다시 골라야 하던 문제.
- 변경(`web/app/draft-position-board.ts`): `buildDraftPositionBoard`에 `roleEvidence`(리그 전체 챔피언·라인별 픽 수) 인자를 더했다. 확정된 픽 가운데 사용자가 직접 배정하지 않았고 직접 비우지도 않은 픽을, 비어 있는 라인에 모두 배정한다. 조합은 전부(최대 5!=120) 비교해 ① 팀 기록 수 합(우선 픽·선수 챔피언 기록) ② 리그 전체 라인 기록 수 합 순으로 가장 큰 것을 고르고, 같으면 먼저 찾은 것(픽 순서·라인 순서)을 쓴다. 기록 수는 유한한 양수만 쓰고 100만으로 자른다. 잘못된 행·값(null, NaN, 문자열 등)은 건너뛴다. 새 `effectivePositions(board)`는 화면에 보이는 역할(직접+AI)과 AI 추천 역할 목록을 돌려준다.
- 화면(`draft-position-stack.tsx`·`.css`): AI 배정 카드는 `라인 · AI 추천`(작은 표시), 사용자가 바꾼 카드는 `라인 · 배정`. 사용자가 직접 비운 픽은 다시 추천하지 않고 기존 '미배정 PICK' 목록에 남는다. 아직 픽하지 않은 라인은 '픽 대기'로 남는다.
- 연결(`draft-lab.tsx`): 리그 레이더 `report.entries`에서 라인 기록을 만들고, 팀별 화면 역할(`effectiveRoles`)과 AI 표시 목록을 시뮬레이션 준비 패널에 넘긴다. 패널(`simulation-readiness-panel.tsx`·`.css`)은 AI 역할에 'AI 추천' 표시를 붙이고, 이전의 '제안 N개 그대로 쓰기' 블록을 없앴다. 역할을 바꾸면 직접 배정이 된다.
- 바꾸지 않음: 저장·공유 링크·친구 방·결과 이미지·리캡·픽 변경 비교는 직접 배정만 쓴다. `champion-roles.ts`는 주석만 고쳤다.
- 참고: 시뮬레이션 준비 탭에서 만드는 입력(시나리오 파일 포함)에는 이제 AI 추천 역할도 들어간다(사용자가 바꾸지 않으면 그대로).
- 테스트: `draft-position-board.test.mjs` — 기존 2개를 LM28 기대값으로 고침, 새 7개(픽 즉시 추천·리그 기록은 동점에서만·잘못된 값 무시·`effectivePositions`·카드 표시 렌더링, 검수 1회차에 더한 동점 순서·큰 수 상한). `simulation-scenario.test.mjs` — 안내 문구 단언 수정, 새 하위 테스트 1개(넘겨받은 역할 선택·AI 표시). 새 e2e `ai-position-autofill.spec.mjs`(1개). 기존 e2e 수정: `simulation-readiness`, `draft-positions`, `change-pick-compare`, `series-position-history`, `simulation-position-suggestion`('미배정 PICK'·빈 준비 탭·'그대로 쓰기' 버튼에 기대던 부분을 새 흐름으로 바꿈).
- 테스트 결과: AIWS 실측값은 완료 기록 참조(이 세션에서는 실행하지 않음). 실제 화면·타입 검사·lint: 미확인. e2e의 같은 값 `selectOption`이 변경 이벤트를 내는지는 코드 판단이며 미확인.
- 교차 검수 1회차 반영(Codex FAIL):
  - 잘못된 기대값: '잘못된 값' 테스트 끝의 큰 수 단언은 MID를 Ahri로 기대했다. 상한 적용 뒤 두 점수가 같아지고, 탐색은 `Ahri TOP + Akali MID`를 먼저 찾아 동점이면 바꾸지 않는다. 그래서 코드상 MID는 Akali다. 이 단언을 지우고 두 테스트로 나눴다.
    - 'LM28 ties keep the first assignment found in search order'는 동점일 때 앞 픽이 가장 앞의 빈 라인(TOP)을 가짐을 확인한다.
    - 'LM28 huge counts are capped so per-role sums stay finite and comparable'은 합 상한이 없으면 결과가 바뀌는 입력으로 상한을 확인한다. 기대값은 TOP Akali, MID Ahri다.
  - `bestAssignment` 주석은 '앞 픽이 자기 최선 라인을 가진다'가 아니라 깊이 우선 탐색 순서임을 적도록 고쳤다.
  - 배열 검사: `priority_picks`·`player_profiles`·`champions`가 배열이 아니면(문자열·객체·유사 배열) 빈 것으로 본다(`buildDraftPositionBoard`의 `list`). 이 경우는 '잘못된 값' 테스트에 추가했다.
  - 개수 정정: 처음 기록한 새 단위 테스트 6개는 실제로 5개였다. 이번에 2개를 더해 7개다.

## 2026-12-17 · LM27 밴·픽된 챔피언 회색 LOCK 표시를 기본으로

- 배경: 2026-12-17 대표 PC 시험 의견(승인 "ㅇㅇ"). 밴·픽하면 그 챔피언이 목록에서 사라져 뒤 카드가 당겨지고, 같은 자리를 다시 눌러 엉뚱한 챔피언을 고르는 문제.
- 변경: `web/app/draft-lab.tsx`의 '선택 가능한 챔피언만' 상태(`availableOnly`) 기본값을 `true`→`false`로 바꿨다. 꺼진 상태에서는 원래 있던 렌더링 그대로 잠긴 챔피언이 제자리에 남는다. 버튼은 비활성(`disabled`), 회색(`globals.css`의 `.draft-picker-grid button:disabled` 흑백 필터, 기존), 배지 'LOCK'(피어리스 이전 세트 잠금은 기존 피어리스 배지)이다. 사용자가 체크하면 지금처럼 숨긴다. 체크 상태는 저장하지 않는다(기존과 같음, 새로 열면 꺼짐).
- 바꾸지 않음: 잠금 판정(`isChampionLocked`), CSS, 문구, 챔피언 수 표시(꺼진 상태에서는 전체 수).
- 테스트: 새 e2e `web/tests/e2e/champion-lock-in-place.spec.mjs`(1개). 기본 꺼짐 확인 → 두 번째 카드를 밴 → 카드 수 그대로·같은 자리·비활성·'LOCK'·흑백 필터·옆 카드 위치 그대로 → 체크하면 1개 줄고 사라짐 → 다시 끄면 제자리. `rendered-html.test.mjs` `/draft` 서버 렌더링 테스트에 체크박스가 체크 안 된 상태라는 단언을 추가했다. 기존 e2e `worlds-final-response.spec.mjs`는 '잠긴 챔피언이 목록에 없음'을 확인하므로 확인 직전에 체크를 켜도록 고쳤다(의미 유지). 다른 e2e의 `.uncheck()` 호출은 이제 상태를 바꾸지 않지만 결과는 같다. 그 밖의 e2e는 대부분 `button:not(:disabled)`로 고른다. 일부(`season-player-comparison-core` 등)는 이미지로 특정 챔피언을 고르는데, 잠기지 않은 챔피언이라 영향이 없다고 봤다(정정: 처음에는 모두 `:not(:disabled)`로 고른다고 적었다. 코드 확인 기준이고 실행은 미확인).
- 테스트 결과: AIWS 실측값은 완료 기록 참조. 실제 화면 확인(PC·모바일): 미확인.
- 자동 수정 요청 1회차(테스트 실패) 분석: 실패한 것은 `tests/test_web_suite.py` 하나다. 확인된 사실은 `web/scripts/run-unit-tests.mjs`의 전체 시간 제한(300초, `unit-test-runner.test.mjs`가 값을 고정함)에 걸려 웹 단위 테스트 프로세스가 강제 종료됐다는 것뿐이다. 받은 출력 끝부분에는 실패(✖)한 하위 테스트가 없었다. 출력 앞부분은 받지 못했으므로, 앞에서 단언이 실패했는지는 미확인이다. 지연 원인도 미확인이다.
- 이번 변경 중 단위 테스트 실행에 들어가는 것은 두 가지다. 하나는 `rendered-html.test.mjs`의 `/draft` 서버 렌더링 테스트에 더한 체크 기본값 단언 1줄이다. 다른 하나는 이 테스트가 `DraftLab`을 직접 렌더링하므로 함께 실행되는 기본값 변경(`availableOnly` 초기값 `false`)이다. 정규식은 고정 문자열로 시작하고, 렌더링되는 카드 수는 첫 화면(잠긴 챔피언 없음)에서 바뀌지 않는다. 그래서 이 둘이 오래 걸릴 이유는 찾지 못했다. 다만 이번 변경과 시간 초과 사이에 인과관계가 있는지는 확인하지 못했다(측정하지 않음). e2e는 이 실행에 들어가지 않는다.
- 조치: 원인이 확인되지 않아 제품 코드·테스트 코드는 바꾸지 않았고 이 기록만 고쳤다. 시간 초과를 해결한 변경은 없다. 시간 제한은 늘리지 않았다(검사를 느슨하게 하는 일). AIWS 재실행으로 재현되는지 확인한다. 참고로 LM11 기록의 웹 테스트 약 89초는 LM5 시점에 한 번 잰 값이다. 지금의 평소 실행 시간으로 볼 근거는 없다.
- 정정(교차 검수 2회차): 위 문단의 이전 판은 '원인은 단언 실패가 아니다', '단위 테스트에 들어가는 것은 정규식 단언 1줄뿐이다', '단위 테스트 가운데 체크 기본값을 다루는 것은 없다'고 적었다. 출력 앞부분이 미확인이라 앞의 것은 단정할 수 없었다. 같은 테스트가 기본값 변경을 실행하고, 그 테스트가 바로 체크 기본값을 검증하므로 뒤의 둘은 틀렸다.

## 2026-12-11 · LM25 새 브랜드 Banpix 적용(이름·슬로건·슬롯 마크·파비콘·소개 문구)

- 근거: ROADMAP LM25, 2026-12-11 대표 적용 승인(브랜드명 Banpix/밴픽스, 슬로건 '밴픽, 결과까지 미리 본다 / Draft it. See it play out.').
- 참조 문서: 처음에는 첨부되지 않아 이름·슬로건만 적용했다. 이후 운영 세션이 저장소 안 사본(`docs/brand/`)을 지정해 로고·파비콘·소개 문구를 적용했다(아래 '참조 자료 반영'). 작업 폴더 밖 경로는 열지 않았다.
- 새 `web/app/brand.ts`: `BRAND_NAME`(Banpix)·`BRAND_NAME_KO`(밴픽스)·`BRAND_WORDMARK`(BANPIX)·`BRAND_TEXT_MARK`(임시 글자 마크 'B', 슬롯 마크 그림을 받기 전까지만)·`BRAND_SLOGAN_KO`·`BRAND_SLOGAN_EN`·`RETIRED_BRAND_NAME`(잔존 검사용), `brandTitle(page)`(빈 값·공백·문자열 아님이면 이름만).
- 적용 위치:
  - 고지: `legal-notice.tsx`의 `LEGAL_PRODUCT_NAME`만 `BRAND_NAME`으로 바꿨다. Riot 비제휴·팬 콘텐츠·출처(OE) 문구는 그대로다. 한국어 팬 콘텐츠 고지의 조사 '은'도 원문대로 뒀다.
  - 페이지 메타: `layout.tsx`·`page.tsx`·`draft`·`creator`·`proof`·`radar`·`t1`·`team`의 `page.tsx` 제목을 `brandTitle`로 바꿨다. 홈 제목은 'Banpix · 밴픽, 결과까지 미리 본다'다(예전 '공개 팀 분석 플랫폼' 대체). 설명(description) 문장은 바꾸지 않았다.
  - 정적 진입 페이지 `web/static-site/**/index.html` 7개: `<title>`·`og:title`·`twitter:title`.
  - 화면: `workspace-header.tsx`·`product-home.tsx`·`submission-proof.tsx` 브랜드 표시(PM/PRO META/INTELLIGENCE → B/BANPIX/밴픽스, 글자 마크는 `aria-hidden`), 홈 하단 'BANPIX · 밴픽, 결과까지 미리 본다', `/proof` 소개 문장 주어, `locale-messages.ts` `draft.brandLabel`(ko·zh-CN), `creator-export.tsx` 이미지 하단 글자, `tester-feedback.ts` 의견 글 머리말 `[Banpix 테스트 의견]`.
  - `web/public/manifest.webmanifest`: `name` 'Banpix · 밴픽, 결과까지 미리 본다', `short_name` 'Banpix'. `web/public/icon.svg` 글자 PM → B(임시).
- 바꾸지 않음(판단 근거): 저장소 키 `pmi.*`(바꾸면 사용자가 저장한 밴픽·의견 초안을 못 읽음), 배포 경로 `/pro-meta-intelligence/`와 OG 이미지 주소(배포·도메인은 LM25 범위 밖), Python 패키지 이름, 문서·README, PNG 아이콘(`icon-192.png`·`icon-512.png`·`apple-touch-icon.png`, 아직 PM 그림 — 승인 자산 없이 새로 그리지 않음), 색상 변수.
- 테스트:
  - 새 `web/tests/brand.test.mjs`(처음 5개, 교차 검수 반영 후 7개, `web/package.json` test 목록에 추가): 상수 값, `brandTitle` 빈 값 처리, `app/`(ts·tsx·css)·`static-site/`(html)·manifest·`icon.svg`에 구 이름('Pro Meta Intelligence'·'PRO META'·'>PM<') 없음(심볼릭 링크는 따라가지 않음, `brand.ts` 제외), manifest 이름, 홈 헤더·하단·고지 렌더링.
  - 기대값 갱신: `legal-notice.test.mjs`(제품명), `rendered-html.test.mjs`(고지 2곳, `/team` 제목), `pages-build.test.mjs`(7개 제목 + 구 이름 없음 단언), `tester-feedback.test.mjs` 2곳, e2e `tester-feedback.spec.mjs` 1곳.
  - 실행 결과: 미측정(AIWS 실행 예정). 타입 검사·lint·e2e·실제 화면(라이트·다크 가독성): 미확인.
- 교차 검수 1회차 반영:
  - 공유 카드 제목: `layout.tsx`의 OG·트위터 제목이 모든 경로에서 'Meta Radar · Banpix'였다. 사이트 공통 카드 제목 `BRAND_SITE_TITLE`('Banpix · 밴픽, 결과까지 미리 본다', 정적 홈과 같음)로 바꿨다. 홈 `page.tsx` 제목도 같은 상수를 쓴다. Worker 경로에서 페이지별 공유 제목을 따로 두지 않은 이유: Next 메타데이터는 페이지가 `openGraph`를 정하면 레이아웃의 이미지 설정까지 덮어쓴다. 정적 진입 페이지 7개는 페이지별 제목과 공유 제목이 같다(테스트로 확인).
  - 공용 상수 범위 정정: `brand.ts`를 import하는 곳은 앱 코드(`.ts`/`.tsx`)뿐이다. `locale-messages.ts`의 `draft.brandLabel`, 정적 HTML, manifest는 문자열을 직접 적는다. 대신 상수와 같은지를 테스트로 묶었다.
  - 잔존 검사 범위 명시: 텍스트 파일(앱 코드·정적 페이지·manifest·SVG)만 검사한다. PNG 아이콘 3개와 OG 이미지(`meta-radar-hero-v2.png`)의 그림 내용은 검사하지 않았다(미확인).
  - 슬로건 상태 분리: 한국어 슬로건은 홈 제목·공유 카드·manifest·홈 하단에 적용했다. 영문 슬로건은 상수만 있고 화면에는 표시하지 않는다. 표시 위치가 확정안 문서에 있을 수 있어 임의로 넣지 않았다(미적용).
  - 테스트: `brand.test.mjs`에 2개 추가(상수와 직접 적은 문자열의 일치, 정적 페이지별 제목과 공유 제목의 일치), 잔존 검사 테스트 이름에 텍스트 검색 범위를 명시했다. `rendered-html.test.mjs`에 LM25 테스트 1개(5개 경로의 제목·공유 제목에 Banpix 포함, 'Meta Radar · ' 카드와 구 이름 없음).
- 교차 검수 2회차 반영:
  - `rendered-html.test.mjs` LM25 테스트: 경로 7개(`/`·`/team`·`/t1`·`/radar`·`/draft`·`/proof`·`/creator`)에서 OG·트위터 제목 태그가 있어야 하고, 내용이 'Banpix · 밴픽, 결과까지 미리 본다'와 정확히 같아야 한다(태그가 없으면 건너뛰던 부분 제거).
  - `brand.test.mjs` 정적 페이지 테스트: `og:title`은 모든 진입 페이지에서 필수다. `twitter:title`이 없는 것은 원래 없던 `draft`·`proof` 두 페이지만 명시적으로 허용하고, 나머지 5개는 `<title>`과 같아야 한다.
  - `brand.ts` 머리 주석을 실제 범위로 고쳤다. 앱 코드는 상수를 import하고, 메뉴 라벨·정적 HTML·manifest는 직접 적은 문자열을 테스트로 대조한다.
- 참조 자료 반영(운영 세션 A 결정, 2026-12-11): 저장소 안 사본 `docs/brand/BANPIX_BRAND_DECISION.md`(결정 요약)와 `docs/brand/banpix_v2/`(로고·파비콘 사본)를 그대로 썼다. 새로 그리거나 생성한 그림은 없다.
  - 파비콘·앱 아이콘: `web/prepare-public.ts`에 `brandAssets` 표를 두고, 빌드할 때마다 승인 사본을 공개 폴더 이름으로 복사한다. `favicon.ico`←`favicon.ico`(16·32·48), `icon-192.png`←`favicon_192.png`, `icon-512.png`←`favicon_512.png`, `apple-touch-icon.png`←`favicon_180.png`. 사본이 없으면 빌드를 멈춘다. `icon.svg`·`icon-192.png`·`icon-512.png`·`apple-touch-icon.png`는 `web/public` 공개 목록에서 뺐다. 그래서 `web/public`의 옛 PNG 3개와 임시 `icon.svg`는 더 이상 배포되지 않는다(파일 삭제는 하지 않았다).
  - 정적 진입 페이지 7개: `<link rel="icon">`을 `/favicon.ico`로 바꿨다. 터치 아이콘·manifest 링크는 그대로다.
  - manifest: 아이콘 2개(192·512)만 둔다. `maskable` 항목은 뺐다(판단 근거: 승인 512px 파일은 여백 6%라서 maskable 안전 영역(가운데 80%)을 벗어나 잘릴 수 있다). `description`은 확정 소개 한 줄로 바꿨다. 색 `#111214`는 그대로다(결정 §3 '앱 아이콘 배경·theme_color').
  - 헤더 마크: `workspace-header.tsx`·`product-home.tsx`·`submission-proof.tsx`의 글자 'B'를 승인 마크 이미지(`icon-192.png`, 배경 투명, `alt=""`, `aria-hidden` 안)로 바꿨다. `brand.ts`의 `BRAND_TEXT_MARK`는 지우고 `BRAND_MARK_FILE`·`brandMarkSrc(root)`를 추가했다. 마크 뒤 테마별 칩 배경·테두리·그림자·기울기는 `globals.css`의 `.brand-logo-mark`로 지웠다(테마 파일 선택자가 더 강해서 `!important`를 썼다). 워드마크는 글자 'BANPIX'로 둔다(판단 근거: `logo_lockup_dark.png`는 README에 '임시판, 정리판으로 교체'라고 적혀 있고, 어두운 상단바에 쓰면 그림자·테두리 흔적이 보인다).
  - 소개 문구: `BRAND_INTRO_KO`(결정 §6 한 줄)를 `layout.tsx` 공유 설명(OG·트위터), 홈 `page.tsx` 설명, 정적 홈 설명 3곳, manifest 설명에 넣었다. 다른 페이지 고유 설명은 그대로다. 짧은 소개 문단(§6)은 홈 배치를 바꾸게 되므로 넣지 않았다(§2 '배치 변경 없음').
  - 영문 슬로건: `ProductHome` 하단에 넣었다(실제 홈이 아니었음 — 아래 검수 반영에서 `DraftLab` 하단으로 정정).
  - 브랜드 색: 결정 §3은 '새 색 추가 없음, 기존 값 재사용'이다. 기존 `--ink #172b49`·`--violet #245be9`·`--danger #b93851`·`--paper #f4f7fc`·`#e9ffab`·manifest `#111214`가 표와 같은지 테스트로 고정했다. 바꾼 색 값은 없다.
  - 라이트·다크 가독성: 승인 README의 실측 기록(빨강·파랑 마크 대비 라이트 5.7~5.8:1, 다크 3.0~3.05:1, 그래픽 기준 3:1 통과)과 `VERIFY_sheet.png`(라이트·다크, 16~180px)를 확인했다. 실제 화면에서 렌더링한 결과는 미확인이다. 어두운 상단바(`#111214`)에서는 3:1을 간신히 넘는다.
  - 테스트: `app-icons.test.mjs`(파비콘 링크, 공개 목록과 승인 사본 대응, maskable 없음, PNG·ICO 머리와 크기), `pages-build.test.mjs`(빌드 결과 아이콘 4개가 승인 사본과 바이트 단위로 같음, 정적 홈 설명, 파비콘 링크 base 경로), `brand.test.mjs`(소개·마크 상수, `brandMarkSrc` 빈 값, 색 표, 홈 헤더 마크 이미지·영문 슬로건, manifest·정적 홈 설명), `rendered-html.test.mjs` LM25(7개 경로 OG·트위터 설명, 홈 헤더 마크 이미지·설명). 잔존 검사 대상에서 `icon.svg`를 뺐다(배포하지 않음).
- 참조 반영 후 교차 검수 1회차 반영:
  - 영문 슬로건: 위에서 넣은 `ProductHome` 하단은 현재 어느 경로도 렌더링하지 않는다. 실제 홈(`/`)과 `/draft`는 `DraftLab`이다. 그래서 `draft-lab.tsx` 하단(`footer.studio-preview-footer`) 첫 줄에 'BANPIX · 밴픽, 결과까지 미리 본다 · Draft it. See it play out.'을 넣었다(영문은 `lang="en"`). `rendered-html.test.mjs` LM25 테스트가 두 경로의 하단에서 이 줄을 확인한다. `brand.test.mjs`의 `ProductHome` 테스트는 컴포넌트 자체만 본다고 주석으로 밝혔다.
  - `og.png`: 그림에 'PRO META INTELLIGENCE'가 있고 어느 페이지 메타도 가리키지 않는다. `prepare-public.ts` 공개 목록에서 뺐다. 저장소 파일은 지우지 않았다. `pages-build.test.mjs`는 빌드 결과에 `og.png`가 없음을, `app-icons.test.mjs`는 공개 목록에 없고 저장소 사본은 남아 있음을 확인한다. `brand.test.mjs`의 'unpublished' 주석도 실제 상태에 맞게 고쳤다.
  - 짧은 소개 문단(§6): 넣지 않았다(판단 근거). 바꿀 수 있는 기존 문구는 `draft.intro`인데, 이 문구는 밴픽 단계의 조작 안내('양 팀을 고르고 순서대로 밴·픽을 확정하세요…')다. 바꾸면 안내가 사라진다. 또 소개 문단의 기능 설명('링크로 저장·공유', '두 시나리오를 나란히 비교', '광고 없음')이 현재 기능과 맞는지 이번 작업에서 확인하지 못했다(미확인). 나중 결정으로 남긴다.
  - 라이트·다크 가독성: 실제 화면 렌더링은 여전히 미확인이다. 이 세션에는 브라우저·명령 실행 도구가 없다.
- 참조 반영 후 교차 검수 2회차 반영(짧은 소개 문단 — 승인 범위 내 구현):
  - 위 1회차의 '나중 결정' 처리는 정정한다. 대표가 LM25 전체 범위를 승인했으므로 짧은 소개 문단은 승인 범위 안의 구현 대상이다. 기존 조작 안내(`draft.intro`)는 바꾸지 않고, 소개 문단을 그 옆에 따로 표시했다.
  - 기능 대조(문장별, `brand.ts` `BRAND_INTRO_SHORT_SENTENCES` 주석에 근거 위치 기록):
    - '두 시나리오를 나란히 비교': `experiment-comparison-panel.tsx` '기준 A'·'실행 B' 비교 — 일치.
    - '챔피언 선택 빈도와 팀별 경향을 근거로': `solo-draft.ts` '행동 팀의 공개 우선 픽 기록과 같은 패치의 공개 픽 빈도' — 일치.
    - '내 밴픽을 링크로 저장·공유': `draft-share-panel.tsx` '밴픽 링크 복사', `draft-result-panel.tsx` `shareDraftLink` — 일치.
    - '로그인 없이 무료, 광고 없음': 로그인 코드 없음(`cloud-save-panel.tsx`는 코드로 불러오기), `partnership-placement.tsx`는 연락처가 `null`이라 아무것도 렌더링하지 않음(광고 SDK 없음) — 일치.
    - '프로 경기 밴픽을 그대로 불러와 한 수씩 바꿔 보세요'와 앞 문장 '그 밴 하나가 없었다면?': 불일치. 기록된 프로 경기의 밴·픽 순서를 판에 불러오는 기능을 코드에서 찾지 못했다(`draft-lab.tsx`의 판은 사용자 선택·내 연습 보관함·공유 링크로만 채워진다). 픽 바꾸기(`onChangePick`, '원래 밴픽으로 돌아가기')는 사용자 자신의 밴픽의 픽만 바꾼다.
  - 표시: 일치한 두 문장만 승인 문구 그대로 `BRAND_INTRO_SHORT_SHOWN_KO`로 묶어 `DraftLab` 하단 브랜드 줄 바로 다음(`p.studio-brand-intro`), 기존 저장·예측 안내 앞에 넣었다. 불일치 두 문장은 표시하지 않고 대표 결정을 요청한다(지금 결정 필요).
  - 테스트: `brand.test.mjs` 1개 추가(네 문장을 이으면 결정 문서 §6 문단과 정확히 같음, 표시 문장은 일치 두 문장, 금지 표현 없음). `rendered-html.test.mjs` LM25 테스트에 `/`·`/draft` 하단의 소개 줄 위치와 불일치 문장 미표시 단언 추가.
- 운영 세션 결정 반영(2026-12-11, A): 불일치 두 문장은 빼고 나머지 승인 문장만 그대로 표시한다. 위 구현과 같아 코드 변경은 없다. 승인 문장은 고쳐 쓰지 않았고, 신규 기능(프로 경기 밴픽 불러오기)은 개발하지 않는다. 대체 문구 여부는 운영 세션이 대표 '나중 결정'으로 따로 올린다.
- 테스트 실패 수정(운영 세션 원인 확인, 2026-12-11): `workspace-header.test.mjs` 'shared header SSR preserves routes, locale, active resources and the main return link'가 실패했다. 공용 헤더(`workspace-header.tsx`)가 zh-CN에서도 `<small>밴픽스</small>`를 출력해 '비한국어 화면에 한글 없음' 검사에 걸렸다. 한글 표기는 `locale === "ko"`일 때만 출력하도록 고쳤다(같은 파일의 '연구 자료' 문구와 같은 방식). 워드마크 `BANPIX`는 모든 언어에서 그대로다. 중국어 표기는 승인된 것이 없어 새로 만들지 않았다. 기존 기대값은 그대로 두고, ko에서 `<small>밴픽스</small>` 표시, zh-CN에서 `<small>` 없음, 두 언어 모두 워드마크 표시 단언을 추가했다. `product-home.tsx`·`submission-proof.tsx`는 한국어 전용 화면이라 바꾸지 않았다.
- 테스트 실패 수정 2(운영 세션 재실행 859 통과·1 실패): zh-CN에서 `<small>`을 통째로 빼자 `locale.test.mjs` 'draft header and tabs localize while draft controls, tab wiring and data stay unchanged'(언어별 마크업 구조 동일)가 깨졌다. `<small>`은 모든 언어에 남기고 글자만 새 메시지 `draft.brandShortName`(ko '밴픽스', zh-CN 'Banpix')으로 준다. 판단 근거: 승인된 중국어 표기가 없어 새로 만들지 않고, 승인된 라틴 이름을 쓴다(한글 없음). 테스트 기대값은 바꾸지 않았다. 1차 수정 때 내가 더한 'zh-CN에 `<small>` 없음' 단언은 이번 방향과 반대라 'zh-CN `<small>Banpix</small>`'로 바꿨다. `brand.test.mjs`에 메시지 값과 상수(`BRAND_NAME_KO`·`BRAND_NAME`) 일치 단언 2개를 더했다. 실제 화면 라이트·다크 확인(미확인). 쓰지 않는 `web/public/icon.svg`·옛 PNG 3개와 `og.png`는 공개하지 않은 채 저장소에 보존한다(삭제하지 않음). 한국어 팬 고지 조사: 결정 문서 §7 예문은 'Banpix는'인데, 괄호 설명과 LM26 원칙은 '은' 유지다. 그래서 코드는 '은'을 유지했다(나중 결정).

## 2026-12-10 · LM26 Riot 비제휴 고지문 원문 일치 정정과 고지 한 곳 모음

- 근거: ROADMAP LM26, 2026-12-10 대표 결정('필요한 Riot 비제휴 및 팬 콘텐츠 정책 고지문을 반영').
- 원문 대조 출처: Business-HQ `projects/lol-manager/IP_TERMS_REVIEW_2026-12-10.md` 3-1절 원문 사본(2026-12-10 운영 세션이 이 작업에 제공, 원출처는 Riot 팬 콘텐츠 정책 6절 영문/한국어 공식 문구와 개발자 공통 정책 비제휴 고지). 보조 대조: 저장소 `docs/SOURCE_POLICY_EVIDENCE_2026-12-07.md`(Legal Jibber Jabber 6절 영문)와 기존 밴픽 화면 고지(LM4 단언 문구). 문서 파일 자체는 작업 폴더 밖이라 열지 않았다.
- 새 `web/app/legal-notice.tsx`: 제품명 자리 `LEGAL_PRODUCT_NAME`(현재 `Pro Meta Intelligence`, LM25에서 이 한 곳만 바꾼다), `IMAGE_SOURCE_NOTE`, `RIOT_NON_AFFILIATION_NOTICE`('Riot Games properties'), `FAN_CONTENT_NOTICE`(6절 한국어 공식 문구, 화면 표시), `FAN_CONTENT_NOTICE_EN`(6절 영문, 대조용·화면 미표시), `MATCH_DATA_SOURCE_NOTE`(`경기 자료: Oracle's Elixir`), 표시 순서 `LEGAL_NOTICE_LINES`, 컴포넌트 `LegalNoticeLines`(문단만)·`RiotLegalNotice`(`section.legal-notice`).
- 화면 연결: `product-home.tsx`(인라인 고지 → `<RiotLegalNotice />`, 'League of Legends properties' 제거), `radar-dashboard.tsx`(지역 `RiotLegalNotice` 함수 삭제 → 공용 import, `/creator/` 준비 중 안내도 같은 컴포넌트), `draft-lab.tsx`(하단 footer 고지 문단 → `<LegalNoticeLines />`). `globals.css`에 `.legal-notice p` 간격 2줄.
- 문구 변화: 분석 화면·홈의 출처 줄 '캐릭터 이미지는'을 밴픽 화면과 같은 '챔피언 이름·이미지는'으로 맞췄다. 팬 콘텐츠 고지·출처 표기 줄이 세 화면에 새로 생긴다.
- 팬 콘텐츠 고지(한국어 화면): 공식 문구를 그대로 쓰고 `[본인 프로젝트의 이름]` 자리만 제품명으로 채웠다. 굽은 따옴표(“ ”)와 조사 '은'도 원문 그대로다(제품명 뒤 조사를 고치지 않음 — 문구 변경 금지 지시).
- 테스트:
  - 새 `web/tests/legal-notice.test.mjs`(5개, 아래 교차 검수 반영 포함): 상수 = 원문(테스트에 3-1 원문 틀을 대괄호 자리까지 직접 적고 자리만 제품명으로 채워 비교), 한국어 화면에는 한국어 공식 문구만 있고 영문은 없음, 굽은 따옴표 유지, 'League of Legends properties' 없음, 제품명은 자리 상수로만 시작, 렌더링 결과에 Riot 고지·팬 콘텐츠 고지·출처 표기 존재, 세 화면 소스가 공용 모듈을 import하고 인라인 고지 문구가 남지 않음. `web/package.json` test 목록에 추가.
  - `rendered-html.test.mjs`: 새 LM26 테스트 1개(`/`·`/team`·`/radar`·`/creator`(크리에이터 꺼진 빌드만) 서버 렌더링에 세 줄이 순서대로 있음). 기존 LM4 고지 전문 단언은 그대로 통과하도록 첫 줄 문자열을 유지했다.
  - 홈(`ProductHome`)은 라우트에 연결되지 않아(LM14) 서버 경로 대신 컴포넌트를 직접 렌더링해 확인한다(교차 검수 1회차 반영).
  - 실행 결과: 미측정(AIWS 실행 예정). 건너뜀·todo 증가 없음(예상). 타입 검사·lint·e2e·실제 화면: 미확인.
- 교차 검수 1회차 반영:
  - `legal-notice.test.mjs`에 `ProductHome` 직접 렌더링 테스트를 추가했다(가짜 최소 props). 공용 고지 블록과 완전히 같고, 고지 블록이 1개이며, 'League of Legends properties'가 없음을 단언한다.
  - 한국어 번역 누락을 테스트에 드러냈다. '팬 콘텐츠 고지가 공식 한국어 번역' 테스트를 `todo`로 추가해, 영어 원문 단언이 완료처럼 보이지 않게 했다. 실패로 세지 않으며, 번역 반영 뒤 `todo`를 빼면 일반 테스트가 된다.
  - 한국어 번역은 '나중 결정'이 아니라 이미 정해진 요구사항이다. 참조 문서 첨부 요청으로 바꿨다. 임의 번역은 넣지 않았다.
- 작업 부산물: 실수로 만든 `docs/DEVELOPMENT_LOG.md.lm26-tmp`(1바이트, 추적 안 됨)는 2026-12-10 운영 세션이 지웠다(파일 검색으로 없음 확인). 앞으로 작업 중 만든 임시 파일은 커밋 전에 직접 지운다(운영 세션 지시).
- 참조 문서 사본 수령 후 마무리(2026-12-10, 운영 세션 답변 — 선택지 A): `FAN_CONTENT_NOTICE`를 한국어 공식 문구로 바꾸고 영문은 `FAN_CONTENT_NOTICE_EN`으로 남겼다. todo 테스트를 일반 테스트로 바꿨다. `rendered-html.test.mjs` 기대 문자열을 한국어로 바꾸고 'Legal Jibber Jabber'(영문) 미표시 단언을 더했다.

## 2026-12-10 · LM24 경기 일정 화면을 첫 출시에서 숨김(빌드 변수, 기본 꺼짐)

- 근거: 2026-12-10 대표 승인 ②(LAUNCH_DECISION D2-A). 일정 수집·OE 수집 워크플로는 이미 수동 정지(작업 지시 기준, 이번 작업에서 `gh`로 다시 확인하지 않음)라 발행된 `schedule.json`은 계속 오래된다. 오래된 일정이 최신처럼 보이지 않게 한다.
- 새 `web/app/schedule-launch.ts`: 빌드 변수 `VITE_SCHEDULE_ENABLED`(정확히 `true`만 켜짐, 기본 꺼짐). `scheduleEnabled(raw)`는 순수 판정 함수, 환경값은 `SCHEDULE_ENABLED`에서만 읽는다(LM23과 같은 규칙).
- 꺼진 빌드에서 바뀌는 것(`web/app/radar-dashboard.tsx`):
  - `schedule.json`·`schedule-changes.json`을 요청하지 않는다(`loadScheduleAndChanges` 호출 1곳을 변수 조건으로). 일정 상태는 처음부터 `unavailable`이라 상대 우선순위·긴급 브리프 계산에 일정이 들어가지 않는다.
  - 숨긴 영역: 내 팀 렌즈의 일정 상태 줄과 일정 검토 메모, 빠른 시작 '선택한 상대 다음 경기' 카드, 내 팀 카드의 'NEXT OFFICIAL FIXTURE' 상자, 경기 당일 패널(`TargetMatchDayPanel`).
  - 문구: 상대 준비 순서 설명과 점수 설명에서 '공식 대진 일정'·'확정 대진 선배치·공식 대진 최대 30'을 뺐다. 빠른 시작 카드 번호는 01부터 다시 매긴다. 카드 수에 따라 `two-up`/새 `one-up` 배치(`globals.css`).
- `web/app/data-trust-bar.tsx`: 새 선택 속성 `scheduleEnabled`(생략 시 기존처럼 표시). 끄면 '공식 일정' 신호·설명 문단·원본 링크를 빼고, 자동 보호 판정을 분석 데이터만으로 한다(일정 미연결 때문에 '일정 보호'가 뜨지 않음). 영역 이름은 '데이터 최신성 상태', 2칸 배치 `.no-schedule`.
- 워크플로: `schedule-refresh.yml`·`hosted-oe-sync.yml`의 `schedule:`/`cron` 줄을 주석으로 바꿨다(복구용 값은 주석에 남김). 수동 실행(`workflow_dispatch`)은 그대로.
- 바꾸지 않은 것: 수집 코드, 레지스트리, 공개 피드 파일(`web/public/feed/schedule*.json`), 일정 계산 모듈(`team-context`·`target-match-day`·`schedule-review`), `production-watchdog.yml`의 예약 실행.
- 교차 검수 1회차 반영: `/proof` 소개 문구 3곳(`web/app/submission-proof.tsx` — '다음 공식 일정을 동일 시점으로 고정', '공식 일정과 상대 연결', '공식 일정, 공개 선수 선택, 상대 우선순위')을 같은 변수로 조건화했다. 꺼진 빌드에서는 공개 픽·상대 선택만 설명한다. `rendered-html.test.mjs`의 `/proof` 테스트에 세 문구 없음(켜진 빌드에서는 있음)과 '공식 일정' 글자 없음 단언을 추가했다.
- 테스트:
  - 새 `web/tests/schedule-launch.test.mjs`(2개): 판정 경계값, `DataTrustBar` 꺼짐 상태 4가지에서 '일정' 글자·원본 링크 없음, 생략 시 기존 표시. `web/package.json` test 목록에 추가.
  - `rendered-html.test.mjs`: 새 LM24 테스트 1개(기본 빌드에서 `/team`·`/radar`·`/proof`에 일정 영역 표시 11종 없음, `/team`에 '공식 일정' 없음, 요청 1곳·영역 게이트 소스 확인, 변수를 켠 빌드에서는 건너뜀). 기존 팀 화면 테스트의 일정 단언은 `SCHEDULE_ON` 조건으로.
  - Python: `test_ops_scripts.py`(새 도우미 `assert_schedule_trigger_paused` — 실제로 읽히는 줄에 `schedule:`/`cron:` 없음, 수동 실행 유지, 주석에 복구값), `test_hosted_history_acquisition.py`(cron 줄이 주석).
  - 실행 결과: 미측정(AIWS 실행 예정). 기본 빌드 건너뜀은 없음(새 LM24 테스트는 변수를 켠 빌드에서만 건너뜀). 타입 검사·lint·e2e·실제 브라우저 화면: 미확인.

## 2026-12-10 · LM23 크리에이터 기능을 첫 출시에서 끔(빌드 변수, 기본 꺼짐)

- 근거: 2026-12-10 대표 승인 ③(LAUNCH_DECISION D4 A+E), `docs/SOURCE_DEPENDENCY_MAP_2026-12-04.md` 4장 대안 E(메뉴 링크 + `/creator/` 직접 경로 + `CreatorExportLab` 렌더링을 모두 막아야 스플래시 사용이 멈춤).
- 새 `web/app/creator-launch.ts`: 빌드 변수 `VITE_CREATOR_ENABLED`. 앞뒤 공백·대소문자를 무시한 정확한 `true`일 때만 켜진다. 비었음·`1`·`yes`·문자열이 아닌 값은 모두 꺼짐(오타로 켜지지 않게). 이 저장소의 빌드·배포 설정에는 변수를 넣지 않았다(기본 꺼짐). 준비 중 안내 문구 상수도 여기 둔다.
- ① 링크 숨김: 하단 메뉴 '전체 메뉴'(`app-navigation.tsx`), 상단 '연구 자료' 메뉴(`workspace-header.tsx`), 팀·레이더 화면 '10-SECOND START'의 '영상 아이템 만들기' 카드(`radar-dashboard.tsx`). 카드가 빠지면 넓은 화면에서 남은 두 카드가 한 줄을 나눠 쓴다(`globals.css` `.quick-start-grid.two-up`, 961px 이상만).
- ② `/creator/` 직접 경로: 대시보드 전체 대신 `크리에이터 기능은 준비 중입니다` 안내(`role="status"`), 모의 밴픽으로 가는 링크, Riot 비제휴 고지만 보인다. 고지는 기존 문구를 `RiotLegalNotice` 컴포넌트로 옮겨 두 곳에서 같이 쓴다(문구·마크업 변경 없음).
- ③ `CreatorExportLab`: 렌더링 위치 1곳(`radar-dashboard.tsx`)을 변수로 감쌌다. 이 컴포넌트가 스플래시를 쓰는 유일한 곳이므로(화면 배경, PNG 두 경로, 장면 JSON `image_url`) 꺼져 있으면 어느 화면에서도 스플래시 요청·PNG 생성이 없다.
- 그대로 둔 것: 챔피언 초상화(아이콘) 표시, Riot 고지, 크리에이터 모듈 코드(`creator-export.tsx` 등), `/creator/` 정적 페이지 파일과 제목(`Creator Studio · …`), 크리에이터 브리프 피드(`current-creator.json`) 불러오기. 브리프는 JSON 자료이고 스플래시 주소를 담지 않는다(화면에서 쓰이지 않을 뿐). 연결되지 않은 `product-home.tsx`의 크리에이터 링크는 import가 없어 고치지 않았다(LM14 기준, 실제 빌드 화면 미확인).
- 테스트
  - 새 `web/tests/creator-launch.test.mjs`(2개): 변수 판정 경계(빈 값·`1`·`yes`·숫자·NaN·inf·아주 큰 수·객체·배열·10만 자 문자열은 꺼짐), 모듈 값이 실행 환경과 일치, 하단 메뉴에 크리에이터 링크 유무. `web/package.json` test 목록에 추가.
  - `rendered-html.test.mjs`: 새 테스트 2개 — (a) 기본 빌드에서 `/`·`/draft`·`/team`·`/t1`·`/radar`·`/proof`·`/creator` 모두 스플래시 주소·`creator-export`·`PNG 저장`·`장면 JSON`·크리에이터 링크가 없고, `/creator`는 준비 중 안내·Riot 고지, `/team`은 챔피언 아이콘·고지 유지(변수를 켠 빌드에서는 건너뜀) (b) 소스 검사: `CreatorExportLab` 렌더링 위치 1곳이 변수 조건 안, 다른 화면 파일에 스플래시 주소 없음(항상 실행).
  - 기존 크리에이터 단언은 변수를 켠 조건(`CREATOR_ON`)으로 유지: 홈·밴픽 메뉴 목록, 팀 화면의 CREATOR EXPORT LAB 단언과 순서, 집중 화면 경로의 `/creator`, '다섯 장면 크리에이터 흐름' 테스트(꺼진 빌드에서는 건너뜀 1개 추가). 꺼진 빌드에서는 반대로 '없음'을 단언한다. `workspace-header.test.mjs`도 같은 방식. 크리에이터 순수 함수 테스트(장면·스토리보드·T1 관점)는 변수와 무관하게 그대로 실행된다.
  - 실행 결과: 미측정(AIWS 실행 예정). 예상 건너뜀 증가 1개(기본 빌드에서 크리에이터 흐름 테스트). 변수를 켠 빌드(`VITE_CREATOR_ENABLED=true npm test`)의 실행은 미확인. 타입 검사·lint: 미확인. 실제 브라우저 확인은 교차 검수 1회차에서 e2e로 추가했고, 실행 결과는 미측정이다.
- 교차 검수 1회차 반영
  - `creatorEnabled(raw)`에서 환경값 기본 인자를 없앴다. 환경값은 `CREATOR_ENABLED`를 만들 때만 읽는다. 전에는 인자 없이(`undefined`) 부르면 환경값을 썼기 때문에, 변수를 켠 빌드에서 '`undefined`는 꺼짐' 단언이 실패하는 모순이 있었다. 인자 없는 호출이 꺼짐인지도 단언에 추가했다.
  - 새 e2e `web/tests/e2e/creator-off.spec.mjs`(2개 × desktop·mobile-width): 기본 Pages 빌드에서 7개 화면을 실제 브라우저로 연다. 확인하는 것은 스플래시 요청 0건(요청은 가로채 막고 기록), 캔버스 이미지 인코딩(`toBlob`·`toDataURL`·`convertToBlob`) 0회, 크리에이터 링크·`#creator-export`·`PNG 저장` 버튼 0개, `/creator/` 준비 중 제목·모의 밴픽 링크·Riot 고지다. 변수를 켠 빌드에서는 건너뛴다. 브라우저 테스트 실행 결과: 미측정.
- 판단 근거: 변수는 `VITE_GOATCOUNTER_CODE`(LM22)와 같은 방식(`import.meta.env`)으로 읽는다. 테스트는 `npm test`가 같은 환경으로 `dist/`를 빌드하므로 `process.env.VITE_CREATOR_ENABLED`로 켜짐 여부를 맞춘다.

## 2026-12-10 · LM22 출시 최소 계측 어댑터(GoatCounter, 기본 꺼짐, 외부 연결 없음)

- 근거: 2026-12-08 대표 지시(GoatCounter 채택), `docs/ANALYTICS_AND_MONETIZATION.md` 이벤트 계약·'지문 채취 금지·PII 금지'. Business-HQ `LAUNCH_ACQUISITION_2026-12-08.md` 8·9절 원문은 이 작업에서 보지 않았다(첨부 없음, ROADMAP 요약만 사용).
- 새 `web/app/usage-analytics.ts`
  - 사이트 코드: 빌드 변수 `VITE_GOATCOUNTER_CODE`. 비었거나 형식이 틀리면(소문자·숫자·`-`, 최대 50자) 꺼짐 → 요청 0, 저장 0, 스크립트 삽입 없음. 이 저장소의 빌드·배포 설정에는 이 변수를 넣지 않았다(기본 꺼짐).
  - 보내는 것: 페이지 방문 `p`=`location.pathname`에서 정한 고정 화면 경로만(검색 문자열·hash는 읽지 않음). 허용 경로는 `/`·`team`·`t1`·`creator`·`radar`·`draft`·`proof`이고 Pages 기준 경로(`/pro-meta-intelligence`)와 `index.html` 유무를 허용한다. 보낼 때는 `<기준>/<화면>/` 형태로 맞춘다. 그 밖의 경로(`/draft/alice`·`/room/abc123` 같은 이름·식별자 포함)는 `/(other)`로 보낸다. `r`=진입 주소 `ref` 값이 `yt·ig·tt·inven·etc`면 그 값, 다른 값이면 `etc`, 없으면 보내지 않음(`document.referrer` 미사용). 이벤트는 `draft_completed·scenario_compared·share_link_created·return_7d` 4개만 `p=<이름>&e=true`로 보내고 다른 속성은 없다.
  - 전송 방식: `fetch` GET만 쓴다(`no-cors`, `credentials: omit`, `referrerPolicy: no-referrer`). `fetch`가 없으면 보내지 않는다(이미지·스크립트 대체 없음). GoatCounter `count.js`는 쓰지 않는다. 같은 이벤트는 페이지 로드당 20회까지.
  - 재방문: localStorage `pmi.usage-stats.last-visit`에 YYYY-MM-DD 하나만 둔다. 1~7일 사이 재방문의 첫 페이지 방문 때 `return_7d` 1회. 깨진 값·미래 날짜는 이벤트 없이 오늘로 덮는다.
  - '이용 통계 보내지 않기': localStorage `pmi.usage-stats.opt-out`. 켜면 즉시 전송 0, 저장된 방문 날짜도 지운다. 저장소를 읽을 수 없으면 보내지 않는 쪽으로 처리한다.
- 새 `web/app/usage-stats-settings.tsx`: `UsagePageview`(페이지 로드당 방문 1회, 화면 출력 없음), `UsageStatsSettings`(체크박스 + 보내는 범위 안내 + '개인정보 처리방침' 자리).
- 연결: `radar-dashboard.tsx`(`UsagePageview`), `draft-lab.tsx`(`draft_completed`, 하단에 설정), `draft-share-panel.tsx`·`draft-result-panel.tsx`(`share_link_created`), `experiment-comparison-panel.tsx`(기준 A↔실행 B 한 쌍당 `scenario_compared` 1회).
- 개인정보 처리방침 화면: 코드 검색(`개인정보`·`privacy`)으로 없음을 확인했다. 밴픽 화면 하단 설정 안에 접힌 자리만 만들고 '문구 준비 중' 안내만 넣었다. 문구 확정은 대표 몫.
- 설정 위치: 밴픽 화면 하단(`studio-preview-footer`)에만 있다. 선택값은 브라우저 전체에 적용되지만 다른 화면(팀·레이더 등)에는 설정 표시가 없다.
- `draft_completed` 조건: 20번째 선택을 확정하는 경로 두 곳에서만 확정 직전의 19개 보드를 기억한다(`confirmChampion`의 직접·방 선택, 자동 상대 선택). 그 뒤 보드가 '같은 19개 + 1개'가 되면 1회 센다(`draftCompletionStep`). 방에서 서버 반영을 기다리는 동안 같은 19개면 유지한다. 그 밖의 변화(복원·파일 불러오기·공유 링크·픽 바꾸기 되돌리기·되돌리기·초기화)는 세지 않고 기억을 지운다. 19개 상태에서 완료본을 불러와도 세지 않는다.
- 교차 검수 1회차 반영(2026-12-10):
  - 경로 문자 검사를 고정 화면 경로 허용 목록으로 바꿨다. 영문 이름·방 식별자 경로를 막는 테스트를 추가했다.
  - 설정 안내를 체크박스 동작과 같은 방향으로 고쳤다('체크하면 보내지 않습니다…').
  - 완료 이벤트 판정을 '개수 19→20'에서 '확정 경로에서 기억한 19개 + 1개'로 바꿨다(19개에서 완료본 불러오기는 미집계).
  - 이미지 대체 전송을 없앴다(쿠키 미첨부를 보장할 수 없어서).
  - 테스트 이름에서 '밴픽 기능 유지' 주장을 뺐다. 밴픽 동작은 기존 테스트가 맡는다.
- 교차 검수 2회차 반영(2026-12-10): 전송 테스트가 `undefined`를 넘기면 기본값으로 실제 `fetch`가 골라져 외부 요청을 시도할 수 있었다. `beacon(url, fetcher)`의 기본값을 없앴고, 실제 `fetch`는 브라우저 연결부(`usageAnalytics()`)에서만 넘긴다. 전송 테스트는 전역 `fetch`를 호출 횟수를 세는 가짜로 바꿔 두고, 쓸 수 없는 값을 넘겼을 때 호출 0회를 확인한다. 테스트 주소는 `.invalid` 도메인을 쓴다.
- 새 테스트 `web/tests/usage-analytics.test.mjs`(하위 17개), `web/package.json` test 목록에 추가. 실행 결과: 미측정(AIWS 실행 예정). 타입 검사·lint·e2e·실제 브라우저 전송·GoatCounter 수신: 미확인. 완료 이벤트는 판정 함수 단위 테스트와 연결 위치 소스 검사만 있고, 화면을 실제로 조작하는 테스트는 없다(미확인).

## 2026-12-07 · LM20b 밴픽 → 가정값 제안을 시뮬레이션 화면에 연결, 다른 밴픽 A/B 비교 허용, 시나리오 파일 v2(모델 계산 변경 없음)

- 제안 패널(`web/app/experiment-replay-panel.tsx`, 새 `web/app/draft-assumption-suggestion-panel.tsx`, `experiment-replay-panel.css`)
  - 입력이 준비되면 고정된 분석 자료(`draft-lab.tsx`가 넘기는 `seriesReport ?? liveReport`)로 `suggestAssumptions`를 계산한다. 사용자가 고치지 않은 팀의 입력란은 제안값에서 시작한다.
  - 사용자는 입력란을 그대로 고칠 수 있다. 팀마다 `밴픽 제안: 라인 … · 운영 … · 한타 … (입력값 = 제안값 | 입력값이 현재 밴픽 제안과 다름)`을 보여 준다. 값이 다를 때만 `현재 밴픽 제안값으로 채우기` 버튼이 보인다. `제안 이유 (작성 규칙, 실제 경기에서 측정하지 않음)` 접기 안에 규칙별 이유(`data-rule`)를 둔다.
  - 경계 문구는 규칙 버전(`draft-assumption-rules-v1`)·계수 안내와 `실제 경기에서 검증된 예측값: 검증된 예측 없음 · 아래 실행 결과는 사용자 가정 기반 결과입니다.`이다. 검증된 예측값과 사용자 가정 기반 결과를 따로 적었다.
  - 제안할 수 없을 때(자료가 다름, 밴픽·역할 모순 등)는 이유와 실제 입력 상태에 맞는 안내(`suggestionUnavailableNote`)를 보여 준다. 고친 팀이 없으면 `입력란은 0(중립)에서 시작합니다.`, 한 팀만 고쳤으면 `직접 고친 입력값은 그대로 두고, 고치지 않은 팀은 0(중립)을 씁니다.`, 두 팀 모두 고쳤으면 `직접 고친 입력값은 그대로 둡니다.`를 쓴다. 이 부분은 교차 검수 1회차를 반영한 것이다. 분석 자료가 없으면 기존처럼 0에서 시작한다.
  - 기존 경계 문장 끝에 `밴픽은 아래 가정값 제안(작성 규칙, 고칠 수 있음)을 통해서만 반영됩니다.`를 더했다. 고정 맥락 이름표는 `참고 고정 맥락(모델 직접 미사용, 가정값 제안 규칙의 근거)`로 바꿨다.
- 다른 밴픽 A/B 비교(`web/app/experiment-comparison.ts`, `experiment-comparison-panel.tsx`)
  - `compareExperimentRuns(…, { allowDraftChange: true })`일 때만 DRAFT·ROLES 거절을 풀고 `draftChange`를 돌려준다. 내용은 팀별 픽·밴 추가/제외, 역할 변경, 선픽 진영·이전 세트 변경 여부다. 옵션 값은 문자 그대로 `true`(자기 속성)만 인정한다.
  - 옵션이 없으면 기존 엄격 비교 그대로다. 재현 번호·로스터·자료·팀·규칙 버전 조건은 옵션이 있어도 그대로 거절한다.
  - 비교 패널만 옵션을 쓴다. 새 `DraftChangeBasis`가 `밴픽 차이 (A → B)`(챔피언·역할)와 팀별 `제안 A … → B …`(실행마다 `제안값 그대로`/`사용자가 고친 값`)를 보여 주고, A·B 제안 이유를 접기로 둔다. 근거를 다시 만들 수 없으면 근거를 표시하지 않는다고 적는다.
  - 밴픽은 다르지만 가정값이 같으면 `이 모델은 가정값만 읽으므로 모델 결과 차이는 0입니다.`라고 적는다.
  - 다른 밴픽 비교일 때 결과 글 공유·기록·여러 재현 번호 패널은 숨기고 이유를 적는다. 그 모듈들은 같은 밴픽을 전제로 한 엄격 비교를 쓰기 때문이다.
- LM19 문구 수정(`web/app/simulation-tool-notice.tsx`): `밴픽만 바꿔서는 결과가 달라지지 않습니다`를 지웠다. 대신 `밴픽·선수는 모델 계산(assumption-manager-v1)에 직접 들어가지 않습니다. 밴픽을 바꾸면 작성 규칙(실제 경기에서 측정하지 않음)으로 만든 가정값 제안이 바뀌고, 그 가정값을 통해서만 결과가 달라집니다. 제안값은 고칠 수 있습니다. 실제 경기에서 검증된 예측값: 검증된 예측 없음.`을 넣었다.
- 시나리오 파일 버전(`web/app/simulation-scenario.ts`, `simulation-readiness-panel.tsx`)
  - `manager-scenario`의 `schema_version`을 1에서 2로 올렸다. v2는 최상위 키 `assumption_suggestion_rules: "draft-assumption-rules-v1"` 하나만 더한다. 제안값 자체는 저장하지 않고 늘 다시 계산한다.
  - v1 파일도 계속 읽는다(`MANAGER_SCENARIO_LEGACY_SCHEMAS = [1]`, 버전별 정확한 키 검사). 읽은 뒤 화면에 `이전 형식(v1) 파일이라 가정값 제안 규칙 기록이 없습니다. 가정값 제안은 현재 규칙(draft-assumption-rules-v1)으로 다시 계산합니다.`를 덧붙인다.
  - 다음 파일은 거절한다: 규칙 버전이 다른 v2, 규칙 키가 없는 v2, v2 키를 가진 v1, 미래 버전(3), 문자열 버전.
  - 규칙 상수는 `simulation-scenario.ts`에 두고 제안 모듈이 다시 내보낸다(`SUGGESTION_RULES_VERSION`). import 순환을 막기 위해서다.
- wip `docs/wip/lm20_20261207/` 재사용
  - `tracked.diff`의 화면 연결 부분과 패널 초안을 검토해 옮겼다. 패널 초안의 중복 `suggestionValuesText`·`signedValue`는 지우고 모듈 함수를 가져다 쓴다. wip는 시나리오 형식을 바꾸지 않았지만, ROADMAP 요구에 따라 버전을 올렸다.
  - 테스트 초안의 A/B·패널 하위 테스트 2개를 옮기고 보강했다.
  - wip 폴더는 이 작업에서 지우지 않았다(삭제 명령·도구를 쓰지 않음). 다만 교차 검수 시점(2026-12-10) 확인 결과 `docs/wip/`에 파일이 없다. 누가 언제 제거했는지는 미확인이다. 위 검토·재사용은 폴더가 있던 LM20b 첫 작업 중에 했다.
- 테스트(새로 쓰거나 고침)
  - `web/tests/draft-assumption-suggestion.test.mjs`에 LM20b 하위 테스트 3개를 더해 총 15개가 되었다.
    - A/B: 기본 거절, 옵션이 있을 때 허용, 밴픽 차이 내용, 같은 밴픽이면 엄격 비교와 같은 결과, 중립 가정이면 결과 차이 0, 재현 번호·로스터 차이는 거절, 잘못된 옵션 값·상속 속성·신뢰하지 않는 사본은 거절.
    - 패널 서버 렌더링: 입력란이 제안값에서 시작함, 경계 문구, 제안 이유, 다른 밴픽이면 다른 시작값, 자료가 다르거나 없으면 0, 제안 불가 안내 문장(고친 팀 0·1·2개, 비정상 값).
    - 빠진 검증(미확인): 실제 입력 수정 뒤 값 유지, `현재 밴픽 제안값으로 채우기` 복원, 밴픽 변경부터 A/B 비교까지의 화면 상태 전환. 서버 렌더링 테스트로는 상태 변경을 재현할 수 없고, 브라우저(e2e) 테스트는 추가하지 않았다.
    - `DraftChangeBasis` 렌더링: 챔피언·역할 차이, 제안 A→B, 사용자가 고친 값 표시, 근거를 만들 수 없는 경우.
  - `rendered-html.test.mjs` LM19 테스트: 옛 문구가 없어야 하고, 새 문구·검증된 예측 없음·밴픽 경계 문장이 있어야 하며, 첫 렌더링에는 제안 상자가 없어야 한다.
  - `simulation-scenario.test.mjs`: v2 내보내기(`schemaVersion`), 거절 경우(미래 버전 3·문자열/비정상 버전·규칙 키 누락/다른 값/문자열 아님·v2 키를 가진 v1), 하위 테스트 `LM20b: legacy v1 files … are still read`.
  - e2e 3개: `simulation-readiness`는 v2·규칙 키를 확인하고 미래 버전을 3으로 바꿨다. `experiment-replay`는 중립 시작 단언을 제안값 단언으로 바꾸고 이후 0을 직접 채운다. `experiment-comparison`은 실행 전에 0을 직접 채운다.
- 실행 결과: 미측정(AIWS 실행 예정). 타입 검사·lint·e2e·실제 브라우저 동작은 미확인이다.
  - `rosterShift` 테스트(분석 자료의 11번째 선수를 다른 팀 지원 자리에 넣기)가 준비 검사를 통과하는지는 wip 초안을 따른 것이며 미확인이다.
- 바꾸지 않은 것: 모델(`simulation-core.ts`, `assumption-manager-v1`)·계수·사건, 제안 규칙 로직(LM20a), 공유 링크·기록·여러 재현 번호 모듈.

## 2026-12-07 · LM20a 밴픽 → 가정값 기본 제안 규칙 모듈·단위 테스트(화면 연결은 LM20b, 모델 계산 변경 없음)

- 새 파일 `web/app/draft-assumption-suggestion.ts`(wip `docs/wip/lm20_20261207/` 초안을 검토해 옮김): `suggestAssumptions(report, snapshot, nameOf?)` 순수 함수, 규칙 버전 `draft-assumption-rules-v1`.
  - 입력: 고정 입력의 밴픽·사용자 역할 배정·로스터, 같은 입력에 고정된 분석 자료(팀 `priority_picks`, 선수 `player_profiles` 챔피언 관측 경기 수)만 쓴다.
  - 규칙 5개(한 단계 0.1, 상한 있음, 표 `SUGGESTION_RULE_TABLE`):
    - 라인 +: 역할에 배정한 챔피언을 그 자리 선수가 분석 자료에서 쓴 기록이 있음(최대 +0.5)
    - 운영 +: 팀 우선 픽을 이번 세트에 확보(최대 +0.3) / 운영 −: 팀 우선 픽이 상대 밴에 막힘(최대 −0.3)
    - 한타 +: 상대 우선 픽을 밴(최대 +0.3) / 한타 −: 상대가 자기 우선 픽을 확보(최대 −0.3)
  - 규칙마다 챔피언·역할·관측 경기 수를 적은 이유 문장을 만든다. 예: `팀 우선 픽 3개 확보 (Gnar — 팀 기록 3경기, …) → 운영 가정 +0.3`. 상한을 넘으면 `(최대 0.3까지만 반영)`을 붙인다.
  - 표시용 상수 `SUGGESTION_COEFFICIENT_NOTE`(계수는 작성 규칙이며 실제 경기에서 측정하지 않았습니다)와 `VERIFIED_PREDICTION_NOTE`(실제 경기에서 검증된 예측값: 검증된 예측 없음)를 둔다. 화면 표시는 LM20b에서 한다.
  - 보조 함수: `suggestionDraft`(기존 입력란 문자열로 변환), `matchesSuggestion`(입력값 = 제안값 판정), `suggestionValuesText`·`signedValue`(표시 문자열).
  - ROADMAP 예시 같은 챔피언 분류(근접·돌진 등) 규칙은 만들지 않았다. `web/app`을 검색해 그런 분류 자료가 없음을 확인했다.
  - 실패 처리: 다음 경우에는 제안하지 않고 이유 문장을 돌려준다. 예외는 밖으로 던지지 않는다.
    - 분석 자료 내용이 입력에 고정된 자료와 다름. report를 `structuredClone`한 새 객체로 식별자를 계산한다. `evidenceIdentityOf`는 객체마다 결과를 캐시하므로, 원본을 그대로 쓰면 같은 객체를 제자리에서 고쳐도 옛 식별자로 통과하기 때문이다. 규칙도 이 사본만 읽는다.
    - 밴픽·역할 배정이 규칙에 맞지 않음: 기존 `buildDraftComparisonSnapshot`으로 다시 검증한다(밴픽 20개, 순서, 중복, 피어리스 잠금, 선픽 진영, 두 팀이 분석 자료에 있는지, 역할이 그 팀의 이번 세트 픽인지·중복인지). 규칙은 다시 검증된 선택·역할만 읽는다. 로스터는 다시 확보하지 않는다. 혼합 입력의 시즌 선수 자리는 분석 자료 밖이기 때문이며, 분석 자료에 없는 선수는 규칙에 걸리지 않을 뿐이다.
    - 분석 자료에 두 팀 기록이 없음(빈 배열·한 팀만 있음·배열이 아님)
    - 입력 형식 이상(알 수 없는 범위, 역할 없음, 두 팀 ID가 같음), 이름 함수의 예외
    - 참고: `simulationInputKey`는 범위·형식 확인용으로만 호출한다. 밴픽 검증은 하지 않는 함수다.
  - 건너뛰는 자료 행: NaN·무한대·음수·소수·2^53 이상 경기 수, 문자열이 아닌 ID, 80자 초과 ID, 같은 챔피언의 뒤쪽 중복 행.
  - 값은 0.1 단위 정수로 더한 뒤 [-1, 1]로 제한하고 −0은 0으로 바꾼다. 같은 입력이면 늘 같은 결과다(난수·시각 없음).
  - wip 초안과 다른 점: 우선 픽 중복 행은 첫 행만 쓰고, 빈 선수 이름은 ID로 대신하며, 규칙 표를 깊게 동결했다. `suggestionValuesText`는 패널 파일에서 이 모듈로 옮겼다. 교차 검수 1회차를 반영해 밴픽·역할 재검증, 캐시되지 않은 자료 식별자, 두 팀 기록 필수를 더했다.
- 테스트: 새 `web/tests/draft-assumption-suggestion.test.mjs`를 `package.json` test 목록에 추가했다(하위 테스트 12개).
  - 교차 검수 1회차에서 3개를 추가했다.
    - 모순 입력 거절: 밴픽 0개·19개, 밴된 챔피언 픽, 역할 중복, 상대 팀 픽·밴 챔피언을 역할에 배정, 잘못된 선픽 진영
    - 고정된 report 객체를 제자리에서 고치면 거절, 되돌리면 다시 제안(선수 기록 수정 포함)
    - 두 팀 기록이 없는 자료 거절
  - 조합 2개의 제안값·규칙별 이유·챔피언/역할
  - 규칙 표·문구 상수, 이름 함수(문자열이 아님·빈 값·예외)
  - 결정성·입력 불변, 상한, 거절 경우(다른 자료·null·숫자·문자열·배열·역할 없음·알 수 없는 범위·같은 팀 ID), 이상한 자료 행
  - 제안값이 기존 실행 입력(`buildExperimentRun`)에 그대로 들어가는지, 같은 밴픽·재현 번호면 모델 결과가 같은지, 다른 밴픽이면 모델 입력 가정값이 다른지
  - 실행 결과: 미측정(AIWS 실행 예정). 직전 기록은 LM19 1차 실행의 1 failed, 950 passed, 10 skipped이고, LM19 수정 뒤 재실행 결과도 미측정이다.
- 바꾸지 않은 것: 화면(`experiment-replay-panel.tsx`·`draft-lab.tsx`·`simulation-tool-notice.tsx`), `experiment-comparison.ts`(밴픽 제한 완화), 모델(`simulation-core.ts`), 재현 파일 형식. 이 부분은 모두 LM20b 범위다. 재현 파일 형식이 바뀌지 않았으므로 버전도 그대로다.
- wip 폴더 `docs/wip/lm20_20261207/`는 지우지 않았다. LM20b가 `tracked.diff`의 화면 연결 부분과 패널 초안을 재사용해야 하기 때문이다. 패널 초안은 `suggestionValuesText`를 직접 정의하므로, 옮길 때 이 모듈의 함수를 가져다 쓰도록 고쳐야 한다.
- 미확인: 타입 검사·lint·테스트(직접 실행하지 않음).

## 2026-12-07 · LM19 시뮬레이션 화면을 '밴픽 전략 검증 분석 도구 — 사용자 가정 기반 실험'으로 정리(안 A ①②, 모델 변경 없음)

- 새 파일 `web/app/simulation-tool-notice.tsx`(+ `.css`): 시뮬레이션 탭 맨 위 안내(제목 `밴픽 전략 검증 분석 도구 — 사용자 가정 기반 실험`, "결과 분포와 근거를 보여 줌 · 실제 경기 예측 아님 · 픽·밴을 권하지 않음 · 밴픽·선수는 참고 맥락이라 밴픽만 바꿔서는 결과가 달라지지 않음"). `report.fixture_only === true`이면 데모 자료 안내(`role="status"`)를 함께 표시.
- 결과 수치 옆 표시 `사용자 가정 기반 실험, 실제 경기 예측 아님 · 반복 N회`: 단일 실행(반복 1회, 재현 번호 표시)은 모델 상태 수치 바로 위, 여러 재현 번호 비교는 팀별 결과 목록 바로 위(분모 = `summary.denominator`, A·B 각각). 양의 안전 정수가 아니면(0·음수·소수·NaN·무한대·2^53·문자열·null) `반복 횟수 미확인`으로 표시하고 추정하지 않음.
- 문구 정리(지시·승리·점수 표현): 여러 재현 번호 비교 `모델 내부 승리` → `모델 안에서 이 팀 쪽으로 끝난 반복 …회`, 표 머리 `승리 A → B` → `모델 결과 쪽 A → B`, 복사 요약 `이긴 횟수` → `이 팀 쪽으로 끝난 반복`, `경기 끝난 분` → `모델 실행이 끝난 분`(+ 경계·반복 횟수 한 줄 추가), 시간 제한 이유 `(기지·자원 점수)` → `(기지 내구도·모델 자원 비교)`(화면·결과 글 둘 다).
- 바꾸지 않은 것: 계산 규칙·계수·이벤트 생성(`simulation-core.ts`·`experiment-replay.ts`·`experiment-batch.ts` 무변경), 탭 이름 `시뮬레이션 준비`(다른 화면 안내 문구와 기존 단언이 참조), 기존 테스트가 고정한 문구(`모델 내부 승자`, `모델 킬`; `교전 우세`·`모델 교전 점수`는 1회차 검수 뒤 아래처럼 고침), `experiment-*` 가정값 링크 코드(새 공유 기능 없음).
- 지시형 문구 점검: 시뮬레이션 관련 `experiment-*`·`simulation-*` 파일의 `하세요`는 모두 조작 안내(입력·선택·재실행)이고 픽 지시는 없음을 검색으로 확인. 배당·베팅·보상·승률 숫자 표현 없음(새 단언으로 서버 렌더링 화면 확인).
- Riot 비보증 고지: 고지가 있는 `studio-preview-footer`는 모든 탭 패널 밖(패널이 닫힌 뒤)에 있어 시뮬레이션 탭에서도 보임. 새 단언으로 구조를 확인(실제 브라우저 화면은 미확인).
- `experiment-*` 링크: 코드 변경 없음. 동작은 기존 `experiment-input-link.test.mjs`·`experiment-link-notice.test.mjs`에 맡김(이번에 따로 실행·확인하지 않음).
- 테스트: `web/tests/rendered-html.test.mjs`에 LM19 테스트 1개 추가(탭 안내 위치·문구, 데모 안내 유무(서버 렌더링 첫 화면·데모 보고서·`fixture_only` 참/거짓), 금지 표현, 고지 위치, 경계 라벨·입력 경계, 두 결과 영역의 배치, 복사 요약). 실행 결과: 미측정(AIWS 실행 예정).
- 교차 검수 1회차 반영:
  - 남겨 두었던 게임식 표현을 고쳤다: 가정값 도움말 `모델 교전 점수` → `모델 교전 판정`, 사건 기록 `교전 우세 (모델 킬 +n)` → `모델 교전 판정 (모델 킬 +n)`. 고정 단언 2곳(`experiment-replay.test.mjs` 도움말, `experiment-event-log.test.mjs` 2줄)도 같이 고쳤다. 계산·이벤트 생성은 그대로.
  - A/B 비교 결과 표 바로 위에도 `사용자 가정 기반 실험, 실제 경기 예측 아님 · 반복 1회 (A·B 가정 각각, 같은 재현 번호 n)`를 넣었다(표를 `ExperimentComparisonOutcome`으로 분리, 표시 내용·`data-testid`는 같음).
  - 실행 뒤 화면 검사: 단일 실행 수치·결과를 `ExperimentReplayStates`·`ExperimentReplayOutcome`으로 분리(표시 내용 같음)하고, LM19 테스트가 실제 실행(공개 피드, 시드 42, A 중립·B 라인 0.8)을 만들어 수치·사건 기록·결과·A/B 비교 표를 렌더링해 경계 라벨 위치와 금지 표현(`점수·우세·승리·보상·배당·베팅·필승·픽 지시·승률/확률 숫자`)을 단언한다. 여러 재현 번호 비교 화면은 클릭 뒤 상태라 소스 위치 단언과 복사 요약 단언으로만 확인한다.
  - 남긴 표현: `모델 킬`·`모델 내부 승자`(결과 글, 기존 단언 고정)·탭 이름. 재생 연출 전체 판단은 대표 몫(LM17).
  - `experiment-*` 링크 동작과 Riot 고지의 실제 브라우저 표시는 여전히 미확인(코드 무변경·구조 단언만).
- AIWS 테스트 실패 반영(자동 수정 2회차):
  - 결과(AIWS 출력에서 옮김): `tests/test_web_suite.py::test_web_suite_passes` 1 failed, 950 passed, 10 skipped(122.58s). 실패 단언: LM19 테스트의 `assert.doesNotMatch(html, /class="simulation-tool-fixture"/)`(공개 빌드 화면에 데모 안내가 없어야 한다는 가정).
  - 원인: 테스트 가정이 틀렸다. `radar-dashboard.tsx:279`가 첫 상태를 동봉 데모 보고서 `sampleReport`(`fixture_only: true`)로 두고, 공개 피드는 클라이언트에서만 받아 교체한다. 그래서 서버 렌더링 화면은 데모 자료로 열리고, 데모 안내가 보이는 것이 맞는 동작이다. 앱 코드는 고치지 않았다.
  - 수정: 해당 단언을 "서버 렌더링 화면에 데모 안내가 정확히 1번 있음"으로 바꿨다. `fixture_only: false`이면 안내가 없다는 확인은 기존 부품 단위 단언(`SimulationToolNotice fixtureOnly=false`)이 맡는다. 재실행 결과: 미측정(AIWS 재실행 예정).

## 2026-12-07 · LM18 첫 출시 결재 안건(문서만)

- 목적: LM5·LM13~LM17 문서와 2026-12-07 e2e 기록을 모아 첫 출시(LM10) 결재 자료를 만든다. 새 기능 제안 없음. 코드·피드·레지스트리·예약 실행·외부 계정 변경 없음.
- 추가: `docs/LAUNCH_DECISION_2026-12-07.md`
  - 1 출시 필수 조건 C1~C14: ROADMAP상 LM10 의존·출시 점검(C1~C9)과 근거 문서가 출시 전 처리를 추천한 조건(C10~C14)을 나눴다. 충족: C1(LM5 회귀)·C6(친구 방 숨김)·C7(고지문 표시 존재)·C8(오래됨 표시). 부분 충족: C2(e2e 369/382, 실패 12건 환경 원인 판단, 재현 기록 없음). 미충족: C3(LM8)·C4(LM6)·C5(LM7)·C12(스플래시 PNG)·C14(LM19). 미결정·미확인: C10·C11·C13. C9(LM10 승인)는 미실시. 집계 4·1·5·3·1.
  - 1-3 LM17 2장의 '미확정' 위험 등급 칸에 LM15 등급을 자료별로 연결한 표(LM17 문서는 고치지 않음).
  - 2 무료 출시 조건 F1~F7과 수익화 조건 M1~M8을 분리했다. 수익화 허용 근거가 확보된 원천은 없다(LM15).
  - 3 사람만 할 수 있는 항목 H1~H12(원문 확인 6, 폼 생성, 실기기 검사, 재생 연출 판단, 문구 검수, 정책 갱신, 반영 승인).
  - 4 결재 안건 D1~D10(번호·선택지·추천·위험)과 권장 결정 순서. 추천: OE는 대표 원문 확인 후(D1-A), 일정 수집 보류(D2-A), 만료 중 새 공개 중지(D3-A), 초상화 유지 + 크리에이터 끄기(D4-A+LM14 E), 레지스트리 문구 정리(D5-A), 포털 등록 대상 출시 전 확인(D6-A), 무료(D7-A), Google Forms(D8-A), LM19 선행(D9-A), e2e 실패 재현 후 확정(D10-A).
- 교차 검수 1회차 반영(Codex): C14 집계를 미충족으로 통일했다. D8(Google Forms, ROADMAP 324행)·D9(LM19 등록, 336행)·D10(재현 지시, 325행)에 '기존 승인'을 표시해, 바꿀 때만 다시 결재하도록 했다. D10-B는 기존 재현 지시를 바꾸는 신규 결재안이라고 명시했다.
- 판단 근거: 선택지는 기존 문서(LM14·LM15·LM16·LM17, ROADMAP 대표 지시)에 있던 것만 옮겼다. 예외는 D10-B(신규 결재안으로 표시)다. D4에서 LM14 B·E 중 E를 추천한 이유: B는 PNG 두 경로 중 하나만 고쳐도 스플래시가 남고 JSON 주소를 따로 정해야 하며, E는 세 곳을 끄면 스플래시 사용이 모두 멈춘다. D9·D10은 ROADMAP에 LM10 의존으로 적혀 있지 않아 결재 안건으로 올렸다. 작업 지시의 `docs/DEVLOG.md`는 저장소에 없어 이 개발일지에 적었다.
- 검증: 코드 변경이 없어 테스트는 실행하지 않았다(AIWS 실행 예정). 최신 기록된 전체 테스트 결과는 LM16 완료 시 951 passed, 10 skipped in 135.81s(ROADMAP 기록)이다.
- 미확인: 실제 출시 빌드 화면, e2e 실행의 대상 커밋·건너뜀 1건 사유, LM5 이후 커밋 전수의 앱 코드 변경 여부, 갱신이 멈춘 `schedule.json`의 화면 표시, 개발자 포털 감사 기간, 원천 약관 원문, Google Forms 요금·한도.
- 커밋 SHA: 미생성(AIWS 커밋 시 확정).

## 2026-12-07 · LM16 사용자 의견 수집 방안 비교(LM7 준비, 문서만)

- 목적: LM12 질문안을 그대로 쓰는 전제로 의견 받을 통로를 비교해 LM7(대표 Google Forms 생성·변수 등록)의 판단 자료를 만든다. 코드·워크플로·저장소 설정·외부 계정 변경 없음.
- 추가: `docs/FEEDBACK_CHANNEL_OPTIONS_2026-12-07.md`
  - 0 근거: 의견 창은 네트워크 요청 없이 글만 만든다. `feedbackFormUrl`은 `https:`만 받아 `mailto:`는 거절한다(L4에서 개인 mailto 제거). 저장소는 공개, 이슈는 `production-watchdog.yml`이 운영 감시에 이미 쓴다. 이슈 템플릿은 없다.
  - 1 비교표: A Google Forms / B GitHub Issues / C mailto / D 기존 화면 내 의견 기록만 × 수집 개인정보·요금·보안/스팸·운영 부담·구현량(`FEEDBACK_FORM_URL` 재사용)·출시 차단.
  - 요금·한도·스팸 차단 기능은 저장소 근거가 없어 모두 '미확인'.
  - 3 추천 A(코드 변경 0, 변수 재사용, D 병행). 4 대표가 할 일 9단계(폼 생성·설정·요금/한도 화면 확인·변수 등록·배포 후 확인·응답 비공개 확인·응답 받기 끄기).
- 교차 검수 1회차 반영(Codex):
  - 출시 차단 칸을 "앱 동작은 막지 않음, 단 ROADMAP상 LM10은 LM7에 의존(327행)"으로 고쳤다. A는 LM7을 끝내면 조건 충족, B·C·D는 LM7 범위 변경 결정 없이는 LM10 의존 조건 미충족.
  - D가 LM12 질문안을 덮는다는 서술을 정정했다. 앱에 좋았던 점·오류/이상 동작 전용 문항이 없어 D는 '질문안 그대로' 전제를 충족하지 못한다.
  - "응답이 공개되지 않는다"는 단정을 대표가 확인할 운영 조건(공유·응답 요약·시트 공유)으로 바꾸고, 대표 할 일에 확인 단계를 넣었다.
  - 감시 워크플로 충돌 조건을 구체화했다: 열린 이슈 + `ops:publication-watchdog` 라벨로 대상 선택(제목은 조건 아님). 이 라벨이 붙은 의견 이슈는 본문 덮어쓰기·자동 종료 대상이 될 수 있어 사용 금지로 적었다.
  - 임시 저장(`serializeTesterFeedbackDraft`)은 연락처를 지우지 않고, 복사·저장 글(`buildTesterFeedbackText`)에서만 지운다는 차이를 적었다(네 안 공통, 코드 수정은 범위 밖).
- 판단 근거: B는 https 주소라 변수 재사용은 되지만 계정 공개·계정 없는 테스터 차단·운영 이슈 혼재·템플릿/문구 수정 필요. C는 현재 판정 코드로 걸 수 없고 L4 결정을 되돌린다. 작업 지시의 `docs/DEVLOG.md`는 저장소에 없어 기존 개발일지에 적었다.
- 검증: 코드 변경이 없어 테스트는 실행하지 않았다(AIWS 실행 예정). 최신 기록된 전체 테스트 결과는 LM14 완료 시 951 passed, 10 skipped(ROADMAP 기록)이다.
- 미확인: 각 서비스 요금·한도·스팸 기능·약관, 이슈 작성자가 라벨을 붙일 수 있는 권한 범위, 실제 폼 공유 설정, 실제 배포 화면.
- 커밋 SHA: 미생성(AIWS 커밋 시 확정).

## 2026-12-07 · LM15 원천 약관 대조 보고서(LM6 준비, 문서만)

- 목적: 운영 세션 원문 조사 기록(`docs/SOURCE_POLICY_EVIDENCE_2026-12-07.md`)을 근거로 레지스트리·수집 코드·예약 실행을 원천별로 대조한다. LM6(정책 갱신)·LM17(위험 등급 연결)·LM18(출시 결재)의 입력. 코드·레지스트리·예약 실행 변경 없음.
- 추가: `docs/SOURCE_POLICY_REVIEW_2026-12-07.md`
  - 2.1 레지스트리 설정과 구현 대조 8행(R1 OE 다운로드, R2 OE 로컬 가져오기, R3 OE 가공 결과 공개, R4 OE 원본 비공개 보관, R5 Data Dragon 게이트 경로, R6 Data Dragon 게이트 밖 경로, R7 Riot Web API, R8 LoL Esports 일정).
  - 2.2 약관 대조: 수집·저장·가공·제3자 재제공·자동 수집·상업 이용 판정, 위험 등급(높음: R1·R3·R8·R6 스플래시 PNG, 중간: R2·R4·R6 이미지 표시, 낮음: R5, 없음: R7), 무료 출시·수익화 영향.
  - 3 11-03 기존 검토와 달라진 점 13항목, 4 대표 직접 확인 조항 6개, 5 결재 안건 7개(일정 수집 A 보류 추천, OE는 대표 원문 확인 후 갱신 추천, 포털 등록은 무료 출시 전 대상 여부 확인 추천, 첫 출시 무료 추천 등).
- 교차 검수 1회차 반영(Codex):
  - 적용 여부가 미확인인 잠재 제한 조항을 '금지 근거 있음'으로 확정하던 판정(R6 스플래시 PNG 재제공, R8 일정 자동 수집)을 '미확인(잠재 제한: 조항)'으로 고쳤다. 위험 등급 '높음'은 유지했다.
  - R4 암호화 보관의 제3자 재제공을 '해당 없음'에서 '미확인'으로 고쳤다(클라우드 보관의 약관상 취급 원문 없음).
  - 판정값을 요청한 3가지로 줄이고, 동작 유무는 별도 칸 '구현된 동작'으로 뺐다.
  - 상업 이용을 원천 조건과 Riot 제품 정책으로 나누고, 예외·승인 요건의 적용 여부는 미확인으로 적었다. '수익화는 모든 원천에서 막힘'을 '수익화 허용 근거가 확보된 원천 없음'으로 고쳤다.
  - 결재 안건 6 추천을 B(무료 출시 뒤 등록)에서 A(출시 전 등록 대상 확인, 대상이면 등록·감사)로 바꿨다.
  - 기존 검토가 출처 표기 의무를 언급한 사실(`SOURCE_REGISTRY.md` 10-22 절)을 3장에 반영했다.
  - Data Dragon 게이트 밖 경로에 응답 크기 제한(10 MiB)도 적용되지 않는다는 점을 추가했다.
  - 3장 항목 수를 실제 행 수 13으로 고쳤다.
- 찾은 사실(코드 읽기로 확인, 실행 기록은 미확인):
  - ENABLED 원천 3개의 정책 검토가 2026-12-03T14:05Z에 만료되어 `PolicyGate`가 네트워크 요청을 거절하는 상태다.
  - Data Dragon은 게이트 밖 경로가 두 개 있다: 주 1회 `asset-version-check.yml`(`web/scripts/check-asset-version.mjs`)과 이용자 브라우저의 이미지·`champion.json` 직접 요청(`web/app/champion-assets.ts`).
  - `IMPORT_LOCAL_CSV` 게이트는 호출자 `retrieved_at`으로 판정해서, 만료 전에 받은 보관본은 지금도 가공에 쓸 수 있다.
  - 레지스트리 `retention_policy`("원본은 사용자 관리")와 달리 암호화 원본이 GitHub Actions 아티팩트에 90일 보관된다.
- 판단 근거: 작업 지시의 `docs/DEVLOG.md`는 저장소에 없어 기존 개발일지 `docs/DEVELOPMENT_LOG.md`에 적었다. 위험 등급 기준(높음·중간·낮음·없음)은 원문에 없어 이 문서에서 정의했다. 상업 이용은 제품 전체에 적용되는 Riot 조항이라 공통 각주로 묶었다.
- 검증: 코드 변경이 없어 테스트는 실행하지 않았다(AIWS 실행 예정). 최신 기록된 전체 테스트 결과는 LM14 완료 시 951 passed, 10 skipped(ROADMAP 기록)이다.
- 미확인: 실제 예약 실행 기록, OE·lolesports.com 약관 원문, Riot ToS 12~19조, 아티팩트 열람 범위, `ops/player_career_archive.py` 내부 구현.
- 커밋 SHA: 미생성(AIWS 커밋 시 확정).

## 2026-12-07 · LM17 경기 시뮬레이션 현황 전수 조사와 밴픽 전략 검증 도구 출시 경로(문서만)

- 목적: 2026-12-07 대표 지시(게임 기능 제외, 밴픽 전략 검증 분석 도구)에 맞춰 기존 시뮬레이션 구현을 조사하고 출시 경로를 정리한다. LM18 결재 안건의 입력. 코드·피드·레지스트리 변경 없음.
- 추가: `docs/DRAFT_SIMULATION_STATUS_2026-12-07.md`
  - 1 대표 요구 7가지별 상태: 구현됨 1(기존 구현 재사용), 일부 6, 없음 0. 핵심: 현재 모델(`assumption-manager-v1`)은 사용자 가정값 3개와 작성 규칙 계수만 쓰고 선수·챔피언·밴픽은 계산하지 않는다. 선수 기록은 참고 표시만 한다. 가정 A/B는 밴픽이 같을 때만 비교할 수 있다. 배치는 최대 30쌍이다.
  - 1-1 이미 측정된 숫자 인용(새로 재지 않음): AI 상대 프로 선택 top-3 일치율 HOLDOUT 27.5%(밴픽 품질·승률 아님), 승패 기준선(팀 Elo Brier 0.2355, LCK·EWC는 0.5보다 나쁨), Elo+챔피언 가중치는 팀 Elo보다 낫지 않았다(미입증). 가정 모델의 예측 정확도는 미측정(측정 대상 아님).
  - 2 실제 자료: 시즌 선수 카드·선수 시즌 기록·상대 브리프·패치 메타·승패 라벨 모두 Oracle's Elixir 하나에 의존. LM15가 아직 없어 위험 등급은 '미확정'으로 두고, 원문 조사 기록(`SOURCE_POLICY_EVIDENCE_2026-12-07.md`)의 판단만 인용했다.
  - 3 출시안 A(현행 가정 실험 정직 표시, 추정 2단위)·B(과거 자료 확률 모델 최소판, 추정 7~9단위)·C(첫 출시에서 제외, 1단위). 각 안의 정책 적합성(2.2 게임 아님·2.7 지시형 금지·2.3 베팅 금지). 추천 A, 재생 연출이 게임처럼 보인다고 판단되면 C.
  - 4 검증 계획: 사전 고정, 24시간 모의 공개 지연, DEV/VALIDATION/HOLDOUT. 2026-09 HOLDOUT은 이미 개봉되어 새 봉인 구간은 2026-11-18 이후 새 원본으로 한다. 기준선 4개(0.5·블루 비율·팀 Elo·Elo+챔피언) 대비 채택 규칙(제안).
- 상태: **조사 초안 작성, LM15 연결 대기**(완료 조건 (2) 위험 등급 연결이 LM15 미작성으로 미충족).
- 교차 검수 1회차 반영(Codex):
  - 안 C의 "문제 없음·OE 판단과 무관"을 정정했다. 시뮬레이션 관련 위험만 줄고, 남는 밴픽 판의 OE·Data Dragon 의존과 정책 검토는 그대로 필요하다.
  - 새 봉인 구간을 2026-11-18 이후로 확정한 서술을 고쳤다. 기존 문서는 그 기간을 '실제 시점 확인용'으로만 적었고 미사용 여부는 미확인이다. 미사용 확인 → 해시·기간·개봉 규칙 사전 고정을 거친 뒤에만 정하고, 확인이 안 되면 VALIDATION으로만 쓴다.
  - `CLAUDE_*SIMULATION*` 문서 6개 본문을 모두 읽고, 경기 전 입력 수용 감사 도구(`ops/audit_simulation_features.py`: 금지 필드, 수집 시각/모의 공개 시각 분리, 경기 내 통계 `UNSUPPORTED`)를 요구 1·3·7과 작업량에 반영했다(요구 3: 3~4 → 4~5단위).
  - 예측 성능 검증과 전략 변경 인과 효과 검증을 구분하는 문장을 0장·안 B·4장 7번에 넣었다.
  - 문서·개발일지·인계 문서의 상태 표기를 '조사 초안, LM15 연결 대기'로 맞췄다.
- 판단 근거: 작업 지시의 `docs/DEVLOG.md`는 저장소에 없고 기존 개발일지가 `docs/DEVELOPMENT_LOG.md`라서 여기에 적었다.
- 검증: 코드 변경이 없어 테스트는 실행하지 않았다(AIWS 실행 예정). 최신 기록된 전체 테스트 결과는 LM14 완료 시 951 passed, 10 skipped(ROADMAP 기록)이다.
- 미확인: 실제 빌드 화면의 시뮬레이션 패널 모습, `draft_scout_backtest.py` 실제 실행 결과 기록, LM15 위험 등급, OE 이용 조건 원문. 작업 단위 수는 추정.
- 커밋 SHA: 미생성(AIWS 커밋 시 확정).

## 2026-12-04 · LM14 자료 출처 의존 지도와 권리 안전 출시 대안(문서만)

- 목적: LM6(원천 정책 재검토, OE 약관 원문 확인 전까지 보류)·LM10(첫 출시) 판단 자료. 코드·피드·레지스트리 변경 없음.
- 추가: `docs/SOURCE_DEPENDENCY_MAP_2026-12-04.md`
  - 0 출처 목록(레지스트리 4개 + 외부 기사 링크), 1 화면·기능별 의존 지도(필수/보조 표시) + 현재 화면에 연결되지 않은 컴포넌트(대표팀·월즈·T1 브리프·product-home, import 없음).
  - 2 팀 로고·선수 사진 미사용 확인: `<img>` 43곳은 챔피언 아이콘과 저장소 안 일러스트 1개뿐, 외부 배경 이미지는 크리에이터 스플래시 1곳뿐.
  - 3 OE 없이 출시: 피드가 없으면 내장 데모가 그대로 쓰이고, 밴픽 판은 데모 팀 3개로만 동작한다. 화면을 숨기는 분기는 없어서 레이더·팀 분석·크리에이터·제출 증거는 데모 자료로 그대로 열린다(실제 경기 자료만 없음). 일정도 핵심 피드 성공 뒤에만 불러와서 표시되지 않는다. 데모에도 실제 팀명 `T1`이 보인다. 표는 '현재 화면 동작 / 사용할 수 없는 실제 자료 / 후속 변경 필요'로 나눴다.
  - 4 스플래시 사용처 3곳(화면 배경, PNG의 HTML 렌더링·Canvas 대체 두 경로, 장면 JSON `image_url` 주소). 대안 A~E(현행·내려받기에서만 제외·아이콘 대체·그림 없음·크리에이터 숨김), 추천 B 또는 E. B는 PNG 두 경로 모두에서 빼야 하고, JSON 주소는 따로 정한다.
- 교차 검수 1회차 반영(Codex):
  - 일정이 OE 없이도 남는다는 서술을 정정했다(`radar-dashboard.tsx` 421~437행에서 끝나서 481행 일정 로드까지 가지 않음).
  - '빠지는 기능'을 화면 제거가 아니라 데모 표시로 정정했다(크리에이터는 데모 보고서로 후보를 만듦, `creator-export.tsx` 353~363행).
  - 크리에이터의 `T1` 문구·`OBSERVED PLAYER` 선수 이름·챔피언 이름 표시를 의존 표와 이름 표에 추가했다.
  - PNG의 HTML 렌더링 경로(410행)와 JSON `image_url`(주소 제공)을 구분해 적었다.
  - 그림 확인: Codex가 `og.png`·히어로 그림을 열어 선수 사진은 없다고 확인했다. 문양·권리는 미확인으로 남겼다.
- 교차 검수 2회차 반영(Codex): 대안 E는 메뉴 제거만으로는 부족하다. `/creator/` 직접 경로(`web/app/creator/page.tsx` 10행)와 `CreatorExportLab` 렌더링(`radar-dashboard.tsx` 1240행, 공간 조건 없음)이 남기 때문이다. 세 가지를 모두 비활성화해야 한다고 고쳤다. TEAM·RADAR 화면에 실제로 보이는지는 미확인.
  - 5 선수·팀 이름 표시 위치 요약, 6 확인 범위.
- 근거: `src/pro_meta_intelligence/config/source_registry.json`, `web/app/*.ts(x)` 검색(`championImageUrl`·`championSplashUrl`·`href`·`team_name`·`player_name`), `web/public` 피드의 `source_id`.
- 검증: 코드 변경이 없어서 테스트는 따로 실행하지 않았다.
- 미확인: 실제 출시 빌드 화면, 히어로 그림 문양과 두 그림의 제작 출처·권리, 각 출처 약관 원문, 피드 없는 빌드의 전체 화면 표시, HTML 렌더링 경로에서 스플래시가 실제로 그려지는지.
- 커밋 SHA: 미생성(AIWS 커밋 시 확정).

## 2026-12-04 · LM13 실기기 수용검사 체크리스트(문서만)

- 목적: LM8(사람·실기기 수용검사, 휴대폰 1대·참가자 1~2명)을 준비한다. 코드 변경 없음. 검사는 하지 않았다.
- 추가: `docs/DEVICE_ACCEPTANCE_CHECKLIST_2026-12-04.md`
  - 0 준비(주소·커밋·기기·초기화 절차·참가자 안내), 1 참가자 과제 T1~T6(2026-12-01 문서 4장 과제, 과제별 중단 시간), 2 진행자 실기기 화면 확인 필수 13개 + 선택 3개.
  - 3 통과 기준: 실시 완료(빈칸·미실시 없음), 필수 항목 실패 없음, 막힘 참가자당 1개 이하, 높음 문제 0건, 개인정보 미기록. 미실시가 있으면 `보류`. T6 답변·시간은 판정에 쓰지 않는다.
  - 4 문제 기록 방법: P번호, 기대/실제/재현/심각도(높음·보통·낮음), 결과는 `docs/DEVICE_ACCEPTANCE_RESULT_<날짜>.md` 사본에, 캡처는 `docs/captures/<날짜>-device/`에.
  - 5 예상 소요 시간(추정): 참가자 1명 약 70분(최대 약 100분), 2명 약 110분(최대 약 165분).
  - 모든 기록 칸은 비워 두었다.
- 근거: `docs/SOLO_RELEASE_JOURNEY_ACCEPTANCE_2026-12-01.md`, `docs/FEEDBACK_FORM_DRAFT_2026-12-04.md`. 화면 문구는 `web/app/*.tsx` 문자열과 대조했다(`이 픽 바꾸기`는 `web/app/draft-result-panel.tsx`).
- 담당 AI: Claude(작성), Codex(교차 검수).
- 교차 검수 1회차 반영:
  - 과제별 중단 시간을 예상 시간의 약 2배로 따로 두었다(이전: 모든 과제 5분 → T4·T5가 예상대로 진행해도 막힘이 되는 충돌).
  - 판정에 '실시 완료' 조건을 추가했다. 빈칸·`미실시`가 있으면 `보류`. 2장 결과 칸은 통과/실패/미실시 중 하나로 반드시 채운다.
  - 초기화 절차를 명시했다. 사이트 데이터 삭제 또는 비공개 탭 모두 닫기(새 탭만 여는 것은 초기화 아님), 이후 `밴픽 시작` 표시·앞 참가자 기록 없음을 확인한다.
  - 진행자 확인에 수정안 채택(2-9)과 원래로 돌아가기(2-10)를 나눠, 참가자 T5 선택과 관계없이 둘 다 하도록 했다. 2-10은 `이 픽 바꾸기`로 수정안을 다시 만드는 절차를 포함한다.
  - `도움 받고 통과` 규칙: 막힘으로 세지 않지만 `보통` 문제로 기록하고 판정 표에 개수를 적는다.
  - `이 픽 바꾸기` 문구를 코드에서 확인해 미확인에서 확인함으로 옮겼다.
- 교차 검수 2회차 반영:
  - 초기화 실패(0-4 `아니오`) 상태로는 과제를 시작하지 않는다. 이미 했으면 그 참가자는 `판정 제외(초기화 불완전)`로 참고만 하고, 초기화 후 다른 참가자로 다시 한다. 통과 조건에 0-4 `예`를 추가했다.
  - T6 결과 칸을 `실시`/`응답 거부`/`미실시`로 바꿨다(이전 `해당 없음`은 생략 여부를 구분할 수 없었다).
  - 참가자 표마다 `판정 포함`(포함/제외/사용 안 함)을 두고, 실시 완료는 `판정 포함` 참가자 전원 기준으로 본다. 쓰지 않은 B 표는 빈칸 검사에서 뺀다.
- 교차 검수 3회차 반영: 초기화 복구 안내의 "브라우저 전체 기록 삭제"를 지웠다. 검사와 무관한 개인 이용 기록까지 지우게 할 수 있어서, 삭제 대상을 검사 대상 사이트 데이터로 한정하고 그래도 안 되면 검사를 보류하도록 바꿨다.
- 검증: 코드 변경이 없어서 테스트는 따로 실행하지 않았다(AIWS 승인 명령으로 실행 예정).
- 미해결(미확인): 실제 휴대폰 화면 동작, 예상 소요 시간의 정확도. LM8에서 확인한다.
- 커밋 SHA: 미생성(AIWS 커밋 시 확정).

## 2026-12-04 · LM12 의견 폼 질문안·연결 준비(문서만)

- 목적: LM7(사용자가 Google Forms 생성·`FEEDBACK_FORM_URL` 등록)을 준비한다. 코드 변경 없음.
- 추가: `docs/FEEDBACK_FORM_DRAFT_2026-12-04.md`
  - 질문 5개(모두 선택 응답): 사용 기기, 좋았던 점, 불편한 점, 오류, 앱에서 복사한 의견 붙여 넣기. 개인정보 문항과 파일 업로드 문항은 없다.
  - Google Forms 설정값: 이메일 주소 수집 안함, 응답 1회 제한 끔(로그인 요구 끔), 응답 사본·수정 허용 끔.
  - 저장소 **Variables**에 `FEEDBACK_FORM_URL` 등록하는 절차. 응답자용 주소만 넣고 편집 주소는 넣지 않는다. 변수는 다음 Pages 빌드부터 반영된다.
  - 등록 후 화면 확인 방법: `의견 양식 열기` 링크, 바뀐 안내 문구, 새 탭 열림, 시크릿 창 시험 응답. 링크가 안 보일 때 점검할 것과 되돌리기 방법도 적었다.
- 근거: `web/app/tester-feedback.ts`의 `feedbackFormUrl`·`feedbackSendHint`, `web/app/tester-feedback-panel.tsx`, `.github/workflows/pages.yml`, `docs/TESTER_FEEDBACK_2026-11-23.md`.
- 담당 AI: Claude(작성), Codex(교차 검수).
- 교차 검수 1회차 반영:
  - 진입 버튼 이름을 실제 화면 문구 `의견 보내기`로 고쳤다(`tester-feedback-panel.tsx:155-156`). 2026-11-23 문서의 `테스트 의견 남기기`는 지금 화면 문구가 아니다.
  - 기기 문항 설명을 고쳤다. 앱 3개 구분(PC·휴대폰·태블릿)에 폼용 `기타`를 더했다고 적었다.
  - 문서에 확인한 범위와 미확인 범위를 나눠 적었다.
- 검증:
  - 문서와 코드·워크플로를 대조했다(링크 판정, 버튼·안내 문구, `vars.FEEDBACK_FORM_URL` 연결).
  - 코드 변경이 없어서 테스트는 따로 실행하지 않았다(AIWS 승인 명령으로 실행 예정).
- 미해결(미확인):
  - 실제 Google Forms 설정 화면과 로그인 없이 응답할 수 있는지.
  - 변수 등록 후 배포 화면 동작. LM7과 LM10에서 확인한다.
- 커밋 SHA: 미생성(AIWS 커밋 시 확정).

## 2026-12-04 · LM11 웹 테스트를 자동 검수 테스트에 포함

- 목적(2026-12-04 사용자 결정): 자동 검수 명령은 셸 연결을 쓸 수 없으므로 pytest 한 번으로 웹 테스트까지 확인한다.
- 추가: `tests/test_web_suite.py`
  - `test_web_suite_passes`: 저장소 루트에서 `npm --prefix web test`를 하위 프로세스로 실행한다(셸 없이 `shutil.which("npm")` 경로 사용, 표준 출력·오류 합침, 제한 900초). 종료 코드가 0이 아니면 출력 끝 80줄을 붙여 실패한다. 시간 초과도 받은 출력 끝부분과 함께 실패한다.
  - 건너뛰기 조건(`web_suite_skip_reason`): 환경 변수 `CI`가 있으면(빈 값 포함) 건너뛴다(CI는 웹 테스트를 따로 실행하므로 중복 방지). `web/node_modules`가 없어도 건너뛴다. 이 두 경우뿐이다.
  - `web/node_modules`가 있는데 `npm`을 찾지 못하면 건너뛰지 않고 실패한다(PATH 문제로 웹 검수가 빠진 채 통과하는 것을 막는다. 교차 검수 지적 반영).
  - 실행·실패 처리는 `run_web_suite`로 분리했고, 하위 프로세스를 가짜로 바꿔 검증한다: 명령 인자·작업 경로·제한 시간·셸 미사용, 종료 코드 비정상 시 출력 끝 80줄 포함, 시간 초과 시 받은 출력 포함, npm 미발견 시 실패.
  - 단위 테스트 9개(건너뛰기 조건 4·실행 처리 4·출력 자르기 1, npm 실제 실행 없음) + 실제 웹 테스트 1개.
- 새 의존성 없음(표준 라이브러리 `subprocess`·`shutil`만 사용).
- 영향: `web/node_modules`가 있는 로컬에서 pytest 전체 시간이 웹 테스트 시간만큼 늘어난다(LM5 기준 웹 약 89초, pytest 약 22초).
- 실제 실행 시간(AIWS 승인 명령 실행 후 채운다):
  - `.venv/Scripts/python.exe -m pytest -q` 전체: 미측정
  - `test_web_suite_passes` 단독: 미측정
- 커밋 SHA: 미생성(AIWS 커밋 시 확정).

## 2026-12-04 · LM5 출시 전 전체 회귀 1회 기록

- 목적: 출시(LM10) 전에 전체 회귀를 한 번 돌려 결과를 실측값으로 남긴다. 실패가 나오면 원인만 분류하고 고치지 않는다.
- 대상 코드: `dev/launch`, LM4 커밋(`7169900`) 위. 앱·테스트 코드 변경 없음. 바뀐 파일은 문서 2개(`docs/DEVELOPMENT_LOG.md` 이 항목, `.handoff/CURRENT.md`)다.
- 실행 명령(AIWS 승인 명령으로 실행한다. 작성자는 테스트를 직접 돌리지 않는다):
  1. `.venv/Scripts/python.exe -m pytest -q`(저장소 루트, 전체)
  2. `npm --prefix web test`(빌드 포함)
- 결과(AIWS 실행 출력에서 옮겨 적었다. 측정하지 않은 값은 '미측정', 기록이 없는 값은 '미확인'):

  | 묶음 | 통과 | 실패 | 건너뜀 | 소요 시간 | 실행 시각 |
  |---|---|---|---|---|---|
  | pytest 전체(1회차) | 941 | 0 | 10 | pytest 보고 21.66초 / AIWS 측정 22.5초 | 2026-12-04(시각 미확인) |
  | pytest 전체(2회차, 교차 검수 재실행) | 941 | 0 | 10 | pytest 보고 21.37초 / AIWS 측정 22.2초 | 2026-12-04(시각 미확인) |
  | `npm --prefix web test`(운영자 실행, 빌드 포함) | 801 | 0 | 0(cancelled 0) | 전체 89초 / node 보고 duration 78.5초 | 2026-12-04 오후 |

- web 실행 조건: 운영자가 직접 실행했다(이번 출시 전 회귀에 한함). 작업 트리는 HEAD `7169900`에 LM5 문서 변경만 더한 상태(코드 변경 없음)이고, tests 801, 종료 코드 0이다.

- pytest 출력의 실패 아닌 안내:
  - `could not import 'zstandard': No module named 'zstandard'`: 선택 의존성이 없어서 건너뛴 것이다(LM1에서 정리한 범위). 건너뜀 10건 각각의 사유는 출력 끝부분만으로는 미확인이다.
  - `PytestDeprecationWarning`: `asyncio_default_fixture_loop_scope` 설정이 비어 있다는 pytest-asyncio 경고다. 실패가 아니고 이번 작업에서는 고치지 않는다.
- 실패 분류 기준(실패가 있을 때만 채운다. 고치지 않는다):
  - 환경: 선택 의존성 없음(예: `zstandard`, LM1에서 건너뜀 처리한 범위 밖), 네트워크·OS 경로 차이.
  - 시간 의존: 고정 시각이 아니라 현재 시각에 기대는 단언(예: LM2의 `POLICY_REVIEW_EXPIRED`는 LM6 전까지 정상 경고).
  - 빌드 설정: 출시 빌드 환경변수(예: `VITE_DRAFT_ROOM_ENDPOINT`를 넣으면 LM4 친구 방 단언 실패는 의도된 동작).
  - 코드 회귀: 위에 해당하지 않는 실제 동작 변화.
- 실패 목록: 없음(pytest 두 번 모두 0건, web 0건). 그래서 분류할 실패가 없다.
- 상태: pytest·web 실측값을 모두 기록했다.
- 커밋 SHA: 미생성(AIWS 커밋 시 확정).

## 2026-12-04 · LM4 출시 점검 항목 자동 확인

- 목적: 출시 페이지(홈 = 모의 밴픽 작업실)에서 다음 네 가지가 실제로 보이는지 `web/tests/rendered-html.test.mjs`로 자동 확인한다. ① 친구 방 진입은 '준비 중'으로 숨겨져 있다. ② Riot 고지문과 출처 안내가 있다. ③ 의견 양식 링크가 없으면 대신 보낼 방법을 안내한다. ④ 오래된 자료는 '갱신 지연'으로 표시된다.
- 새 테스트 `launch checklist: ...` 1건:
  - Worker로 렌더한 홈 `/`: `draft-room` 패널은 닫혀 있다. '실시간 대전 준비 중 · 지금은 아래 링크 보내기 이용'만 보이고, 방 만들기·참가·관전·재참여 버튼은 없다(빌드에 방 서버 주소가 없을 때).
  - 홈 하단 `studio-preview-footer`: Data Dragon 출처 문장과 Riot 비제휴 고지 전문이 한 문단에 글자 그대로 있는지 비교한다(중간 문구가 빠지면 실패). '의견 보내기' 버튼도 확인한다.
  - 의견 안내: `feedbackSendHint(feedbackFormUrl(""))`와 `feedbackSendHint(null)`이 '이 서비스를 알려준 사람에게 카카오톡·메신저로' 안내를 낸다. 입력을 명시값으로 정해서 테스트 환경에 `VITE_FEEDBACK_FORM_URL`이 있어도 결과가 바뀌지 않는다. 링크가 있으면 양식 안내가 나온다.
    - 표시 검사: 열린 양식이 쓰는 표시 부품 `TesterFeedbackFormLink`·`TesterFeedbackSendHint`를 SSR로 그린다. 링크가 없으면 결과 HTML이 메신저 안내 문단 하나뿐이고 양식 링크가 없다. 링크가 있으면 새 창 링크와 양식 안내가 나온다.
    - 연결 검사(보조): 양식 본체는 대화상자를 연 뒤에만 그려져 SSR되지 않는다. 그래서 `{open && <form ...>}` 안에서 두 부품이 빌드 링크(`FEEDBACK_FORM_URL = feedbackFormUrl()`)로 쓰이는지 소스로 확인한다. 열린 화면 전체의 표시는 이 테스트 범위 밖이다. e2e `tester-feedback.spec.mjs`에도 이 안내 단언은 없다(미측정).
  - SSR `DraftLab`: 피드가 `STALE · REVIEW ONLY`이면 머리말에 '공개 경기 기준 M/D · 갱신 지연'이 나오고, `LIVE PUBLISHED FEED`이면 나오지 않는다.
- 이미 있는 단언은 다시 만들지 않았다: `DataTrustBar` 신선도 경계(이 파일), 라벨 문구(`feed-display-label.test.mjs`), 양식 링크 검증(`tester-feedback.test.mjs`), 방 서버 주소 검증(`draft-room-launch-prep.test.mjs`), `/team`의 Riot 고지(이 파일).
- 앱 변경(최소):
  - `web/app/draft-lab.tsx`: 작업실 하단 Riot 고지 앞에 '챔피언 이름·이미지는 Riot Games Data Dragon을 통해 제공됩니다.'를 붙였다. 다른 화면(`product-home`·`radar-dashboard`)에는 이미 있었고 출시 첫 화면에만 빠져 있었다.
  - `web/app/tester-feedback.ts`: 문구 선택을 `feedbackSendHint(formUrl)` 함수로 뺐다. 문구는 그대로다.
  - `web/app/tester-feedback-panel.tsx`: 양식 링크와 전송 안내를 `TesterFeedbackFormLink`·`TesterFeedbackSendHint` 부품으로 분리해 양식에서 그대로 쓴다. 표시 결과는 이전과 같다.
- 교차 검수 반영 1: Riot 고지 검사를 `[^<]*` 부분 일치에서 전문 비교로 바꿨다. 미설정 입력을 `undefined`(환경변수 기본값을 읽음)에서 `""`·`null`로 고정했다. 패널 연결 단언을 추가했다.
- 교차 검수 반영 2: 소스 정규식만으로 하던 안내 표시 검사를 표시 부품의 SSR 검사로 바꿨다. 소스 검사는 보조로만 남겼다. 로그 위치는 이 파일의 기존 최신순(맨 위)을 따른다. 운영자가 ROADMAP 운영 규칙의 뜻이 '덮어쓰기 금지'라고 확인했고 문구도 고쳤다.
- 검증:
  - pytest 941 통과·10 건너뜀(AIWS, 웹과 무관).
  - `npm --prefix web test`(운영자 실행, 2026-12-04 오후, 빌드 포함): tests 801, pass 801, fail 0, skipped 0. 전체 소요 약 83초(node 보고 duration 74.1초).
- 커밋 SHA: 미생성(AIWS 커밋 시 확정).

## 2026-12-04 · LM3 예약 실행 누락 구분 표시

- 문제: 예약(OE 3시간·일정 8시간·감시 6시간)보다 실제 실행이 훨씬 적었다(12-02~12-04 OE 2회, 감시 하루 1회). 그런데 감시 보고서에는 이것을 원천 장애·정책 차단과 구분해서 보여 주는 항목이 없었다.
- 변경:
  - `publishing/health.py`: `assess_scheduled_run(collection_status, now, expected_interval_hours=3, grace_intervals=2, publication_heartbeat_hours=12)`를 추가했다. `collection-status.json`의 `last_attempt.started_at`(없으면 `finished_at`)부터 지금까지 걸린 시간으로 세 구간을 나눈다.
    - 6시간 이하: `ON_SCHEDULE`.
    - 6시간 초과~18시간 이하: `UNCONFIRMED`/`RUN_NOT_VISIBLE_IN_PUBLIC_STATUS`(`action=KEEP_MONITORING`). `ops/oe_publication_change.py`는 시각만 바뀐 실행을 12시간 heartbeat 전까지 공개하지 않기 때문에, 이 구간에서는 정상 실행과 누락을 구분할 수 없다.
    - 18시간(heartbeat 12시간 + 주기 2회분) 초과: `SCHEDULE_GAP_SUSPECTED`/`SCHEDULED_RUN_OR_PUBLICATION_MISSING`(`action=INSPECT_SCHEDULER_AND_PUBLICATION_RUNS`). heartbeat가 도래한 뒤 실행이 있었다면 공개가 갱신됐어야 한다. 그래도 예약 실행이 아예 없었던 경우와 수집은 했지만 빌드·커밋·배포가 실패한 경우는 공개 상태만으로 구분할 수 없어서, 누락으로 확정하지 않고 '의심'으로 표시한다. `unpublished_scheduled_slots`는 heartbeat 이후 공개 상태를 남기지 못한 예약 칸 수(`(경과-12)//3`)이며, 실제 누락 횟수가 아니다.
    - 시각이 없거나 미래면 `UNKNOWN`/`LAST_ATTEMPT_UNKNOWN`이다.
    - 원천 장애·정책 간격 사유는 `collection_reason_code`에 따로 실어서 두 사유가 섞이지 않게 했다. `assess_publication_watchdog` 보고서에는 `scheduled_run` 항목이 생긴다.
  - 교차 검수 반영 1: 처음 구현은 6시간을 넘으면 바로 누락으로 판정했다. 그래서 공개 생략 구간의 정상 실행도 누락으로 오판할 수 있었고, 위 3구간 판정으로 고쳤다.
  - 교차 검수 반영 2: 18시간 초과를 '누락 확정'(`SCHEDULED_RUN_MISSED`·`minimum_missed_runs`)으로 보던 것을 '예약 실행 또는 공개 경로 확인 필요'로 낮췄다. 공개 결정 이후 빌드·배포가 실패하면 수집은 계속돼도 공개 상태가 오래된 채로 남기 때문이다. heartbeat 값(12시간)은 `OE_PUBLICATION_HEARTBEAT_HOURS`로 두고, 테스트로 `ops/oe_publication_change.HEARTBEAT_INTERVAL`과 같은지 고정했다.
  - `.github/workflows/production-watchdog.yml`: 실행 요약에 `OE scheduled run` 한 줄(상태·사유 코드·마지막 시도 경과 시간·수집 사유 코드)을 추가했다.
- 그대로 둔 것: 예약 누락은 `checks`·`failed_checks`·`status`·`next_action`·종료 코드·알림 정책에 영향을 주지 않는다. 수집을 일으키지 않고, 원천 요청 제한·PolicyGate도 바꾸지 않았다. 일정(8시간)·감시(6시간)의 누락은 이번 범위에 넣지 않았다. 공개 산출물에 그 둘의 '마지막 시도 시각'이 없어서다.
- 테스트: `tests/test_scheduled_run_gap.py` 12개 함수, 매개변수화 포함 17건. 다음을 확인한다.
  - heartbeat 상수 동기화, cron 지연 허용
  - 실제 `should_publish`로 3시간 실행·공개 생략을 90시간 재현했을 때 간격 의심이 나오지 않는지(정상·원천 오류 반복·정책 간격 반복)
  - 수집은 계속되고 공개 결정도 났지만 배포가 실패하는 경우를 누락 확정이 아닌 `SCHEDULE_GAP_SUSPECTED`(공개 경로 확인 포함)로 표시하는지
  - 공개 생략 구간은 `UNCONFIRMED`, 18시간 경계, 24시간 간격 의심과 미공개 예약 칸 수
  - 원천 장애·정책 차단과의 구분, 시각 없음·미래 시각, `finished_at` 대체, 입력 검증, health·next_action 불변
- 검증(AIWS): 최초 구현 pytest 934 통과·10 건너뜀, 1차 수정 후 940 통과·10 건너뜀. 2차 수정 후 테스트·ruff는 미실행(AIWS 실행 예정).
- 한계: 공개 상태만으로는 예약 누락을 확정할 수 없다. 6~18시간 구간은 공개 생략과 구분되지 않고, 18시간 이후는 배포 실패와 구분되지 않는다. 누락을 확정하려면 공개 경로와 별개인 실행 증거(예: 워크플로 실행 기록)가 필요하다.
- 커밋 SHA: 미생성(AIWS 커밋 시 확정).

## 2026-12-04 · LM2 원천 정책 재검토 만료 사전 경고

- 문제: 원천 정책 재검토(`policy_reviewed_at + review_interval_days`)가 2026-12-03T14:05Z에 만료됐는데 미리 알 길이 없어서, 일정 갱신이 exit 5(POLICY_BLOCKED)로 끝나고 OE 수집은 네트워크 요청도 없이 실패했다.
- 변경:
  - `sources/registry.py`: `SourceRegistration.policy_review_expires_at` 속성 추가. `is_review_current`가 이 속성을 쓰게 바꿨고 판정 경계(`at <= 만료 시각`)는 그대로다.
  - `publishing/health.py`: `policy_review_warnings(registry, now, warning_days=7)` 추가. ENABLED 원천만 대상으로, 만료가 7일 안이면 `POLICY_REVIEW_EXPIRING`, 이미 지났으면 `POLICY_REVIEW_EXPIRED`(`collection_blocked=true`)를 남긴다. 항목마다 `expires_at`·`days_remaining`·`action=HUMAN_POLICY_REVIEW_REQUIRED`가 들어간다. `assess_oe_feed_health`·`assess_publication_watchdog`에 선택 인수 `source_registry`를 추가했고, 보고서에 `policy_review_warnings` 목록이 생긴다(레지스트리를 주지 않으면 빈 목록).
  - `cli.py`: `check-oe-feed-health`·`check-publication-watchdog`에 `--registry` 옵션을 추가했다. 옵션을 주지 않으면 기본 레지스트리를 읽는다.
- 그대로 둔 것: 경고는 `checks`·`failed_checks`·`status`·`next_action`·종료 코드에 영향을 주지 않는다. `PolicyGate`의 만료 차단(POLICY_REVIEW_EXPIRED → POLICY_BLOCKED)도 바꾸지 않았다.
- 테스트: `tests/test_policy_review_warnings.py` 6건(7일 경계, 만료 경계가 PolicyGate와 일치하는지, 만료 후에도 차단이 유지되는지, 입력 검증, health 상태 불변, CLI 출력).
- 검증: 테스트·ruff 미실행(AIWS 실행 예정).
- 커밋 SHA: 미생성(AIWS 커밋 시 확정).

## 2026-12-04 · LM1 선택 의존성 없는 로컬 환경 테스트 건너뛰기

- 문제: 선택 묶음 `hosted-ops`(`zstandard`·`cryptography`) 미설치 로컬에서 실제 암호화 보관 pack/restore를 부르는 10건이 실패(918 통과·10 실패).
- 변경(테스트만, 제품 코드 무변경): `tests/test_private_archive.py`에 `requires_hosted_ops` skipif 표식을 모듈 `pytestmark`로 적용(8건). `test_hosted_history_review`·`test_private_snapshot_manifest`의 실제 pack/restore 테스트 각 1건은 본문 첫 줄 `pytest.importorskip`.
- 모듈 단위 `importorskip`을 쓰지 않은 이유: 다른 두 테스트 모듈이 `test_private_archive`의 도우미(`_archive`·`_key` 등)를 import하므로 모듈 skip이 그 모듈 전체를 함께 건너뛰게 함.
- CI: `.github/workflows/ci.yml`은 무변경으로 `pip install -e ".[dev,hosted-ops]"` 후 `pytest`를 실행하므로 설정상 10건이 건너뛰지 않고 실행되어야 함. 변경 후 실제 CI 실행 결과는 미확인.
- 검증(AIWS 실측, 선택 의존성 미설치 로컬): `.venv/Scripts/python.exe -m pytest -q` → 918 통과·10 건너뜀(32.81초). 출력에 `pytest_asyncio`의 설정 미지정 경고(`asyncio_default_fixture_loop_scope`)가 함께 나옴. 이번 변경과의 인과관계는 미확인.
- 버전 0.10.0(무변경) · 담당 AI: Claude(구현), Codex(교차 검수) · 커밋 SHA: 미생성(AIWS 커밋 시 확정).
- 미해결: `ruff check`·`ruff format --check` 결과 미확인, 변경 후 CI 실행 결과 미확인.

## 2026-12-01 · 한국어 개인 연습 출시 통합 수용검사

- 기준: main `a854ede`(#177). 브랜치 `claude/solo-release-journey`. 로컬 격리 컨텍스트 자동 조작(PC·모바일 폭), 공개·실기기·사람 검사 아님.
- 하나의 연결 여정(팀 선택→CURRENT 로스터 확인·한 슬롯 가상 이동→밴픽 복귀→관측 후보 대기·명시 확정→혼자 한 세트→양 팀 명시 포지션→결과→픽 바꾸기→후속 완주→원안 비교→채택/복귀) PC·모바일 폭 통과. 블루 픽 5개 모두 역할별 관측 목록에서 선택.
- 발견·수정 1건: 관측 목록 후보를 올린 직후 확정 버튼이 전체 그리드 아래 화면 밖(모바일 폭 3/8, PC 1/8, 픽 바꾸기 후). 관측 목록 스테이징 뒤에만 확정 영역을 부드럽게 화면에 들임(포커스·자동 확정 없음). 회귀: 수정 전 2/2 실패 → 후 2/2 통과.
- 결과·관찰·초보자 과제: [수용검사 기록](SOLO_RELEASE_JOURNEY_ACCEPTANCE_2026-12-01.md). U1~U4·실기기·사람 평가는 미충족.

## 2026-11-30 · 밴픽 화면 ‘내 배정 선수의 관측 목록’ 후보 탐색

- 기준: main `26d7969`(#176 병합). 새 브랜치 `claude/pool-candidate-search`. (선정 문서 `NEXT_RELEASE_SLICE_AFTER_PR176_2026-11-30.md`는 로컬 전용, 요구는 요청 본문 기준.)
- 구현: 챔피언 검색 아래 선택 체크 `내 배정 선수의 관측 목록 보기`. 현재 차례 팀 + 고른 슬롯(역할)의 로스터 작업대 CURRENT 배정(원팀 ID·선수 ID)으로 기존 `slotEvidence`를 그대로 사용(`draft-pool-candidates.ts`). 대상 선수(이름+ID)·관측 원팀(가상 이동이면 "이 팀 실적 아님")·관측 역할(불일치 미검증)·표본/팀 관측 기간·자료 기준·목록 제한/미확인 표시, 후보마다 관측 횟수·근거 수·AVAILABLE/FEARLESS_LOCKED/BANNED_NOW/PICKED_NOW 이유. 요약 순서 그대로(새 순위 없음).
- 후보 클릭은 기존 `chooseChampion`으로 대기 카드만 올림, 확정은 기존 확정 버튼만. 게이트(내 차례·권한·잠금)는 그리드와 같은 조건. 슬롯 전환·닫기는 보드·series·원안 비교·run/A·자동 저장 불변. 전체 검색 그리드는 그대로.
- 범위 밖·대체: 친구 방(체크 비활성), 시즌 선수 자리(안내 + 전체 검색), 로스터 없음/자료·팀 조합 다름/빈 슬롯/기록 확인 불가/목록 없음 → 실패 대신 안내와 `전체 챔피언 검색으로`. 혼자 연습에는 "자동 상대는 이 편집 로스터를 쓰지 않아요" 명시. 승률·숙련도·효과·랭킹 없음.
- 검사: 단위 5건, 새 e2e 3건 PC·모바일 6/6(키보드 열기·슬롯 전환 불변·Enter로 대기·명시 확정 / 가상 이동 원팀·빈 슬롯 복귀 / 혼자 연습 차례 게이트·취소).

## 2026-11-30 · ‘이 픽 바꾸기’ 후 원안↔수정안 바로 비교

- 기준: main `2e45334`(#175 병합). 새 브랜치 `claude/change-pick-compare`. (참고 문서 `NEXT_AFTER_SERIES_POSITIONS_2026-11-30.md`는 클라우드에 없어 요청 본문 기준.)
- 흐름: 결과 → 이 픽 바꾸기 → 후속 차례 완주(자동 상대 포함) → `원안과 수정안 비교` → `수정안 채택(이대로 두기)` 또는 `원래 밴픽으로 돌아가기`. 일반 A/B 기준 A를 고정하지 않아도 되고, 이미 고정한 일반 A는 그대로.
- 원안(`pick-change-comparison.ts`): 바꾸기 시작 때 20개 밴픽(기존 비교 스냅샷·결과 리포트로 재검증), 명시 역할(검증된 포지션 기록, 부분 가능/없음), 20슬롯 관측을 분리·deep-freeze. 로스터는 캡처하지 않아 비교 범위 밖으로 표시. 이후 자료·로스터·역할 변경으로 소급 변형 없음.
- 비교: 수정안 20개 완료 + 같은 분석 자료일 때만. 기존 `compareDraftSnapshots`로 양 팀 픽·밴의 바뀐 모든 슬롯, 슬롯별 기존 관측 횟수/분모·관측 역할·근거 수(결과 리포트 픽 행과 같은 규칙, `observeDraftChampion`)를 원안·수정안 나란히. 요약에 없으면 0이 아니라 미확인. 사용자 배정 역할은 별도 줄, 수정안은 지금 직접 배정한 것만(추론·원안 복사 없음). 팀이 다르면·자료가 다르면 거절. 우열·승률·점수 변화·단일 픽 효과 없음.
- 수명: 기존 pickChange와 같음 — 채택·복귀·세트 변경·초기화·복원·방에서 종료, 이전 세트로 돌아가도 부활 없음. 복귀는 기존대로 보드·포지션·자동 상대 복기 기록 복원. 비교를 펼쳐도 보드·자동 저장·일반 A·실행 기록 불변.
- 검사: 단위 6건, 새 e2e 2건 PC·모바일 4/4, 관련 e2e 7개 파일(픽 바꾸기·A/B·실근거 A/B·연습 재개·세트 역할·시리즈 복기) 52/52, `npm test` 793/793, 타입·lint 0.

## 2026-11-30 · 피어리스 세트별 명시 포지션 보관·복기

- 기준: main `60883a3`(#174 병합). 새 브랜치 `claude/series-position-history`. (참고 문서 `NEXT_AFTER_SOLO_RESUME_2026-11-30.md`는 클라우드 작업 사본에 없어 요청 본문 기준으로 구현.)
- 구현: 세트를 마치고 다음 세트로 넘어갈 때 그 세트에서 사용자가 직접 배정한 역할(기존 포지션 기록·검증기 재사용)을 세트별로 보관. 복기 패널에 읽기 전용으로 "직접 배정한 역할 10/10"(완전) / "n/10 · 부분 배정"(부분) / "당시 역할 기록 없음 · 픽에서 역할을 추정하지 않아요"(옛 자료) 표시. 다음 세트 편집과 분리.
- 형식: 시나리오 schema v5 = v3 + 선택 `current_game_positions` + 필수 `previous_game_positions`(이전 세트와 같은 길이, 각 항목 null 또는 그 세트 픽으로 검증된 기록, 최소 1개 기록). 이력이 없거나 전부 null이면 기존 v3/v4 바이트 그대로. v2~v4에 이력 키가 있으면 거절. 자동 저장·연습 보관함·파일 저장/복원에 보관.
- 이전 세트 수정: 기록이 있을 때만 그 세트의 역할을 편집 판에 복원, 다시 마치면 갱신. 기록 없으면 추정하지 않음.
- 유출 없음: 공유 링크·방 payload는 기존 명시 필드만 쓰므로 역할 이력이 들어가지 않음(단위·e2e로 확인). 기존 공유 링크는 그대로 열림(복기에 "당시 역할 기록 없음").
- 검사: 단위 5건(v3 바이트 불변, v5 왕복, 옛 버전 키 거절, 잘못된 v5 10가지 거절, 공유 링크 무역할, 보관함 보존), 새 e2e 2건 PC·모바일 4/4, 관련 e2e 6개 파일 52/52, `npm test` 787/787, 타입·lint 0.

## 2026-11-30 · 로컬 복원 후 자동 상대 연습 이어가기

- 기준: main `fc4b528`(#172 병합). 새 브랜치 `claude/solo-resume-after-restore`. (요청에 언급된 `docs/NEXT_LAUNCH_FLOW_2026-11-30.md`는 main·이 작업 사본에 없어 요청 본문 기준으로 구현.)
- 문제: 새로고침 뒤 보드·내 진영·복기 기록은 복원되지만 자동 상대는 꺼져 있고, 일반 체크박스로 켜면 기존 정책대로 복기 기록이 지워져 이어서 연습할 방법이 없었다.
- 구현: 초기 로컬 복원 + 유효 sidecar(복기 기록 1개 이상) + 미완료 세트일 때만 `내 진영으로 자동 상대 연습 이어가기` 명시 버튼. 누를 때만 자동 상대를 켜고 보드·진영·포지션·피어리스·복기 기록을 그대로 두며, 기존 자동 상대 경로가 상대 차례를 진행한다. 새로고침만으로는 실행하지 않음.
- 무효화(`solo-resume.ts` 순수 규칙): 복원된 보드·진영·문맥 키를 첫 렌더에 한 번 고정, 이후 하나라도 달라지면 영구 소멸(A→B→A로 부활 없음). 다른 모든 복원 경로(링크·파일·보관함·방)·방 진입·일반 토글 켜기에서도 소멸. 손상 sidecar·완료 세트·기록 없음에는 표시 안 함. 일반 모드 전환·초기화의 기록 삭제 정책은 그대로.
- 후속(Codex #174 UI 리뷰, 수정 전 재현): 이어가기가 무조건 선택 대기 카드를 비워, 내 차례에 골라 두고 확정하지 않은 카드(복원된 것 포함)가 사라지고 자동 저장에서도 빠졌다 → 내 차례면 유지하고 상대 차례일 때만 비운다. 회귀 e2e(내 차례 카드 선택 → 자동 저장·새로고침 → 이어가기 → 카드 유지·확정 → 상대 자동 진행·기록 +1)는 수정 전 PC·모바일 실패 → 통과.
- 검사: 단위 3건, 새 e2e 8건 PC·모바일 16/16(블루·레드 각각 재개: 새로고침 뒤 대기해도 진행 없음 → 키보드로 이어가기 → 진영·보드·기록 유지 → 내 선택 후 상대 자동 진행·기록 +1 저장 / 진영 A→B→A / 보드 A→B→A / 손상 sidecar / 일반 토글은 기록·제안 제거 / 완료 세트 / 외부 공유 링크 불러오기), 관련 e2e 5개 파일 50/50, `npm test` 782/782. 기존 소스 가드 `team-selection-flow`는 자동 상대를 켜는 경로가 하나 늘어난 계약에 맞춰 "정확히 1곳, 게이트·기록 유지" 검사로 갱신.

## 2026-11-30 · 혼합 명단 단일 실험 결과를 쉬운 글로 복사

- 기준: main `0767a96`(#171 병합). 새 브랜치 `claude/mixed-result-text`(기존 브랜치 무변경).
- 차단만 걷어내지 않았다: 기존 결과 글(`experiment-result-text.ts`)은 혼합 문맥이 없어 막혀 있었다. 혼합 실행(`MIXED_SEASON_V1`)이면 동결 스냅샷에서만 `[혼합 명단 · 고정 참고 문맥]` 절을 붙인다: 안내(선수·챔피언·시즌 효과·실제 승률 미계산, 팀 가정·시드·추상 규칙만, 실행 복원 링크 아님), 분석·시즌 자료 기준 시각·준비 시각, 분석 자료 digest·시즌 자료 ID·provenance·관측 문맥 키(64자 전체), 팀별 5역할(현재 선수: 이름·선수 ID·관측 팀 ID / 시즌 선수: 이름·시즌·카드 ID·선수 ID)과 고정 챔피언(이름+ID). ID·digest·시각은 자르지 않고 표시명만 안전 정리. 모델 ID도 표시.
- 거절(전체 거절, 부분 복사 없음): 결과 전, unknown/모순 scope, 문맥 누락, 카드 불일치·추가·누락, 현재 선수 불일치, 시즌 자리 채워짐, 스냅샷 cutoff와 문맥 불일치, digest 형식 오류, 역할 누락. 혼합 글 길이 상한은 별도(6000자), 초과 시 거절.
- current-only 글은 그대로(기존 검사 7/7 그대로 통과, `nameOf`를 줘도 동일). 가정값 링크·A/B 문구·batch 요약의 혼합 차단은 유지.
- 후속(Codex #172 리뷰 2건, 수정 전 재현): ① 혼합 글이 신뢰된(이 화면에서 실행해 동결된) run인지 확인하지 않아, JSON 복사본의 시즌·provenance를 바꿔도 '실행 당시 고정 기록'으로 출력됐다 → 혼합 범위에서만 `isTrustedRun` 필수(새 등록·복원 없음, current-only 수용 범위는 그대로). ② 사람이 읽는 출처가 빠졌다 → 동결 스냅샷의 분석 자료 출처 버전 전체와 시즌 카드의 고정 관측 팀을 추가(비거나 형식 오류면 전체 거절). 표시명 정리 검사는 실제 builder로 만든 신뢰 run으로 다시 확인.
- 검사: 단위 3건(수정 전 2건 실패), 새 e2e 2건 PC·모바일(완료 후 복사 내용 10명·카드·digest 전체·시드·안내, 처음으로 되돌리면 버튼 비활성·상태 비움, 실행 뒤 로스터 편집해도 옛 실행 글 동일 / 클립보드 거부 시 같은 전체 글 수동 복사), 영향 e2e 24/24, `npm test` 777/777. 캡처 `docs/captures/2026-11-30-mixed-result-copy/`.

## 2026-11-30 · 역대 선수 관측 준비 완료 → 혼합 실험 준비로 이어가기

- 기준: main `371fa5f`(#170 병합, Pages 배포 성공). 작업 브랜치를 main 기준으로 이어감(미병합 커밋 없음 확인).
- 모순 정리: 시즌 선수 패널 "시뮬레이션에는 연결하지 않습니다", 관측 문맥 준비의 "실험·시뮬레이션 입력으로 쓰지 않습니다"·READY 카드 "실험 입력이 아닙니다", 시뮬레이션 탭 요약 "실행 차단은 그대로", 준비 요약 "실험 입력 미연결"이 실제 혼합 실행과 모순됐다. "선수·시즌 효과는 계산하지 않음"과 "시뮬레이션 탭에서 확인하면 고정 참고 문맥으로 실행 가능"을 구분해 고쳤다. 준비 요약은 상태별(관측 문맥 준비 필요 / 사용 확인 필요 / 혼합 명단 준비 가능).
- 사용자 행동: 관측 문맥 READY 자리에 `혼합 실험 준비로 이어가기`. 기존 탭 전환(`showStudioTab`)으로 시뮬레이션 탭을 열고, 역할이 비어 있으면 첫 빈 역할 칸, 다 채워졌으면 기존 혼합 확인란에 focus하고 화면 가운데로 가져온다. 이동만 한다(확인란 체크·실행·밴픽·로스터·역할·실행 기록·기준 A·재생 무변경). 밴픽 미완료·친구 방·다른 작업 중이면 버튼 대신 이유 표시.
- 후속(Codex #171 finding 1, 실브라우저 재현): 시뮬레이션 입력 준비를 접어 둔 채 이어가기를 누르면 details가 닫힌 채라 역할 칸·확인란이 보이지 않았다. 이동 전에 목적지 details를 열고(패널의 toggle 상태와 함께 갱신) 보이는 칸에 focus. 접힌 상태 두 경우(역할 대기/확인 대기) e2e가 수정 전 PC·모바일 실패 → 수정 후 통과. finding 2(현재 선수만 READY)는 관측 준비가 시즌 슬롯 없으면 거절(NO_SEASON_SLOT)해 도달 불가로 Codex가 철회.
- 검사: 새 e2e 2건 PC·모바일(미완료 시 이유만 / 키보드로 READY → 빈 역할 칸 focus·시야 → 역할 배정 → 다시 이동 → 확인란 focus(미체크) → Space 확인 → Enter 실행, 이동 전후 로스터·역할·확인·실행 불변), 영향 e2e 10개 파일 38/38, `npm test` 774/774. 기존 `roster-season-slots`는 바뀐 안내 문구만 갱신. 캡처 `docs/captures/2026-11-30-observation-continue/`.

## 2026-11-29 · 현재·시즌 혼합 10명 → 명시 가정 실행 → 같은 스냅샷 A/B → 고정 재생

- 계약 먼저: `docs/MIXED_SEASON_SIMULATION_CONTRACT_2026-11-29.md`(scope·검증·비동기·부가 기능·표시·파일 경계).
- scope: current-only 입력은 `scope` 필드가 없고 입력 키 바이트가 그대로다. 혼합 입력은 `scope: "MIXED_SEASON_V1"` + 검증된 관측 문맥 전문을 키에 넣는 별도 도메인. 알 수 없는 scope는 키 계산에서 거절(신뢰 실행 검사가 함께 거절).
- 캡처(`mixed-simulation-input.ts`): 명시 확인 필수(관측 사용 켜기는 실행 허가 아님). 기존 밴픽 재검증 + 관측 문맥을 현재 보고서·준비 때 카탈로그로 다시 계산(digest·provenance·두 cutoff·as-of는 준비 값 유지) + 소유자의 실제 10슬롯(CURRENT는 같은 선수, SEASON은 현재 자리 비고 같은 카드) + 역할 검증 → deep-freeze.
- 패널: 시즌 선수가 있으면 확인란 → 비동기 캡처(요청 세대, 편집·해제·opt-out·방·unmount 뒤 늦은 결과 미공개). 실행 전·동결 결과에 10명(시즌 카드는 이름·시즌·카드 ID), 보고서·시즌 자료 기준 시각, as-of, 안내 표시. 입력 JSON 저장·가정값 링크·결과/비교 문구 복사는 혼합 실행에서 이유와 함께 비활성. 모델·실행·재생 엔진 무변경.
- A/B: `SCOPE`(현재 vs 혼합), `CONTEXT`(as-of·자료 버전 차이) 거절 추가, 시즌 카드 차이는 `ROSTER`. 모두 delta 계산 전.
- 후속(Codex 79a0963 독립 리뷰 3건, 모두 수정 전 재현 → 수정): ① 비동기 캡처가 첫 await 뒤 호출자 원본(report·카탈로그 카드·역할)을 다시 읽어, 호출 뒤 변경이 스냅샷에 섞였다 → 첫 await 전에 요청 전체를 복사하고 검증·메타데이터·카드·역할이 같은 복사본만 읽는다. ② 실행 어댑터가 알 수 없는/모순된 scope를 거절하지 않아 실행·신뢰 등록됐다 → 모델 실행 전 같은 키 검사로 거절. ③ 혼합 A/B의 여러 재현 번호 결과 '쉬운 글 복사'가 문맥 없는 요약을 복사했다 → 혼합에서는 이유와 함께 비활성(batch 계산은 유지). Codex 결함 탐침은 수정 후 2건이 기대대로 실패(결함 사라짐)하고 대조 1건 통과.
- 검사: 단위 5건(캡처·확인 없음/준비 없음 거절, retrieved_at만 변경·digest 변조·as-of 1ns·중복·교환·누락·한 자리 이중·팀 불일치·역할 중복 거절, current 키 바이트·unknown scope·혼합 도메인·시즌 카드만 다른 정체성, 문맥만 달라도 모델 입력·결과 동일, 같은 스냅샷 A/B 성공·SCOPE·CONTEXT·ROSTER·SEED 거절), 새 e2e 2건(확인 → A → 같은 스냅샷 B → 비교 → 편집 뒤 옛 실행·A 보존 / 해제·opt-out 철회·자동 실행 없음) PC·모바일, 관련 e2e 14개 파일 46/46, `npm test` 772/772. 기존 `historical-readiness-core`는 안내 문구만 새 문구로(실행·고정 비활성 단언 유지).

## 2026-11-29 · 실행에 고정한 입력 보기: 선수 10명·자료 기준

- 확인: 최소 실행 경로(준비 → 가정·규칙·시드 → 고정 실행 → 같은 조건 A/B → 재생)는 이미 연결돼 재구현하지 않았다. `실행에 고정한 입력 보기`는 팀·세트·패치·시드·가정값·역할 챔피언만 보여, 실행 뒤 로스터를 바꾸면 그 실행에 어떤 선수가 고정됐는지 화면에서 알 수 없었다. 실행 스냅샷에는 이미 고정 로스터·cutoff·출처 버전이 있었다.
- 구현: 새 읽기 전용 컴포넌트 `experiment-fixed-input.tsx`(실행 스냅샷만 읽음)를 기존 상세에 연결. 양 팀 5역할마다 챔피언·선수 표시명·선수 ID·관측 출처 팀(같은 팀/가상 변경), 패치·자료 기준 시각·모델·출처 버전. 없는 값은 "미기록", 현재 자료로 채우지 않음. 표시명이 같아도 ID로 구분. 내용은 스냅샷에만 의존해 현재 입력이 바뀌어도 그대로이며(기존 회귀 검사 유지), "현재 입력과 다름"은 기존 실행 상태 줄이 알린다. 엔진·codec·저장·가정값·시드·실행·A/B 무변경.
- 검사: 단위 2건(10명 ID·이름·챔피언·자료 기준, 중복 표시명 ID 구분·미기록·스냅샷 불변), 새 e2e(실행 → 상세 10명 = 실행 당시 로스터, 열고 닫아도 실행 번호·재생 분·시드 불변, 로스터 변경 후에도 옛 선수 유지) PC·모바일, 실험 e2e 5개 파일 22/22, `npm test` 767/767. 캡처 `docs/captures/2026-11-29-run-fixed-input/`.

## 2026-11-29 · 드래프트 A/B 비교를 이 기기에 이름 붙여 보관 → 새로고침 → 읽기 전용 다시 열기

- 기존 확인: A/B 비교는 JSON 내려받기(`serializeDraftComparison`, 스키마 3, 16MB)와 파일 재현(`replayDraftComparison`, 다시 계산해 기록과 대조, 읽기 전용)이 이미 있었고, 기준 A는 메모리에만 있어 새로고침하면 사라졌다. 기기 안에 이름 붙여 두고 다시 여는 기능만 없었다. 연습 보관함은 밴픽만 다룬다.
- 구현: `draft-comparison-library.ts`(별도 IndexedDB `pro-meta-draft-comparison-library`, 연습 보관함 DB·버전 무변경) + `draft-comparison-library-panel.tsx`. 저장 본문은 JSON 저장과 **같은 텍스트**이며 저장 전에 재현이 통과해야 한다. 열기는 같은 재현 함수를 거쳐 기존 "저장한 비교 파일 재현" 읽기 전용 화면에 표시하고, 현재 밴픽·로스터·역할·기준 A·가정값·방은 바꾸지 않는다. 이름 규칙은 연습 보관함과 같음(1~50자, 제어·방향 문자 금지, NFC·대소문자 중복 금지), 최대 5개, 손상 항목은 목록에 남아 삭제 가능, 삭제는 두 번 확인. 거절·저장 실패(용량 부족 포함) 시 기존 항목 유지.
- 범위 밖: 가정 실험 결과·시즌 효과·승률 저장, 계정·서버 동기화.
- 후속(Codex c58e278 독립 리뷰 4건, 모두 수정 전 실패 재현 → 수정): ① 보관본 열기·파일 읽기·`재현 결과 닫기`가 공통 세대 없이 움직여, 닫은 뒤 늦게 끝난 열기가 결과를 다시 띄웠다 → 부모가 재현 화면 세대를 하나로 관리하고 최신 요청만 화면을 채운다(밀린 열기는 "표시하지 않았습니다"). ② 목록 읽기 실패를 빈 보관함("없습니다")으로 보였다 → 실패는 "읽지 못함"+`보관함 다시 불러오기`, 마지막 목록 유지, 실패 중 저장 비활성. ③ 실제 IndexedDB처럼 요청 오류가 tx.onerror로 먼저 오면(tx.error 비어 있음) 용량 부족을 일반 실패로 알렸다 → 요청 오류를 보관하고 abort에서 정산(QUOTA). ④ 재현은 허용하는 201자 팀 이름이 저장은 되고 목록·열기에서 손상으로 거절됐다 → 요약 한도 1000자로 정리하고, 저장 전에 읽기 검증기를 그대로 통과해야만 기록(넘으면 저장 거절·무기록).
- 검사: 단위 4건(저장 본문=내보내기 텍스트, 새 인스턴스로 다시 열면 파일 재현과 같은 결과, 재현 실패·이름·중복·한도 거절 시 무기록, 용량 실패 시 기존 유지, 변조 본문·요약 불일치는 열지 않음, 손상 항목 목록·삭제), 새 e2e(20턴 → 로스터·역할 → A 고정 → 역할 교환 B → 이름 붙여 보관 → 새로고침 → 열기 → 현재 진행·역할·기준 A 불변 → 두 번 확인 삭제) PC·모바일, 기존 A/B e2e 포함 10/10, `npm test` 763/763. 캡처 `docs/captures/2026-11-29-comparison-library/`.

## 2026-11-29 · 밴픽 화면 포지션 제안을 시뮬레이션 입력으로 가져오기 (P3 진입 단절)

- 실제 조작(모바일 390): 혼자 연습 20턴 → 결과 → `가정 시뮬레이션 준비`. 밴픽 화면 포지션 보드에는 공개 기록상 한 역할로만 관측된 픽이 "관측 제안"으로 채워져 있지만, 시뮬레이션 입력은 확정된 역할만 써서 10칸이 모두 비어 있었다. 양쪽 보드에서 `포지션 확정`을 눌러야 한다는 연결이 화면에 없었다.
- 구현: 시뮬레이션 입력 준비의 팀별 칸에 "밴픽 화면 포지션 제안: 탑 ○ · 정글 ○ …"과 `제안 N개 그대로 쓰기` 버튼. 누를 때만 그 팀의 제안을 밴픽 보드에서 고른 것과 같은 방식으로 배정한다(자동 적용 없음, 팀별, 이후 자유 수정). 실력·효과 판단이 아니라는 안내를 붙였다. 제안이 없으면 표시하지 않는다.
- 결과 카드의 소제목 "양 팀 기록에 겹치는 픽을 확보했어요"가 본문 "확보한 기록은 없어요"와 모순돼 "양 팀 기록에 겹치는 픽"으로 바꿨다.
- 검사: 새 e2e(피드에서 팀별 한 역할 관측 챔피언으로 실제 20턴 → 결과 → 준비 화면 빈 칸 확인 → 블루만 적용(레드 유지) → 레드 적용 → "입력 준비 완료" → 기존 역할 이동(교환) 유지) PC·모바일, 관련 e2e 24/24, `npm test` 757/757. 캡처 `docs/captures/2026-11-29-position-suggestion/`.

## 2026-11-28 · 선수 관측 문맥 회귀 3건 수정 (Codex 88ac3b9 리뷰)

- READY 재진입: 준비 상태 콜백(onStatus)이 READY를 받는 즉시 세션을 폐기·무효화해도, 돌아온 뒤 무조건 공개해 폐기된 준비가 살아났다. 콜백 복귀 후 세대·폐기·현재 상태를 다시 확인한 뒤에만 공개한다. Codex 재현 검사(원문 그대로) 수정 전 0/2 → 수정 후 2/2.
- 저장 중 철회: 연습 저장이 관측 문맥을 확인하는(await) 사이 사용 켜기 해제·선수 구성 변경·친구 방 진입이 있어도 처음 캡처로 저장했다. 클릭 시점의 보드·구성·관측 준비·잠금 표식을 저장 호출 직전에 다시 확인하고, 바뀌었으면 저장하지 않고 안내한다(목록 갱신·바쁨 해제는 그대로). 브라우저 검사: 확인 대기 중 사용 해제 → 수정 전 관측 포함 저장, 수정 후 저장 안 함.
- 접기·펼치기 재실행: 복원 처리 표식이 패널 안에 있어, 로스터 영역을 접었다 펴면(패널 다시 마운트) 같은 복원이 다시 실행돼 사용자가 철회한 준비가 부활했다. 표식을 상위(로스터 작업대)로 옮겼다. 브라우저 검사: 복원→A→B→A로 철회→접기·펴기 → 수정 전 "복원했습니다" 부활, 수정 후 "준비된 관측 문맥 없음".
- 기존 관측 문맥 검사 단언은 바꾸지 않았다.

## 2026-11-28 · 친구 방 레드 참가 응답 유실 시 같은 자리 복구

- 결함: 초대 링크로 `레드로 참가` 요청이 서버에 도착해 자리가 확정된 뒤 응답이 끊기면, 브라우저는 토큰을 못 받고 다시 누르면 `SEAT_TAKEN`(409)으로 막혔다. 수정 전 코드에서 TCP 게이트로 "서버 확정 후 응답 0바이트" 상황을 만들어 재시도가 자리를 되찾지 못함을 재현했다.
- 계약(Codex 설계 검토 기준): 브라우저가 요청 전에 24바이트 난수 `retryKey`(base64url 32자)를 방·서버 주소에 묶어 sessionStorage에 먼저 저장하고, 재시도마다 같은 키를 보낸다. 서버는 방 존재·만료 → 요청 형식 → 초대 확인 후에만 판단하고, 같은 초대+같은 키면 같은 레드 토큰과 현재 상태를 돌려준다(revision·만료·알림 변화 없음). 키만으로는 아무 권한이 없고, 다른 키·키 없는 요청·키 없이 잡힌 기존 자리는 409 그대로, 관전과 섞으면 400. 서버 파일에는 방 id와 묶은 SHA-256만 저장(원문 키 없음).
- 상태 파일 v3: v2에 방별 `guest_retry_sha256` 추가. v2는 배포 전이지만 로컬에서 쓰인 파일이 있을 수 있어 같은 버전 구조를 바꾸지 않고 버전을 올렸다. v1·v2는 그대로 읽고(키 없음=기존 자리) 읽기만으로는 다시 쓰지 않으며, 다음 실제 변경 때 v3로 저장한다.
- 화면: 참가 실패 시 "연결을 확인한 뒤 다시 시도" 안내와 `다시 참여 시도` 버튼. 새로고침 후 `레드로 참가`도 같은 키로 복구된다.
- 검사: 서버·코덱·클라이언트 저장 9건, 실제 HTTP 서버+실제 클라이언트+TCP 게이트(확정 전 끊김/확정 후 응답 0바이트) 3건, 방 전용 e2e에 실제 브라우저 복구 1건(데스크톱·모바일). 기존 방 검사의 버전 숫자 3곳과 가짜 자격 저장소의 인터페이스만 맞췄다(단언 약화 없음).
- 후속(Codex 독립 재현): 응답 유실 뒤 잘못된 초대 링크로 참가하면 401을 "방 종료"로 처리해 유효한 복구 키까지 지웠다. 링크로 참가하는 요청의 401은 그 링크가 거절됐다는 뜻일 뿐이므로 방 종료(closed)로 보지 않고 키를 유지한다. 방이 실제로 없어진 404/410은 기존처럼 함께 정리. Codex 검사 원문 수정 전 실패 → 통과.
- 머지·배포 보류. 새 API·키·구매 없음.

## 2026-11-27 · [#164](https://github.com/mosejong/pro-meta-intelligence/issues/164) P0 기준점·P1 "한 픽 바꿔 재도전"

- P0 기준: 원격 main·작업 브랜치 `ce29429`(커밋 안 한 변경 없음), 공개 배포 `ce29429`(Pages 11/27 02:58 UTC 성공). `.worktrees/interim-release-20261120`은 이 작업 환경에 없어 비교하지 않았다(내용을 가정하지 않음).
- P1 실제 조작(PC 1280·모바일 390): 팀 선택→혼자 밴픽 20턴→포지션(기록 있는 픽은 관측 제안, 없으면 직접 배정 후 확정)→결과→공유까지는 이어졌다. 끊긴 곳은 "한 픽 바꿔 재도전"이었다. 되돌리기는 한 수씩, 다시 도전은 전체 초기화뿐이었다.
- 구현: 결과의 내 픽마다 `이 픽 바꾸기`(혼자 연습은 내 진영, 직접 모드는 양 팀). 그 픽 직전으로 되돌려 이후 턴·포지션을 비우고 자동 상대가 합법적으로 다시 진행한다. 안내 띠에 바꾸는 픽과 `원래 밴픽으로 돌아가기`(밴픽·포지션·자동 상대 기록 그대로 복원), 완료 후 `이대로 두기`. 피어리스 이전 세트는 그대로. 다른 팀·세트·초기화·친구 방이면 종료. 원래 밴픽 백업은 이 탭 메모리에만 있고 새로고침하면 바꾼 밴픽만 남는다.
- P4 간헐 실패 원인 확인·수정: 공용 e2e 도우미가 `isEnabled()`로 시작 버튼을 기다리는데, 복원·공유 링크 화면은 열자마자 팀 선택을 떠나 그 버튼이 사라진다. 그 순간이 겹치면 호출이 끝나지 않아 45초 대기 후 실패했다. 버튼이 있을 때만 짧게 읽고 사라지면 다시 확인하도록 고쳤다(대기 시간 상향·검사 삭제 아님). 수정 전 공유 파일 3회 반복 24개 중 1개 실패 → 수정 후 24개 통과(2.5분→1.4분).
- Codex 독립 검토 반영(재현 후 수정): 픽을 바꾸는 중 같은 팀·같은 세트 수의 다른 공유 밴픽/보관함 연습을 불러오면 안내와 백업이 남아 `원래 밴픽으로 돌아가기`가 불러온 밴픽을 덮어썼고, 방 입장 후 퇴장하면 안내가 되살아났다(수정 전 빌드에서 세 경우 모두 e2e 실패 재현). 보드를 교체하는 모든 경로에서 바꾸기 상태를 버리고, 현재 보드 앞부분이 백업과 같을 때만 유효하게 했다. 팀 변경은 진행 중 잠김→초기화 필요라 되돌려도 살아나지 않음을 검사로 확인했다.
- 같은 원인의 두 번째 도우미(`studio-panels.mjs`의 `enterDraftWorkspace`)도 고쳤다. `draft-studio:115`가 제 빌드에서 6회 중 1회 45초 대기 실패 → 수정 후 12/12.
- 최종 검사는 `d08a115` 고정 빌드(검사 전후 dist 해시 동일)로 실행했다. 결과·기존 실패 분리는 P1 PR에 기록한다.
- 가정 시뮬레이션·승률 표시는 바꾸지 않았다. 머지·배포는 보류.


## 2026-11-20 · 자동 배포 승인 및 현재 추천 규칙 진단

- 사용자가 검증 후 머지·배포와 다음 작업 자동 진행을 승인했다. PR#132 CI통과 후 merge03b67913, Pages44680342203 성공 및 공개 PC/모바일 핵심 동작까지 확인했다. 아래의 배포 전 기록은 이전 시점이다.
- Claude 구현/Codex 독립 검증으로 현재 운영 추천 함수의 과거 입력 평가, 검증된 당시 선수 시즌 자료 연결, 후보 누락 진단을 구현했다. 입력2374/결과fcd2의 실제 보관 시각을 지키며 현재 자료로 과거를 채우지 않았다. 기존9경기는 이미 관측한 설명용 진단으로만 재사용한다.
- 진단 결과는 두 경로의 기존 결과·입력 바이트 동일성을 확인했다. 시즌 경로에서 실제 픽90개 모두 근거 풀에 있었고72개가 추천3개 밖이었다. 실제 밴76개는 상대 우선 픽 이외의 근거에 있었다. 추천 규칙·가중치·성능 주장은 바꾸지 않았다.
- 통합 Python879·웹632·Pages5·타입·lint·ruff 통과. 새 웹 검사68개를 기본 검사에 등록했다. [근거와 다음 관문](CODEX_CURRENT_DRAFT_POOL_REVIEW_2026-11-20.md).


## 2026-11-20 · 팀 선택 후 밴픽 화면으로 이동

- 사용자 요청대로 첫 화면은 두 팀 선택과 시작 버튼으로 줄였다. 다음 화면은 밴픽 보드가 먼저 보이며 공유·저장·관리 기능은 아래로 옮겼다. 기존 저장 형식, 공유 링크, 방 권한과 밴픽 상태는 유지한다.
- Claude가 제품을 구현하고 Codex가 독립 검증했다. 최종 제품 웹564개·Pages5개·타입·lint 통과. PC/모바일의 선택·이동·자동 동작 중단·이어가기·저장·공유 미리보기를 확인했다. 다음 세트 복원은 PC 검사 초기 대기시간 초과 후 시작 대기 기준을 45초로 맞춰 양쪽 재검사 통과했다. 전체 E2E 실행으로 확대해 표현하지 않는다.
- 로컬 커밋 `42ab9acc`로 보존했으며 이번 기능은 아직 배포하지 않았다. 세부 기록: [화면 흐름 검증](TEAM_SELECTION_FLOW_2026-11-20.md).
- 원격 브랜치 77개 삭제는 사용자의 별도 명시적 승인을 받은 뒤 기대 커밋 일치 조건과 일괄 삭제로 실행했다. 원격81개에서4개로 줄었고 main·작업 브랜치 및 로컬 복구 번들은 보존했다.


## 2026-11-19 · 고정 입력의 가정 실험·재생

- 수집 대기 중 할 수 있는 다음 기능으로 기존 readiness와 assumption-manager-v1의 UI 실행·재생 연결을 골랐다. Claude Opus 5.5 medium이 구현하고 Codex가 독립 검토했다. 새 수집/출처/패키지/번역/제품 배포는 하지 않았다.
- 명시 실행에서만 계산하며 재생/배속/시점 이동은 고정 기록의 표시만 바꾼다. 현재 밴픽·로스터가 바뀌면 과거 실행임을 표시한다. 챔피언/선수/시즌/룬·아이템의 전투 효과나 실제 승률을 계산하지 않는다.
- Codex 40개 기록 전 시점·최종 상태/미래 결과 비노출 검사를 통과했다. 상속된 가정 입력 수용과 0.25의 native stepMismatch를 재현해 Claude에 수정시켰다. 실제 소수값 Enter 실행까지 재검사했다.
- 최종 독립 웹309개·타입·lint·Pages4개·PC/모바일4개 통과. 자동 밴픽1,680회 일치 및 데이터 SEASON_COMPATIBLE 확인. 이 단계는 Python 코드 변경이 없어 이전 운영546개를 재실행 수치로 합치지 않는다. [검토](CODEX_EXPERIMENT_REPLAY_REVIEW_2026-11-19.md).

## 2026-11-19 · 여러 세트 복기 및 반복 실패 메일 조사

- 과거 자료 수집은 10:45 예약 전이라 임의 재요청하지 않았다. Claude가 완료 세트 복기를 구현했고 Codex 42세트 독립 검사에서 진영 교환·잠금 누적을 확인했다. 손상 팀 row 예외를 재현해 Claude가 수정했다. 최종 독립 웹 295개·타입·lint·Pages 4개·PC/모바일 복기 2개 및 기존 자동 선택 1,680회 일치. [검토](CODEX_SERIES_RECAP_REVIEW_2026-11-19.md).
- 사용자의 반복 런타임 실패 메일 요청으로 Gmail 알림과 GitHub 로그를 대조했다. 주원인은 공식 정상 빈 일정의 파싱 실패, 별도 Creator 0후보 준비 오판이었다. 메일/구독 설정은 바꾸지 않고 Claude에 Python 소유 파일을 분리해 수정시켰다. 주석/문자열/비실행 스크립트 오인 독립 반례도 보완했다.
- 최종 독립 Python 546개(main 기준 운영 분리 브랜치 545개), ruff 116개 파일 통과. 실제 실패 HTML 오프라인 재생·TypeScript 빈 snapshot 수용·기존 정상 2/38/40 경기 보존을 확인했다. [PR #126](https://github.com/mosejong/pro-meta-intelligence/pull/126)으로 운영 코드만 분리했다. 실제 공개 회복은 다음 일정/감시 후 확인해야 한다. [메일 검토](RUNTIME_FAILURE_MAIL_REVIEW_2026-11-19.md).
- PR #126 원격 CI 모두 통과 후 main에 머지(`b0d7455a`)하고 제품 브랜치에도 통합했다. 새 제품 배포 없음. 10:45 기존 후속 자동화에 일정/감시/issue #120 회복 대조를 추가했다. 복기는 로컬 `9866a23b`로 보존했다. 여러 세트의 실제 자동 선택 전체 이력이나 실전 효용을 입증한 것으로 확대하지 않는다.

## 2026-11-18 · 운영 수집 연결 및 연도별 수용 도구

- 운영 전용 PR #124 원격 CI 통과 후 main 통합(`4664d29b`). 웹 제품 변경은 포함하지 않았다. 서버 run 44319466632는 첫 복원에서 artifact HTTP 503, 재실행 attempt 2는 성공했다. 진단은 DEFERRED/새 요청 없음/배포 없음이며 암호화 원장 보존과 deploy skipped를 확인했다.
- 당시 수집 하한은 11/19 10:38:17 KST. 최신 상태를 재점검하도록 11/19 10:45 한 번 실행하는 채팅 후속 자동화를 등록했다. 로컬 OE Sync 예약은 Disabled. 미래 실행/원본 확보를 완료로 표현하지 않는다.
- Claude가 연도별 오프라인 수용 CLI를 구현했다. Codex가 원본 폴더 내부 보고서 쓰기 결함을 재현해 Claude에 수정시켰다. 독립 전체 477개·ruff 검사/포맷 113개 파일 통과. 2022/2026은 일부 제외를 둔 수용, 나머지 11년은 미확보다.
- 2022년 너구리 탑 57경기·페이커 미드 144경기를 정확한 ID로 확인했다. 자료 내부 관측이며 연간 완전성/실력 보정이 아니다. [상세 검토](CODEX_CAREER_ADMISSION_REVIEW_2026-11-18.md).
- 수용 도구도 운영 전용 PR #125로 원격 전체 CI 통과 후 main에 통합(`022d0704`). main 기준 분리 검사 476개/제품 브랜치 477개를 구분한다. 제품 코드 배포는 여전히 보류했다. 다음 룬/아이템은 공식 문서와 기존 허용 작업만 대조했고 새 출처 작업은 활성화하지 않았다.

## 2026-11-18 · 과거 자료 수동 서버 수집 경로

- 사용자 자동 진행 요청에 따라 Claude Opus 5.5 medium에 기존 hosted collector의 과거 자료 전용 수동 모드를 맡겼다. 기본 현재 시즌 예약은 유지하고 새 과거 예약은 추가하지 않았다. 같은 인증 복원·원장·24시간 간격·동시 실행 그룹·암호화 보관을 재사용한다.
- Codex 독립 검사는 실패한 과거 요청의 원장이 암호화 복원 후 현재 시즌 재요청도 막는지 확인했다. JSON null 복원 보고서·빈 archive 반례와 진단 업로드 실패로 재보관이 생략되는 결함을 발견해 Claude가 수정했다.
- 최종 독립 Python 456개, ruff 검사·포맷 111개 파일, YAML 및 Bash 15개 블록 구문 검사 통과. 실제 Actions 실행·새 공급자 요청·과거 원본 추가·배포는 하지 않았다. 웹 변경이 없어 웹 전체를 반복하지 않았다.
- 과거 원본은 여전히 2022·2026년만 로컬 확보. 운영 통합 뒤 최신 원장·수집 예산·로컬 수집 중단 여부 확인 및 한 연도 수용 검증이 남았다. [독립 검토](CODEX_HOSTED_HISTORY_REVIEW_2026-11-18.md).

## 2026-11-18 · 자동 선택 설명 및 역사 수집 사전 점검

- Claude Opus 5.5 medium이 제품 코드를 구현하고 Codex가 독립 반례·브라우저·전체 검사를 수행했다. 근거가 없는데 있는 것처럼 표현하던 설명과 손상 UTF-8 처리 결함을 재현해 Claude에 수정시켰다.
- 직전 자동 선택의 근거와 읽기 전용 합법 대안 최대 2개를 접힌 상세에 제공한다. 기준 불일치·선수 미일치는 사용 경험 0회로 처리하지 않는다. 변경 전후 1,680회 자동 선택이 같았다.
- 최종 웹 284개·타입·lint·Pages 4개 통과. 브라우저 12개 통과 후 마지막 요약 수정 뒤 관련 PC·모바일 4개를 재검사하고 캡처를 확인했다. 검사 수는 재미·예측력·이용자 효용 입증이 아니다.
- 역사 수집은 공개 피드/서버 수집 상태의 더 늦은 시각을 보수적으로 대조한다. 현재 하한은 11/19 10:38 KST이며 실행 직전 재점검이 필요하다. 원장 동기화·분산 잠금·실제 연도별 다운로드는 미완료다. 원본 확보는 2022·2026년이다.
- 초기 Python 재검사는 Windows sandbox 임시 경로에서 실패했다. 정상 임시 경로를 지정한 재검사 417개가 통과했고, 손상 파일 회귀 추가·수정 이후 최종 전체 418개와 ruff 검사·포맷 109개 파일이 통과했다. 공개 배포 없음.

개설: 2026-11-18 · 기준 시각대: Asia/Seoul · [서비스 메인 문서](PROJECT_MASTER_PLAN.md)

이 문서는 변경·판단·실행 증거와 다음 작업을 날짜별로 기록한다. 제품 계획은 메인 문서, 세부 계약/검사는 기능별 결과 문서에 둔다. 아래 초기 항목은 기존 문서와 로그를 대조해 정리한 회고 기록이며, 당시 정확한 작업 시각을 새로 만든 것이 아니다.

## 기록 원칙

1. 계획/구현/검증/로컬 커밋/푸시/머지/배포/운영 확인을 구분한다.
2. 테스트의 대상·변경 시점·실패와 보완을 기록한다. 이전 통과 수치를 현재 변경 전체의 결과로 재사용하지 않는다.
3. 선수·챔피언 기록, 사용자 가정, 모델 결과와 실제 경기 결과를 구분한다.
4. 데이터 원본·취득 시각·해시·채택/누락 범위를 보존한다. 원시 경기 행·비밀값은 일지에 붙이지 않는다.
5. 구현 주체와 실제 실행자를 구분한다. 에이전트 완료 보고만 확인한 검사는 독립 재실행으로 표기하지 않는다.
6. 미완료 작업은 다음 항목에서 이어 쓰며, 실패를 지우고 성공한 것으로 바꾸지 않는다.

## 2026-11-17~18 · 작업실과 근거 기반 비교 정비

**구분:** 기존 기록 기반 회고 / 로컬 구현·검증.

- 특정 팀 전용 제품에서 범용 밴픽·로스터 작업실로 방향을 정리했다.
- 로스터·역할을 A/B 입력에 고정하고, 선수의 관측 챔피언·시즌/최근/참조 패치 근거를 비교하는 기반을 연결했다.
- 내부 가정 엔진과 시뮬레이션 입력 준비를 분리했다. 실전 승률이나 선수 효과는 계산하지 않는다.
- 사이드 탭, 메뉴 톤, 쉬운 링크 공유, 챔피언 이미지 ID 처리를 보완했다.
- 검증 결과의 실행 순서와 범위는 [체크포인트](AUTONOMOUS_WORK_STATE.md), [A/B 검토](AB_PLAYER_EVIDENCE_REVIEW_2026-11-18.md), [내부 엔진 결과](SIMULATION_CORE_RESULT.md)를 따른다. 서로 다른 배치의 테스트 수를 합산하지 않는다.

**남은 일:** 실제 이용자 평가, 구도별 룬/아이템, 선수 효과 검증, 내부 엔진의 사용자 흐름 연결. 공개 반영과 로컬 완료를 구분한다.

## 2026-11-18 · 시즌 기록의 예상 픽 추가 효과 평가

**구분:** 오프라인 회고 실험 완료 / 제품 점수 변경 없음.

- 고정된 573경기·45팀·217개 추정 시리즈에서 같은 리그·역할 메타와 선수 시즌 기록 혼합을 대조했다.
- 공통 지원 픽 표본에서 메타 55.87%, 혼합 55.45%. 차이 구간이 0을 포함해 추가 효과를 입증하지 못했다.
- 밴 혼합도 기본 메타보다 낮았다. 특정 리그만 골라 우위를 홍보하지 않는다.
- 현재 챔피언 기록이 많아졌다는 이유로 실제 경기 승률이나 능력치 향상을 주장하지 않았다.

**증거:** [실험 조건·실행·독립 대조](SCOUTING_EVIDENCE_BENCHMARK_RESULT.md). **다음:** 시즌 기록은 먼저 근거 조회/구성에 사용하고 효과 모델은 별도 평가한다.

## 2026-11-18 · 과거 원본과 커리어 집계

**구분:** 2022 원본 확보·집계 검증 완료 / 전체 연도 수집은 미완료.

- 승인된 OE 연도별 파일 목록을 2014~2026으로 확장하고 기존 요청 간격·무결성·원본 비공개 경계를 유지했다.
- 2022 원본을 실제 취득 시각과 해시로 보관했다. 기존 2026 원본도 유지했다.
- Nuguri의 2022년 57경기 사용 기록을 독립 집계와 대조했다. 복귀·현 소속·현재 실력을 추정하지 않았다.
- 여러 스냅샷의 중복을 제거하고 충돌 경기를 제외하는 사용 기록 계약을 사용했다.

**증거:** [과거 선수 시나리오/자료 경계](HISTORICAL_PLAYER_SCENARIOS.md). **남은 일:** 나머지 연도 순차 확보, 수집 예산 조정, 선택 UI·저장 계약 검증. 목록 등록을 수집 완료로 바꾸지 않는다.

## 2026-11-18 · 실제 실시간 밴픽방 v1

**구분:** 구현·로컬 검증·로컬 커밋 완료. 원격 푸시·운영 배포 없음.

- 블루 방장·레드 첫 참가자·관전자와 서버 권한/턴/revision 검증을 구현했다.
- 링크에는 방장 자격 토큰을 넣지 않고, 새로고침 복귀·연결 복구·개인 연습으로 나가기를 제공했다.
- 별도 서버 코드 검토에서 문자열이 아닌 action kind가 초기화로 이어질 수 있는 결함을 찾아 타입 검사와 반례로 보완했다.
- 실제 브라우저에서 native fetch 수신자 문제와 오프라인 표시 문제를 발견해 보완했다.
- PC·모바일 폭에서 세 컨텍스트 20턴·재참여·다음 세트 잠금 등 6/6 통과. 서버/store/client/HTTP 19/19 및 변경 범위의 후속 검사 기록을 보존했다.

**로컬 커밋:** `11e6d27c`. **증거:** [방 결과](REALTIME_DRAFT_ROOM_RESULT_2026-11-18.md). **한계:** 단일 프로세스 임시 메모리, 재시작 소멸, 2시간 만료. 인터넷 운영·실제 휴대폰·영속 방/계정 검증은 아님.

## 2026-11-18 · 게스트 내 구단 v1

**구분:** 구현·로컬 검증·로컬 커밋 완료. 원격 배포 없음.

- 선택한 진영의 현재 선수 5자리·빈 자리·구단 이름·감독/코치 직접 입력을 최대 10개 저장한다.
- 불러오기 미리보기·취소·삭제 확인, 상대 선수 중복/자료 기준 불일치 거부, 저장 실패 시 기존 구성 보존을 구현했다.
- 별도 검토가 탭 간 read-modify-write 경합을 지적했다. Web Locks로 쓰기를 직렬화하고 실제 두 탭 동시 저장을 검증했다.
- 진영 선택의 접근성 이름 때문에 초기 브라우저 검사가 진행되지 않아 실행을 중단하고 명시적 이름을 추가했다.
- 전체 웹 212/212는 최종 lock 보완 전 결과다. 이후 최종 타입/린트, 단위·Pages 12/12, 신규 구단 브라우저 8/8, 기존 로스터 브라우저 10/10을 확인했다.

**로컬 커밋:** `af56119e`. **증거:** [구단 결과](GUEST_CLUB_RESULT_2026-11-18.md), [모바일 화면](../outputs/guest-club-mobile-20261118.png). 화면·로그는 로컬 outputs 자료이며 원격 저장소에 첨부됐다고 가정하지 않는다.

**한계:** 브라우저 로컬 저장. 공식 감코 명단/능력, 계정 귀속, 구단 파일 내보내기, 기기 간 저장은 미구현이다.

## 2026-11-18 · 과거 시즌 카드와 구단 연결 착수

**구분:** 미커밋 작업 / 산출물 존재 / 통합 검증 미완료.

- 기존 원본을 재사용하는 오프라인 생성기로 2022년 711개·2026년 473개, 총 1,184개 카드를 생성했다. 6개 원본 스냅샷의 출처 정보를 보존한다.
- 파생 파일 `web/public/history/season-player-cards.json`은 1,229,785 bytes. 카드 수를 선수 수로 설명하지 않는다. 원본 추가 다운로드는 하지 않았다.
- 시즌별 선택 UI·카탈로그 참조·별도 시즌 자리와 구단 v2 연결 코드를 작성했다. 현재 선수를 과거 선수 대신 계산하지 않는 방향으로 작업 중이다.
- 오프라인 생성 담당 에이전트는 29개 검사 통과와 별도 보관소 wrapper 검사 2건의 sandbox 제약을 보고했다. 해당 보고를 부모의 전체 Python 재검사로 표기하지 않는다.
- 로컬 타입/린트 로그는 있으나, 새 시즌 기능의 전체 호환·브라우저·기존 기능 회귀 검사는 아직 완료하지 않았다. 직전 구단 v1의 통과 수치로 대신하지 않는다.

**남은 문제:** 구단 v1/v2 테스트 정합성, 파생 JSON Git 제외 규칙, 카탈로그 갱신·누락, 중복 선수/시즌 배정, 전체 저장·복원 조작 확인. 과거 선수의 A/B 효과·추천·승패 계산은 미연결이다.

**다음 작업:** 승인된 개발 재개 시 현재 변경부터 점검한다. 원본/미커밋 변경/기존 로그를 버리지 않고 호환·실패 보존 단위 검사 → 빌드 → PC/모바일 통합 검사를 진행한다.

## 2026-11-18 · 외부 기획 대조와 기준 문서 정리

**구분:** 읽기 전용 현황 대조 후 사용자 승인에 따른 문서 작성. 기능 개발 재개 아님.

- 사용자 전달 확장 방향 7개를 실제 코드·기존 합의·미구현 계획으로 분리했다. 별도 기획서 본문은 아직 전달되지 않았다.
- GitHub main `e5b65b3f`와 로컬 완료본 `af56119e`, 미커밋 시즌 작업을 구분했다. 원격의 오늘 자료 갱신을 로컬 기능 배포로 표현하지 않았다.
- 분석 플랫폼/재미를 위한 가정 시뮬레이션/별도 게임 사업을 구분하고 기존 자산을 재사용하기로 정리했다.
- Riot 공식 IP·개발자 정책의 게임/수익화 조건을 확인해 출시 관문에 넣었다. 명칭만 ‘시뮬레이터’로 바꿔 해결된다고 하지 않는다.
- 사용자 요청으로 [서비스 메인 문서](PROJECT_MASTER_PLAN.md)와 이 개발일지를 만들고 기존 문서·README에서 연결한다.

**이번 작업 범위:** 문서만. 코드·DB·수집·배포 설정 변경이나 Git 커밋·푸시·PR 생성은 하지 않는다. 문서 링크와 diff 범위를 확인하며 제품 테스트를 새로 통과했다고 기록하지 않는다.

## 2026-11-18 후속 · 한국어 우선 테스트와 시즌 연결 검증

사용자가 한국어판을 먼저 만들어 수강생 동료·지인에게 공유하도록 순서를 확정했다. 중국어 완성과 중국 실제 접속은 이후 중국 출시 관문으로 분리했다. [한국어 테스트 계획](KOREAN_PREVIEW_TEST_PLAN.md)에 사용 흐름·피드백 항목·공유 문구 초안을 작성했으며 연락은 보내지 않았다.

시즌 연결은 로컬 웹219/219·Pages4/4·카드/구단 단위15/15·Python관련33/33·타입/린트·실제 PC/모바일14/14를 통과했다. 별도 읽기 전용 검토에서 구체적인 P1/P2는 보고되지 않았다. [결과](SEASON_LINEUP_RESULT_2026-11-18.md). 이 시점에는 최신 main 자료 통합과 실제 배포 확인이 남아 있다. 이전의 ‘진행 중’ 항목은 당시 상태로 보존한다.

## 2026-11-18 · 한국어 테스트판 원격 자료 통합 후 확인

시즌 연결 `6ab1a0d1`을 로컬 커밋하고 최신 `origin/main`을 `7c8388d3`에서 통합했다. 웹의 추천 후보 존재 가정6건을 고정 양성 자료/항상 실행되는 음성 경로로 분리했다. 긴 임시 경로의 Python12건 실패는 짧은 임시 경로에서385/385로 구분 확인했다. 통합 웹220/220·PC/모바일 시즌/공유14/14와 Pages4/4를 통과했다. [통합 기록](KOREAN_PREVIEW_RELEASE_2026-11-18.md). 아직 이 기록으로 PR CI·배포 성공을 주장하지 않는다.

## 2026-11-18 · 한국어 지인 테스트판 배포 확인

사용자 승인 범위에 따라 [PR #122](https://github.com/mosejong/pro-meta-intelligence/pull/122)의 CI 통과 뒤 main에 머지했다. 배포 커밋은 `a04f13a6`, [Pages 실행](https://github.com/mosejong/pro-meta-intelligence/actions/runs/44233536613)은 성공했다. 실제 https://mosejong.github.io/pro-meta-intelligence/ 에서 Chrome PC·모바일 폭 각각 한국어 화면·시즌 선택·구단 저장·새로고침 보관과 pageerror 0건을 확인했다. [배포 기록](KOREAN_PREVIEW_RELEASE_2026-11-18.md)에 로그·화면 위치를 남겼다. 실제 기기·중국 접속·일반 이용자 효용은 아직 확인하지 않았다. 직접 연락을 보내지 않았으며 사용자가 동료·지인에게 공유할 차례다.

## 2026-11-18 · 공유 보류와 혼자 연습 흐름

사용자가 기능과 흥미를 더 만든 뒤 공유하도록 순서를 수정했다. 기존 사이트는 유지하며 신규 변경은 로컬에서만 진행한다. 자동 상대 밴픽과 완료 리포트·내 선택 되돌리기·재도전/피어리스를 연결했다. 실제 경기 승패/선수 효과 모델은 붙이지 않았다. 최종 웹232/232·Pages4/4·타입/린트·혼자/공유14/14·방6/6·마지막 화면2/2를 확인했다. 방 상태와 개인 자동 저장도 분리했다. [작업 결과](SOLO_PRACTICE_RESULT_2026-11-18.md)에 실패와 검사 범위를 기록한다. 브랜치는 `feat/solo-draft-loop-20261118`이며 신규 배포/홍보는 하지 않았다. 실제 재미와 재방문 효과는 아직 미검증이다.

## 2026-11-18 · 결승 실제 선택으로 자동 상대 진단

GEN–BLG 결승4세트의 공개 참조를 수동 검토해 재현 스크립트와 로컬 PC/모바일 사례를 만들었다. 결승 전 기준 자료에서는1세트 GEN 실제 픽을 모두 넣었으나 자동 BLG는 다른 조합을 선택했다. 현재 보고서는 올라프를 먼저 밴해 GEN의 실제3픽에서 중단됐다. 5개 팀 요약만 보는 현재 자동 상대와 이미 있는 선수별20~26개 시즌 챔피언 기록의 미연결을 확인했다. 자동 정책을 정답에 맞게 수정하지 않았다. [진단·시점·독립/연속 분기 경계](GEN_BLG_FINAL_RESPONSE_2026-11-18.md). 최종 브라우저4/4·lint 통과, 신규 배포 없음.

## 다음 기록 양식

```text
## YYYY-MM-DD · 작업명

구분: 계획 / 구현 / 검증 / 로컬 커밋 / 푸시 / 머지 / 배포 / 운영 확인
목적·요청:
변경 범위:
결정과 이유:
실행한 검사·결과·로그:
실패/보완/미실행 검사:
자료 기준·버전·커밋(해당 시):
공개 사이트 반영 여부:
남은 문제·다음 작업:
사용자 결정 필요 사항:
```


## 2026-11-18 · 픽 포지션 배치

**구분:** 로컬 구현, 배포 전.

- 확정 픽을 팀별 탑·정글·미드·바텀·서포터 칸으로 표시한다. 팀 관측에서 역할이 하나로 명확한 경우에만 제안하며, 플렉스·경합·기록 없음은 미배정으로 남긴다.
- 사용자는 픽별 포지션을 바꾸거나 완성된 제안 배치를 팀별로 확정한다. 명시 배정은 시뮬레이션 준비 탭과 공유하지만 관측 제안은 자동 확정하지 않는다.
- 후속 픽에서는 배정을 유지하고 되돌리기·초기화·세트/팀 변경·불러오기는 다시 확인하게 한다. 배정은 메모리에만 있으며 기존 밴픽 저장·공유 링크 형식은 확장하지 않았다. 실시간 방은 포지션 편집을 지원하지 않는다.
- 타입·lint·웹 전체 240개·Pages 4개 통과. 브라우저 조작 검증 결과는 아래 후속 기록에 남긴다.

- 교차 검토에서 수동 미배정이 다시 제안으로 들어오는 결함을 수정하고 회귀 테스트를 추가했다. 시뮬레이션 탭도 동일한 자리 교환을 사용하도록 기존 테스트 기대값을 갱신했다.
- 브라우저: 포지션 신규 6/6, 혼자 연습 6/6, 입력 준비 4/4 통과(PC/모바일, 교환 기대값 수정 후 해당 검사 재실행). 가로 넘침 없음. 화면 캡처 `outputs/draft-positions-desktop-20261118.png`, `outputs/draft-positions-mobile-20261118.png` 확인. 이번 작업은 푸시·배포하지 않았다.


## 2026-11-18 · 시즌 후보 연결 및 피어리스 3세트 검사

- 현재 메타 검토 후보를 먼저 보고, 팀/현재 관측 선수의 시즌 챔피언 기록을 추가 후보로 연결했다. 역할은 조합 단위 매칭으로 확인하지만 화면의 사용자 배정을 자동 확정하지 않는다.
- 시즌 동반 파일의 기준이 피드와 다르면 제외하며 요청 실패 뒤에도 연습이 진행된다. 포지션 근거 부족 선택은 설명에 명시한다.
- 7팀·양쪽 선픽·두 자료 기준·각 3세트 = 84경기/1,680턴 검사. 규칙·잠금은 전부 충족했다. 양 팀 역할 근거 충족은 기준이 맞는 시즌 자료 사용 시 42/42, 최신 피드에서 시즌 파일 제외 시 20/42였다. 서로 다른 피드의 비교이며 정확도 개선의 증거는 아니다.
- 최신 피드 승인 원본을 로컬에서 찾지 못해 동반 시즌 파일 재생성은 미완료다. 기존 파일은 보존했다. 상세 결과와 재현 절차: [3세트 검사](SOLO_FEARLESS_THREE_SET_2026-11-18.md).
- 웹 전체 248개 통과 후 추가 메타 우선순위 검사를 포함한 solo-draft 7개 통과. 타입·Pages 4개 통과. 브라우저 최종 결과는 다음 항목에 기록한다. 배포 없음.

- 최종 브라우저 검사 8/8 통과(PC·모바일): 3세트 연속, 시즌 파일 404 후 진행, 기존 되돌리기/복원/탭 전환 포함. 최종 lint도 통과했다.


## 2026-11-18 · 자료 불일치 추적과 후보 근거 구분

- 실제 서버 수집 실행 [44216922140](https://github.com/mosejong/pro-meta-intelligence/actions/runs/44216922140)의 단계 목록을 확인했다. 11/18 01:35 UTC 실행은 성공했지만 시즌 파일 재생성 단계가 없었다. 현재 로컬 workflow에는 해당 단계가 있다. 코드 존재와 운영 실행을 구분한다.
- 올바른 아카이브 루트 `outputs/oracles-elixir/raw`에서도 최신 피드가 인용한 `sha256:ee18acfb648f9ef18c3d9851daeb5574d2559dd5e5e29c9cf1b093601eb48320` 원본은 찾지 못했다. 로컬 환경에 복구용 아카이브 키도 없어 최신 파일 생성은 미완료다. 기존 데이터·취득 시각·피드를 바꾸지 않았다. 배포를 동반하는 수집 작업을 새로 실행하지 않았다.
- `npm run check:practice-data`를 추가했다. 현재 결과는 `SEASON_WITHHELD / BASIS_MISMATCH`이며 실패 종료가 의도된 결과다. 빌드 성공을 시즌 자료 정합성 통과로 간주하지 않는다.
- 상세 탭의 챔피언 개요에 팀별 메타 검토/메타 밖 검토/탐색 후보를 구분했다. 현재 팀 기록과 시즌 기록 확인 여부를 별도로 표시하고, 미확인을 사용 불가나 약함으로 바꾸지 않는다. 메타 밖 선택도 막지 않는다. 조커 효과·상성 우위는 미검증이다.
- 웹 전체 253개, 갱신·workflow 관련 Python 19개, 타입·lint·Pages 4개 통과. 후보 근거 PC/모바일 조작 2개 통과 후 카드 간격 CSS를 보완했다. 최종 재검사 결과는 아래에 기록한다.
- 피어리스 진단 84경기도 재실행했다. 결과는 이전과 같으며 최신 시즌 자료 갱신 후 다시 실행해야 한다. 현재 서비스 완성이나 효용 입증으로 표시하지 않는다.

- 카드 CSS 보완 후 Pages 4개 및 PC/모바일 조작 2개를 재검사해 통과했다. 최종 캡처 `outputs/candidate-evidence-desktop-20261118.png`, `outputs/candidate-evidence-mobile-20261118.png`를 확인했다. 공개 배포 없음.


## 2026-11-18 · 최신 자료 복구 및 핵심 흐름 마무리

- 별도 원격 브랜치에서 `season-artifact` 수동 모드로 서버 원본을 복구했다. 실제 실행 44274234033 성공. 공급자 재요청·원본 반출·main push·Pages 배포는 없었다.
- 내려받은 집계의 해시·출처·피드 기준을 검증해 원자적으로 설치했다. 피드와 시즌 파일 모두 11/18 01:35 UTC 기준으로 `SEASON_COMPATIBLE` 통과. Windows 줄바꿈 차이는 피드 해시에서만 정규화하며 변조·설치 중 피드 변경·과거 자료 교체는 거부한다.
- 최신 시즌은 피드 참조 선수 219명·수용 경기 9,286개를 담았다. 거부 경기 648개는 집계에 섞지 않았다. 전체 연도나 전체 프로 선수 자료가 완성됐다는 의미가 아니다.
- 최신 42경기와 과거 피드 42경기, 주력 후보 집중 밴 42경기 = 126경기/2,520턴 재검사 완료. 모두 규칙을 지켰으며 최신 42경기는 양 팀, 집중 밴 42경기는 상대의 역할 배치 근거를 확인했다. 승패 예측 검증이 아니다.
- 상세 탭을 열어도 시즌 자료를 지연 조회해 수동 연습에서 근거를 볼 수 있도록 연결했다. 기본 밴픽 화면에서는 시즌 파일을 미리 받지 않는다.
- 웹 전체 258개·타입·lint·Pages 4개 통과. Python 전체 첫 실행은 Windows 임시 아카이브 하드링크 접근 오류로 실패했고, 짧은 임시 경로와 정상 권한으로 재실행해 386개 통과했다. 제품 코드를 바꿔 테스트 오류를 숨기지 않았다.
- 최종 브라우저 20개 검사 진행 중. 결과는 아래 후속 기록에 기재한다. 상세 복구 방법과 범위: [최신 시즌 복구](SEASON_COMPANION_RECOVERY_2026-11-18.md).

- 최종 PC/모바일 전체 흐름 20/20 통과. 최신 시즌 자료가 정상 로딩돼 현재 선수의 관측 픽에 시즌 기록 확인이 표시되는 정상 경로 2/2도 별도 통과했다. 검증한 기능·집계·문서만 로컬 커밋으로 보관하며 제품 배포는 하지 않는다.


## 2026-11-18 · Claude 구현 / Codex 검증으로 역할 정비

- 사용자가 역할 분담을 지적했다. 최근 구현을 Codex가 직접 한 사실과 Codex 보조 에이전트를 Claude 실행으로 부를 수 없음을 명확히 정정했다.
- 로컬 Claude CLI 로그인 경로를 확인하고 Opus 5.5 medium으로 포지션 보존 작업을 시작했다. 구현 소유 파일과 금지 범위, 구버전/명시 배정/미배정 복원 기준을 지시서에 고정했다. Codex는 해당 파일을 동시 편집하지 않는다.
- 다음 순서와 관문: [다음 작업 목록](NEXT_WORK_QUEUE_2026-11-18.md). 실제 실행 완료·모델 응답·검증은 후속 기록을 따른다.

- 실제 Claude 세션 892d6eed-428d-4a73-919a-8d2aa05ca69d에서 `claude-opus-5-5` 응답 및 Edit 호출을 확인했다. 모델 지정만으로 실행을 추정하지 않았다. 기존 저장 파서는 v2/v3만 지원하므로 v1 수용은 기존 호환 요구가 아니라는 점을 Codex 검토에서 별도 확인한다.

- 작업 1 완료: Claude 구현과 재수정 뒤 Codex 독립 웹 265개·타입·lint·Pages 4개·PC/모바일 저장/복원·공유 회귀 14개 통과. 명시 배정/미배정은 새로고침과 파일 복원에 유지되고 관측 제안은 확정으로 저장하지 않는다. 공개 배포 없음.


## 2026-11-18 · Claude 구현 연습 보관함 및 Codex 독립 검증

- 작업 1 검증 뒤 같은 Claude Opus 5.5 medium 세션에 작업 2(이름 붙인 연습 보관함)를 맡겼다. 결과 로그 모델 확인/is_error=false. Codex는 구현 소유 파일을 동시 수정하지 않고 별도 재현 검사와 검토를 작성했다.
- 기본 접힌 보관함에서 최대 5개·50자 이름·저장/열기/삭제를 제공한다. 별도 IndexedDB라 기존 자동 이어하기와 구단 저장을 건드리지 않는다. v4 명시 배정/미배정을 저장하지만 가상 선수/감코/시즌 라인업은 포함하지 않는다.
- Codex 실제 브라우저 지연 읽기 재현은 최초 실패했다(새로 올린 챔피언이 늦은 복원으로 덮어써짐). 구현을 Claude에 재수정시켜 board/lock revision gate를 추가했다. 같은 Codex 재현 검사에서 PC/모바일 통과했다.
- 실제 두 탭이 5번째 저장 자리를 동시에 차지하는 경우도 5개 제한과 기존 4개/현재 밴픽 보존을 확인했다. 단위 대역만으로 native IndexedDB 동시성 통과를 주장하지 않았다.
- 독립 전체 웹 272개·타입·Pages 4개, 보관함 PC/모바일 12개 통과. lint에서 접근성 오류를 발견해 Claude가 규칙 우회 없이 수정했고 Codex lint/타입 및 관련 키보드·focus·복원/삭제 2개를 다시 검사해 통과했다.
- 이전 단계의 전체 Python 386개는 이번 UI 변경 뒤 다시 실행하지 않았으며 이번 검사의 수치로 섞지 않는다. main 머지·배포 없음. [독립 검토](CODEX_PRACTICE_LIBRARY_REVIEW_2026-11-18.md).

## 2026-11-19 · 가정 실험 비교 독립 검증 완료

Claude Opus 5.5 medium으로 같은 고정 입력·재현 번호의 두 실행 비교를 구현하고 Codex가 모델 재호출 결함을 직접 재현했다. Claude 수정 뒤 계측 회귀는 명시 실행 2회만 확인했다. 웹321개·타입·lint·Pages4개, PC/모바일 새 조작2개 통과. 실제 선수/챔피언 효과나 승률 예측은 아니다. 제품 공개 보류 유지. [독립 검토](CODEX_EXPERIMENT_COMPARISON_REVIEW_2026-11-19.md).

일정 운영 수정은 제품과 별도 PR #127로 CI 통과 후 main 1cfbcf33에 통합했다. 실제 08:34 수집은 빈 일정 수용 후 Pages의 비어 있지 않음 검사에서 실패했다. 정상 빈 일정도 스키마·원본 복사 일치를 검증하고, 빌드 전 요청 원장 보존/복원과 쿨다운 무배포를 추가했다. 분리 운영 브랜치 독립 Python594개·ruff·Pages5개 및 가상 빈 일정 빌드5개 통과. 실제 GitHub 읽기 전용 복원으로 08:35:22 KST 보수적 상한을 확인했다. 새 소스 요청은 14:35:22 이전 금지다. 서버 artifact 왕복·공개 신선도 회복은 실제 후속 결과 확인 전 미완료다.

### 09:03 KST 운영 후속

PR #127 서버 실행44425299926은 쿨다운 성공·제공처 요청0·빌드/배포 생략·원장 artifact 보존을 확인했다. 실제 artifact를 다시 내려받아 운영 복원도 성공했다. 공개 일정 신선도와 issue120 회복은 아직 미완료이며 14:45 한 번 후속 점검을 등록했다(당시 허용 하한14:35:22, 최신 상태 재확인 필수). 기존10:45 역사자료 예약은 유지한다. 루트 제품 브랜치에 운영 변경을 합친 뒤 Python595개·ruff119파일·Pages5개 통과. 제품 비교는 ef420922, 운영 로컬 적용은0707cfdb에 보관했다. 제품 푸시·공개 없음.

## 2026-11-19 · 병렬 작업 실행 및 검증

사용자 요청으로 Claude Opus5.5 medium 세 작업을 파일소유별로 분리했다. A자동선택전체이력, B친구방파일영속성은 초안작성후5시간한도(09:50초기화)로종료됐다. C오프라인시뮬레이션feature가용성감사는정상종료. 한도재호출/유료크레딧/모델전환으로우회하지않았다. 기존 A/B세션수정·통합은09:55한번예약(automation-4), 기존10:45역사자료와14:45일정후속유지.

- C독립검사: 새12개 및 전체Python607개통과. ruff2파일통과(부모가공백format1곳만정리). 실제2022수용11804/2026수용8581이기존수용감사와일치,2015/2020/2021미수집. 과거경기시점의실제수집재현가능은false이며24h공개가정과구분. 결과/동일경기KDA·gold·damage등은경기전feature로사용금지. 실제선수효과/승률모델아님.
- A/B관련단위+기존회귀51개통과, lint/Pages5개통과. 그러나 전체타입체크는 Bunknown narrowing오류로실패했다. 신규단위는아직package일반검사목록에통합전.
- Codex일반사용자3세트→역할→이름저장→새로열기→복원 PC/모바일2개통과. 자동이력기본보기2개통과. 진영전환검사2개는turn3후내진영RED가다음사용자turn4인데자동완료를기대하는테스트오류로실패, 제품규칙을바꾸지않고수정할것.
- 친구방 실제HTTP서버종료/재생성에서기존권한/revision/요청멱등성복원은통과(별도프로세스재시작검사는아님). 처음루트cwd실행은상세없는childfail였고동일파일web cwd재검사및51개합동검사통과, 최초원인은미확인.
- Codex반례는민감한방파일의dist-pages/dist-room-pages/.next와parentjunction공개경로미차단을재현했다. 회귀를보존하고수정전출시/완료표시하지않는다. 단일writer·평문서버전용파일은운영다중노드/암호화완료가아니다.
- 룬/아이템은공식문서를재조회하고정적카탈로그/실제구매관측/사용자계획을나눈연결계약을정리했다. registry·source작업은변경하지않았다. 한국어사람검사는과제/기록표만준비했으며외부연락/공유는없다.
- 별도Codex조사에이전트Kepler가스토브리그12항목을정리했다. 원문직검과플랫폼미러를나누고,원문효력일·stableID미검증항목의production채택을금지했다. 너구리실제복귀미확인. 기존관측소속과별도event층설계만작성.

제품코드A/B초안은미완료작업트리로보존,검증된C감사도구와문서만별도커밋한다. 제품push/배포/신규원본다운로드없음. 근거: PARALLEL_DELIVERY_PLAN_2026-11-19.md, PARALLEL_REVIEW_HANDOFF_2026-11-19.md, outputs/parallel-python-review-20261119.log, outputs/parallel-related-review-20261119.log, outputs/parallel-core-browser-review-20261119.log, outputs/room-path-expanded-review-20261119.log.

## 2026-11-19 · 10:20 실제 재개 및 구현 우선 전환

09:55 예약 등록 뒤 실제 Claude 작업이 실행되지 않았음을 사용자 상태 질문 때 확인했다. 10:20 기존 A/B 세션을 실제 재개했고 정상 완료·파일 수정을 확인했다. 중복 방지를 위해 automation-4만 비활성화했으며 작업/10:45·14:45 후속은 유지했다. 실행되지 않은 이유는 미확인이다.

자동 선택 현재 세트 전체 복기와 명시 opt-in 친구 방 파일 복원을 통합했다. 독립 반례(공개 빌드 경로, junction, 사용자 지정 root의 ..cache 하위 경로), 타입 오류, 잘못된 진영 테스트 기대를 수정했다. 마지막 기존 검사 묶음은 웹341·타입/lint·Pages5·PC/모바일6 통과. localhost EACCES 첫 실패는 환경 제한으로 정상 권한에서 재검사했다. [상세](PARALLEL_IMPLEMENTATION_CHECKPOINT_2026-11-19.md).

사용자는 구현 속도를 높이고 검증을 필요한 시점에 묶으라고 지시했다. IMPLEMENTATION_CADENCE_2026-11-19.md로 진행 방식을 바꿨다. 현재 새 Claude 작업은 여러 시드 가정 A/B 비교와 밴픽 결과 PNG 저장이며 파일 소유를 분리했다. 새 기능은 미완료이며 아직 실제 선수/챔피언 효과를 계산하지 않는다. 추가 전수 검사·제품 공개는 하지 않는다.

## 2026-11-19 · 빠른 구현 묶음 추가

여러 시드 가정 A/B 비교와 밴픽 결과 PNG 다운로드를 구현했다. 새 핵심11개·타입 통과. 정규식 실제 줄 구분자 문법 오류와 React ref 사용 규칙을 바로 수정했고 변경 파일 lint만 확인했다. 전체 npm/Pages/브라우저는 반복하지 않고 다음 통합으로 미뤘다. 실제 선수효과·승률·폰 저장 확인은 미완료로 유지한다. 범위와 근거는 FAST_FEATURE_IMPLEMENTATION_2026-11-19.md. 제품 배포 없음.

## 2026-11-19 · 사용 한도 기반 자동 진행

사용자 명시 요청으로 기존재개예약을매시5분점검으로갱신했다. 표시된실제초기화시각이있을때만5분뒤한번재개를예약하고,불명확하면반복조회/호출하지않는다. 실시간두서비스잔여토큰은조회할수없으며CLI실행사용기록을계정잔량으로오해하지않는다. 예약성공과실제작업실행을구분한다. AUTONOMOUS_USAGE_POLICY_2026-11-19.md 참조.

연습보관함+현재선수로스터함께보관작업을실제Claude Opus5.5 medium CLI로시작했다(exec90731). 원래파일호환·동시복원/데이터유실방지를핵심관문으로하고역사시즌선수는이번통합저장미지원안내를유지한다. 상태file의소유/lease와실제결과를대조해중복실행을막는다. 아직미완료다.

## 2026-11-19 · 나뉜 구현·운영 작업 결과

Claude의연습+현재선수로스터함께보관은cc08e643에로컬커밋했다.핵심10개·타입·변경파일lint·실제PC저장/구성변경/복원1개통과.역사시즌선수는구단저장과분리하며미지원범위를명시한다.초기한검사실패는대역의낡은Map참조였고제품검사결함으로부르지않는다.전체회귀반복/제품배포없음.

Codex는서버역사자료수집을병행했다.run44439827394가2015원본16,098,660바이트를확보했고암호화artifact14490956293에보존했다.제품/피드/Pages미게시,개발PCraw다운로드없음.자료확보와연도수용검증은구분한다.수용감사용운영PR128은main에통합했고첫서버감사는기존ZIP에진단파일도포함된것을예상하지못해거부했다.정해진작은3JSONsidecar만허용하는PR129로수정,핵심계약3개통과.수용결과확인전2015선수카드완성이라고하지않는다.

공유24h예산을쓴2015수집때문에현재시즌갱신도지연될수있다.다음2020/2021수집전에최신시즌신선도와원장을함께확인한다.다음새공급자요청하한은11/20 10:50:43KST이후최신상태로재판단.10:45일회성예약은수동인수완료로중복방지비활성화,전체개발/14:45일정후속유지.


## 2026-11-19 11:07 KST · Codex 독립 작업 완료

운영 PR129 검사 통과·머지 후 cached 감사44441924429 성공. 2015년 1,608경기 수용/207제외, 무결성문제0. 공급자 추가요청·제품배포 없음. HISTORY_2015_ACQUISITION_2026-11-19.md 참조. 현재선수 함께저장 cc08e643 완료를 자동작업 상태에 반영해 중복실행을 막았다. 다음 자료작업은 기존 서버보관본의 선수별 파생계약 확인이며 새 연도 수집은 공유24h예산과 현재시즌 신선도 확인 후다.


## 다음 구현 착수: 시즌 선수와 연습 함께 보관

사용자 다음작업 지시로 CLAUDE_SEASON_PRACTICE_TASK_2026-11-19.md를 Claude Opus5.5 medium에 전달했다. 실제 CLI session77147 진행중, 결과 outputs/claude-season-practice-20261119-result.json. 기존 현재선수 보관 호환과 시즌 카탈로그 확인을 재사용한다. 완료 전 지원으로 표시하지 않는다. Codex 검토 초점은 비동기 카탈로그 확인 전 draft를 교체하지 않는 것, 두 팀 간 현재/시즌 중복 거부, 취소/팀변경 시 늦은 적용 차단이다. 추가 수집·제품배포 없음.


## 시즌 선수 함께 보관: 로컬 구현 및 핵심 확인

시즌 참조를 포함하는 보관·검증 후 일괄복원 경로를 연결했다. 기존 plain draft/현재선수 bundle 읽기 호환 유지. 핵심 저장 검사 15개 통과, 특수 팀키 결함 재현·수정 포함. 카탈로그 불일치/누락/중복은 거부. 브라우저 비동기 복원 경합·전체 회귀는 통합 시점에 남긴다. 실제 선수 능력·승률 모델이 아니며 제품 배포/추가 자료수집 없음. CLAUDE_SEASON_PRACTICE_RESULT_2026-11-19.md 참조.


## 실제 화면 핵심 확인 완료

Codex가 desktop Chrome에서 2022 Nuguri 선택 → 밴픽과 함께 저장 → 시즌선수 해제/새 밴 → 저장본 일괄복원 → 카탈로그 응답 지연 중 취소를 한 흐름으로 검증했고 1개 통과했다. 취소 후 새 밴픽과 빈 시즌 슬롯 유지 확인. 첫 검사는 취소 안내를 status로 찾은 테스트 오류로 실패했으며 실제 alert 안내를 확인해 선택자를 고쳤다. 제품 결함으로 기록하지 않는다. 시즌 안내의 구단 저장 전용 문구도 새 연습 보관 지원에 맞췄다. 모바일/팀변경 경합/전체 회귀는 아직 미검증. 공개배포 없음.


## 자동 후속 · 모바일 핵심 확인 및 결과 이미지 포지션

시즌선수 저장/복원/지연응답중 취소를 mobile-width Chrome에서도 1개 통과했다(실제 휴대전화가 아닌 모바일 폭 에뮬레이션). 다음 Claude 작업은 결과 PNG에 사용자가 명시배정한 포지션을 표시하는 작은 연결이다. 지시 CLAUDE_RESULT_POSITION_IMAGE_TASK_2026-11-19.md, 결과 outputs/claude-result-position-image-20261119-result.json. 이미 관측된 역할을 명시배정으로 표시하거나 승률을 추가하지 않는다. 현재 CLI25291 진행중; 완료는 결과로 확인한다. 제품배포 없음.


## Codex 통합 확인 완료

Claude 정상완료 세션4fbcadaa-d015-4881-90ec-d7719747abad, is_error=false. PNG에 현재 명시배정 포지션을 연결했다. 관련 단위9개·타입·변경lint·Pages빌드 통과. 실제 desktop Chrome에서 밴픽20턴 → 서포터명시배정 → PNG다운로드를 확인했으며 PNG바이너리서명/1080폭/캔버스역할문자열/미배정/예측아님 표시 및 실제 이미지 눈검사까지 확인했다(브라우저1개 통과). Android/iOS 실기기 다운로드 확인은 아니다. 시즌 보관함 모바일폭 핵심1개도 통과했다. 전체 회귀는 반복하지 않았다. 로컬만 반영, 푸시·배포 없음.


## 중단 없는 후속 실행: 가정 비교 UX

여러시드 화면의 명시실행/쌍수제한/새B 후 stale 표시를 실제PC에서 확인했다. 이어 Claude세션 eed9010e-d402-40e2-8677-d2750e7e89c3(정상완료)가 쉬운글요약복사를 구현했다. Codex가 effect내동기setState lint실패를 제거하고 commit단계 토큰무효화/useLayoutEffect로 정리했다. 핵심11개·빌드·변경lint 통과, 실제PC에서 복사거부시 수동textarea와 새B시복사차단까지1개통과. 이전 시험실패는 innerText/textContent와 버튼정확명 테스트선택자 차이였으며 수정했다. 신규테스트 package등록. 제품배포없음. 이제 최근 여러 저장형식 연결이 모였으므로 웹통합검사를 한 번 실행한다.

통합 검사 결과: 최신 기능을 포함한 npm test 369/369 통과. 로그 outputs/web-integration-20261119.log. 타입/변경lint와 가정비교 실화면1개 통과는 별도 기록이며 실제효용/승률 입증이 아니다. 다음 구현은 연습 보관함 이름변경으로 기존 저장분을 삭제·재생성하지 않고 관리하는 작은 흐름이다.


## 병렬 후속: 과거 연도 후보 ID 탐색 준비

기존 season-card 생성기의 후보 선수ID 탐색은2022에고정돼있었다. Codex가 --candidate-season 반복옵션으로 보관된2014~2026연도를 명시 선택하도록 확장했다. 기본값2022/기존ID합집합/관측집계빌더/정책·해시검증경로는 유지한다. 지정연도와원본행의year가일치한안정ID만후보로사용하며이름연결없음. 관련12개·ruff통과. 원본다운로드/서버실행/2015카탈로그생성/공개반영은아직하지않았다. 기존24h요청제약유지.


## Codex 이름변경 통합 확인

관련21개 중 첫20개통과/마지막60ms abort시험이JSON검증보다먼저timeout돼실패했다. 테스트 timeout을1초/의도지연1.5초로분리한뒤신규6개모두통과. 제품timeout상수변경없음. JSX Escape핸들러를form에서input으로옮겨접근성lint통과. 타입통과,실제PC Enter적용/Escape취소/현재밴픽유지1개통과. 신규테스트등록. 전체369수치는이름변경직전통합이며이번변경후전체재실행은하지않았다.


## 다음 작업 연속 실행: 서버 보관본 카드 사전생성

제품이름변경edc10a0b와연도선택6907420b후멈추지않고운영전용worktree outputs/hosted-history-integration의feat/cached-season-cards-20261119에서Claude CLI9033을실행중. 기존cached감사workflow에defaultfalse선택형카드생성만추가한다. 결과 outputs/claude-cached-cards-20261119-result.json. 공급자추가요청/공개갱신/제품push없음. 실제서버생성은구현검토/CI후판단한다. automation4는완료마다다음준비작업을같은실행에서계속하도록갱신했고알림은실패시에만설정했다.


## 서버 파생 카드 실제 생성 및 보존 병합 검토

운영PR130은4개CI통과후머지, 실행44450983596에서추가공급자요청없이성공했다. 파생파일884,232바이트/422카드(2015 140,2026 282). 원본대신이집계파생본만로컬로받았다. 서버보관본에2022가없어이파일로기존카탈로그를통째교체하면2022기록이사라진다. 그래서기존1,184카드와출처를보존하고2015카드140개와해당출처만추가한검토본1,324카드를outputs/season-cards-2015-merged-preview.json에만만들었다. 기존카드내용불변및실제웹파서/해시검증통과. 아직web/public반영없음.

2015관측: MaRin TOP114/Faker MID77/Bengi JUNGLE97/Bang BOTTOM114/Wolf SUPPORT102. 정확한source/player ID를보존한관측기록이며강함/완전시즌/실전승률이아니다. 새자료때옛연습카탈로그가없어지는문제를피하려고Claude CLI74565에서동일사이트불변버전fallback을구현중이다. 결과outputs/claude-catalog-version-20261119-result.json. 기대id/cutoff정확일치검증은완화하지않는다. 제품배포없음.


## 자료 버전 복원 Codex 확인

기대 catalog_id/cutoff를정확검증하는동일사이트보존본fallback구현. 핵심15개/타입통과. 실제PC에서현재카탈로그만다른유효버전으로응답시켜보존본HTTP200을거쳐기존연습복원·취소유지1개통과. 첫실패는prepare-public.ts허용목록에보존파일이없어발생했고검토된기존집계카탈로그1개만명시추가해수정했다. raw나폴더통째공개없음. 보존JSON은기존공개카탈로그와바이트동일. 병합2015검토본은아직현재카탈로그로채택하지않음; 구단저장호환을추가확인한다.


## 2015년 카드 로컬 연결 완료

구단구버전참조는보존본해시검증후선택카드전체내용이현자료와완전히같은경우에만runtime ref를맞춘다. 저장club원본id/revision/시각/refs는수정하지않는다. 내용변경시거부. 관련27개와카탈로그통합관련26개통과. 실제PC에서예전카탈로그로너구리구단저장→현재확장카탈로그로재접속→보존본확인→기존구단복원/저장원본불변→2015 MaRin선택114경기표시1개통과. 변경컨텍스트에서늦은응답이적용되지않도록layout단계abort로보강했다. 타입/변경lint통과.

로컬현재카탈로그는2015·2022·2026총1,324카드로연결했다. 기존1,184카드는내용을그대로보존하고2015 140개만추가했다. 기존/새카탈로그2개는해시별보존파일로명시허용목록에추가한다. 제품push/공개배포없음. 실제선수효과/승률계산에과거선수를연결한것은아니다.


## 팀 구성 단축 적용 확인

Claude 결과 후 Codex 신규7개·타입·변경lint확인. 실제PC의기존구단호환흐름에2015SKT선택→BLUE에5명한번배정→동일5명RED적용시전체거부/양팀구성불변까지추가해1개통과. 공식선발이아닌관측역할별최다출전구성이고동률/미관측/중복은수동선택대상이다. 다음작업은핵심반복흐름을유지하며이전저장·모바일연결과지원범위를점검한다. 제품배포없음.


## 과거 선수 밴픽 관측 연결 확인

Codex 관련16개·타입·변경lint·실제PC1개통과. 현재판마오카이밴후2015MaRin을선택하면마오카이30회(이번판밴),럼블28회(이번밴픽미사용)표시및남은관측에서마오카이제외를확인했다. 읽기전용이며AI점수/선택/승률/가정엔진입력불변. 캡처outputs/marin-2015-pool-20261119.png보존. 팀preset모바일폭1개도통과.


## 지원 범위 및 2015 통합 관문 확인

과거시즌선수로입력이바뀌면명확한미지원사유/선수구성확인탭이동을표시하고부모의이전readyInput도실험에전달하지않는다. 현재선수로복원하면원래준비검사를거쳐복구된다. 실제PC 현재준비완료→2015MaRin→실행/입력고정차단→선수구성보존확인→현재선수복원→실행가능1개통과. 타입/변경lint통과.

이번저장·카탈로그·2015연결통합npm test409/409통과. 첫통합의실패는예전연간자료없음문구를고정한검사1개(부모그룹포함fail2)였고실제연간근거제공안내에맞춰검사문구를갱신한뒤재실행했다. 로그outputs/web-history-integration-fixed-20261119.log. 예측효용증명이아니다. 다음Claude CLI76094는팀ID/공개지연을지키는최소경기결과기준선을오프라인연구도구로구현중이며아직실제성능실험미실행. 웹모델에자동연결하지않는다. 제품배포없음.


## 실제 경기 기준선 연구 실행

팀ID/결과만쓰는고정0.5/블루비율/Elo기준선을2026보관본fcd2실제해시·수집시각으로878평가경기에실행. 워밍업1578,24h공개지연은가정이다. 전체EloBrier0.235459vs0.25이나LCK0.262017/EWC0.255188로단순기준보다나쁘다. 앱승률/선수효과로출시하지않는다. 합성/실어댑터13개·ruff통과. 먼저선택한최신로컬파일76b7은2022자료여서평가0건이었고실성과로사용하지않았다. MATCH_BASELINE_RESEARCH_2026-11-19.md에재현범위/표본/성능/한계기록.


## 연속 진행 · 독립 검토 실제 결함 및 운영 회복

Codex독립agent Russell의검토는R1:늦은수동카탈로그요청이보관함복원카탈로그를덮어쓰는P2를재현했다. Claude가layout무효화/최신props확인으로수정,실제Chrome수정전실패/수정후취소+참조보존통과. 단위11개/타입/변경lint/Pages계약5개통과.

Codex는친구방private경로에서.site-public/static-site누락을재현해차단했다. 관련17개통과(기본sandbox의junction EPERM은권한환경과구분해일반권한으로확인). DRAFT_ROOM_STATE_FILE현재미설정이며현재비밀유출을확인한것은아니다. 실제staging에과거site-*.tgz3개가남아있어build가부속파일까지복사할수있는문제를확인하고매빌드fresh자식dir에명시허용파일만복사하게수정했다. 기존아카이브/사용자파일은삭제하지않는다. 신규격리검사1개및실제dist-pages의tgz0개확인.

14:45예약의실제실행이확인되지않아15:40경요청원장상한을검증하고main공식일정run44474023178을수동인수했다. 원인추정은하지않는다. source실제취득2026-11-19T06:41:53.272333Z/정상빈일정0건/기존Pages게시성공. 공개7산출물독립읽기검사HEALTHY/실패0으로회복을확인한뒤issue120을닫았다. 감시·메일·cron을끄지않았다. 중복방지automation3만PAUSED. 최신실제요청06:41:52.488389Z,보수적다음요청하한11/19 21:41:53.272333KST이며실제최신원장을다시확인해야한다. 제품feature브랜치배포는없다.


## 최신 통합 확인

저장 경합·게시 staging 격리·친구방 공개경로 차단·세트 글공유를 포함한 웹429개통과. 타입/변경lint통과, 실제카탈로그경합 수정전실패/수정후보존1개, 실제피어리스3세트완료/글공유/전환시옛표시해제1개통과. 신규공유검사의실제U+2028/2029가포함된정규식구문오류는코드포인트검사로수정했다. 세부현재상태는 IMPLEMENTATION_CHECKPOINT_2026-11-19.md에모았다. 공개제품기능배포없음.


## 선수 수치 관측 점검 및 다음 구현

로컬 fcd2 2026 보관본을 다시 요청하지 않고 검사했다. 수용 9,262경기/92,620선수행 중
92,000행은 선수 식별 가능, 620행은 선수 ID 공백이다. 완전 식별·KDA 경기 8,874개,
15분 차이 완전 경기 8,861개. 신규 Python 40개와 ruff 통과. 기존 어댑터의 팀 ID 일치
거부를 확인해 중복 검사 추가는 하지 않았다. 수치 단위는 미정규화이며 선수 능력·실제 승률을
출시한 것이 아니다. 상세는 PERFORMANCE_COVERAGE_2026-11-19.md.

로컬 커밋 442fe423. 웹 통합 429 통과는 이전 a9202eb2 시점이며 이후 구현 형식만 검사하던
중복 assertion 하나를 제거했다. 웹 전체를 다시 실행했다고 주장하지 않는다.
다음 Claude 작업은 경기 이전 선수 기록 순수 추출기이며, 현재 경기/미래 통계를 제외하고
24시간 공개 지연 가정과 패치·역할·선수 ID를 분리한다. 모델 학습·제품 배포는 없다.


## 자동 선택 복기 글 공유

현재 세트의 자동 확정 기록을 그대로 한국어 일반 글로 복사한다. 실제 선택·직전 근거·대안은
저장된 메모리 기록만 읽고 재추천하지 않는다. 서로 다른 조건·손상·설명 불일치는 전체 거부한다.
복사 차단 시 선택 가능한 글을 표시하며, 되돌리기·컨텍스트 변경 뒤 오래된 글/완료 상태를 숨긴다.
관련12개/타입/변경lint/Pages5개, 실제PC4개·모바일폭2개 통과. 캡처를 보고44px버튼과 복사영역
가독성을 보완한 뒤 모바일2개를 다시 확인했다. 최신 전체웹436개 통과(첫sandbox 환경실패 후
일반권한 재확인). 세부 SOLO_HISTORY_TEXT_2026-11-19.md. 제품 push/배포 없음.


## 가정 실험 사건 이동

접힌 사건 이동에서 이전/다음 사건·결과까지 바로 확인한다. 기존 고정 실행을 읽고
PAUSE→SEEK만 보내며 모델을 다시 계산하지 않는다. 관련21개·타입·변경lint·Pages빌드,
실제PC/모바일폭2개에서 정지·앞뒤·결과·변경입력과고정결과분리·44px·넘침없음을 확인했다.
최신 전체웹436 통과는 직전 복기공유 통합이며 이번 범위로 전체를 반복하지 않았다.


## 시즌 비교 및 실행기 통합 완료

시즌 비교의 구현과 후속 문구·실행기 수정은 Claude가 맡았고 Codex가 검증했다.
관련23개·타입·변경lint·실제PC/모바일2개·문구 수정후 모바일1개 통과.
실행기6개와독립live-handle 자식트리종료검증통과. 실제 npm test457개통과(로그
outputs/web-season-comparison-runner-integration-20261119.log). 무제한 최초검사의
종료되지않는worker원인은미확인이지만멈춤시실패로끝내는실행기동작은확인했다.
전체기간수집/선수능력/승률입증/제품push·배포는없음.


## 완료 가정 실험의 일반 글 공유

Claude 구현·수정, Codex 관련28개/타입/lint/Pages빌드/실제PC·모바일4개 통과.
실행당시고정시드·가정·모델상태만복사하고재계산하지않는다. 종료전차단·되감기·새실행·늦은
복사응답을확인했다. 최신전체457은직전커밋시점이며이번범위전체검사는아직반복하지않았다.
별도검토Fermat가 반환 로스터 비교객체를 통한 A변경 반례1개를 재현했다.
해당회귀는현재실패하며다음우선수정이다. 실제화면에서객체를수정하는경로는미확인이다.


## 고정 기준 A 참조 경계 수정

독립 검토가 반환diff의로스터객체를수정하면A도바뀌는반례를확인했고, 부모도1fail재현했다.
Claude는로스터/선택/팀비교반환및export기준배열을복사해분리했다. 기존API/파일형식/원본입력
동결없이호환성을유지한다. 변경하지않은독립회귀통과·관련48개·타입/lint/Pages빌드·실제전체466개,
기준A/B·v3/v1재현·진영교환·가정실험PC/모바일6개통과. 실제화면의객체변조사용경로는미확인이다.
제품구현/수정은Claude, Codex는검증·통합. 제품원격게시없음.


## 처음 이용자의 명시 예시 입력

Claude가선택된현재팀·10명로스터를그대로두고작성자예시밴픽/역할을빈첫세트에만명시적용하는
경로를구현했다. 기존readiness를재검사하며모델자동실행/작업덮어쓰기/과거선수가드우회가없다.
신규8개·타입/lint/Pages5·전체474개·PC/모바일8개및직접실행→종료추가2개통과.
실제경기/메타/능력추천이아닌한개의체험구성이고현재관측로스터가불완전하면사용하지않는다.
제품원격게시없음. 다음은기존동일집합기준선연구의코드/실제자료검증이며선수효과출시가아니다.


## 동일 평가 집합의 기준선

Claude의 지원 집합 연결/기준선 분할 연구 도구를 Codex가 관련37개와 실제 fcd2로 확인했다.
지원 집계는 이전 보관 보고서와 정확히 같다. 전체878=충족256+미충족622이며, 전체 시간순
업데이트를 유지한 Elo Brier는 각각0.235459/0.248682/0.230017이었다. 표본을 바꾸는 것만으로
점수가 달라지므로 이후 선수모델은 같은 집합의 기준선과 비교해야 한다. 새 학습·배포가 아니다.

## 가정 입력 도움말 — 역할 분담 유지

Claude가 라인·운영·한타의 추상 모델 영향 설명과 접근성 연결을 구현했다. Codex는 제품 소스를
수정하지 않고 독립 브라우저 검증을 추가했다. 관련32개·타입·변경 lint·Pages 빌드·PC/모바일2개 통과.
오류 입력에도 도움말 연결이 유지되고 정상 복구 후 오류 연결만 제거됨을 실제 브라우저로 확인했다.
전체474 통과는 이전 통합 검사이며 이번에 전체를 재실행한 것은 아니다.
상세 ASSUMPTION_INPUT_HELP_2026-11-19.md. 로컬 통합만 진행, 원격 게시 없음.

## 단일 A/B 비교 글 공유

Claude가 고정된 A와 B의 가정·조건·모델 결과 차이를 한국어 글로 복사하는 기능을 구현했다.
표시명이 겹치는 팀도 원본 팀 기준으로 대응하며 텍스트에는 팀1/팀2로 구분한다. 비교가 거부되거나
종료 전이면 복사하지 않는다. 자동 복사 실패는 직접 선택 글로 대체한다. Codex가 제품 수정 대신
독립 E2E로 늦은 응답·기준 교체·되감기·새 실행을 확인했다. 관련28개·타입/lint·Pages5·PC/모바일4 통과.
첫 전체484중 방 재시작 프로세스1개가 이유 없이 실패했고, 단독1개와 변경 없는 전체 재실행484개는 통과했다.
원인은 미확인으로 보존한다. 상세 EXPERIMENT_COMPARISON_TEXT_2026-11-19.md. 제품 게시 없음.

## 15분 지표 관계 진단

Claude의 신규 로컬 진단을 관련80개·Python 전체751개·ruff로 검증했다. 같은 fcd2 원본9,262경기에서
25관계/경기 총231,550슬롯을 집계했다. 계산가능221,525개는 모두 산술가설과 일치했고,
의존값누락325·선수식별부족9,700개는 분리됐다. 이전 수치 점검의 식별/누락 집계와 일치한다.
서로 관련된 여러 지표 검사를 독립 경기 표본으로 세지 않는다. 단위의 공식 정의·선수효과·예측력
증명은 여전히 남아 있다. 기존 모델/지원판정/웹은 변경하지 않았다. 상세 LANE_STAT_CONSISTENCY_2026-11-19.md.

## 동일 맥락 지표 위치 연구

Claude가 golddiffat15를 같은리그·역할·정확패치의 이전기록과만 비교하는 순수helper를 구현했다.
각참조선수는 동일가중 평균1개이며 미래선수는 후보수에도영향없다. Codex독립2개 포함 관련83개 통과.
실제878경기8,780질의 중 기술비교가능2,422/본인부족5,733/참조부족625; 10명전원가능198경기였다.
기술위치를 실력·확률로 해석하지 않고 680미지원경기를 평균으로채우지않는다. 같은집합 기준선과
새 독립검증은 후속관문이다. 외부사전등록이아닌 로컬사양임을 Claude가설명수정했다.
원시 평균/개별 위치는 파일로내보내지않고 지원집계만검증했다. 제품연결·원격게시없음.
상세 PREGAME_METRIC_CONTEXT_2026-11-19.md.

## Claude 한도 인수인계

실제 Claude 세션 e335ca8a-a3b2-4e10-9b8a-68c4e9e9f146이 usage_limit_reached429로 종료했다.
표시된 초기화는2026-11-19 20:20 Asia/Seoul. 같은 세션재개를20:25KST에 기존automation-4로예약했고
도구성공응답과 저장된ACTIVE/20:25일일시각을확인했다. 실행성공은아직아니며 실제성공시15분점검으로복원한다.
신규ops/benchmark_metric_context_cohort.py만부분작성됐고 테스트/문서는아직없다. lint통과/format미통과,
실제CLI미실행. Codex는제품소스를대신수정하지않았고 유료/모델/계정우회없음.
인수인계 docs/CLAUDE_CONTEXT_COHORT_HANDOFF_2026-11-19.md. 미완료소스는미커밋으로보존한다.

## Claude 한도 대기 중 독립 검증

Codex가미완료모듈을수정하지않고독립검증을추가해관련11개통과및실제원본시험실행을완료했다.
전체878기준선은이전all과완전히같고 지원198/미지원680집계도이전연결검증과같았다.
지원198의Elo Brier0.251480은고정0.5의0.25보다나빴고 Blue Laplace는0.246299였다.
표본선택차이일뿐선수feature개선이아니다. 정식테스트/format/문서는아직Claude재개후남은작업이다.
코드해시·예비산출물·검증한계는 CONTEXT_COHORT_PRELIMINARY_REVIEW_2026-11-19.md.
한도초기화전Claude호출·우회없음, 20:25재개예약유지.

## 2026-11-20 동일 맥락 기준선 통합

사용자요청으로기존Claude세션을재개해 정식테스트·문서·format·부정확한'더엄격한집합'표현을완료했다.
Codex 관련84/전체Python798/ruff 및 최종원본CLI 재검증통과. 전체878·지원198·미지원680,
개별query8780중가능2422/본인부족5733/참조부족625가이전집계와같다. 전체기준선도이전all과완전히같다.
최종지원집합Elo Brier0.251480/Blue Laplace0.246299/고정0.5는0.25로 예비실행과동일.
자료집합변경을feature개선으로부르지않고새선수모델출시는하지않았다. 15분개발예약복원등록확인,
과거예약의실행성공과수동재개성공은구분한다. 상세 METRIC_CONTEXT_COHORT_2026-11-19.md.

## 실험 공유 범위 안내 정정 (2026-11-20)

Claude가단일실험과A/B안내의오래된'공유되지않는다'표현을정정했다. 실행원본/재생입력은
브라우저화면에만있고영속저장·링크공유되지않으며 완료요약글만복사할수있다는차이를명시했다.
배치패널에는모순문구가없어수정하지않았다. 동작·저장·조건·CSS·엔진 변경없음.
Codex관련36개·변경lint·diffcheck통과. 문구만변경했으므로전체웹/브라우저검사를반복하지않았다.
Claude세션8d95587c-ee4c-4284-9613-31096f40b96e completed/is_error=false, Codex제품소스수정없음.
작업목록최신안내도이미완료한작업이재실행되지않도록갱신했다. 제품원격게시없음.

## 가정값 전용 링크 로컬 구현 (2026-11-20)

클로드읽기검토제안을실제coreInput/hash코드와대조해'전체재현'이아닌'가정값만공유'로좁혀구현했다.
source의완료고정run 숫자/시드만별도#experiment링크로보내고 수신자는동일patch/두팀의입력준비후
직접적용·직접실행한다. 밴픽/로스터/선수/역할/근거/결과는링크에없고 기존draft링크는그대로다.
Claude구현·동일세션lintfixture수정, Codex관련26·타입/lint·Pages5·PC2/모바일2·전체웹495통과.
새브라우저왕복, MIN_VALUE, 기존run/A/로스터/주소보존, 늦은copy무효를독립검사했다.
모바일정상캡처와극소수stress캡처구분. 외부공개·배포없음. 상세 EXPERIMENT_INPUT_LINK_2026-11-20.md.

## 현재 재생시각까지의 자원 흐름 그래프

Claude가고정모델기록의0분~현재표시분자원을SVG와분별표로보는기본접힘기능을구현했다.
미래point·종료분·winner·미래y최대값을내보내지않고기존replayFrame만재사용한다. Codex관련23·
타입/lint/Pages5·PC/모바일확인. 실제40px클릭영역실패와범례grid충돌을발견해동일Claude에게돌렸고
각기능선택자만수정해최종PC/모바일2개통과했다. 전체웹507통과후최종범례CSS만손봐서빌드/브라우저재검증했다.
최종캡처 outputs/model-resource-history-mobile-20261120.png. 현재입력편집이기존graph를바꾸지않고
새run교체가0분부터시작하며보관A가유지됨을확인했다. 실전골드/승률아니며원격게시없음.
상세 EXPERIMENT_RESOURCE_HISTORY_2026-11-20.md.

## 같은 시각 A/B 자원 차이 흐름

Claude가같은팀의B실행모델자원-A실행모델자원을공통진행구간까지만보는그래프/분별표를구현했다.
기존비교gate와단일resourceHistory/표시view를재사용하고모델을재실행하지않는다. Codex관련33/
타입/lint/Pages5/PC3·모바일3/전체웹517통과. 실제42분vs33분fixture의0~33각분을원본A/B표로검산했다.
중간B/되감기/기준교체/해제/seed불일치에이전차트없고 NONE은0, 기존단일그래프도유지했다.
최종캡처 outputs/ab-resource-difference-mobile-20261120.png. 실전승률/선수효과아니며원격게시없음.
상세 EXPERIMENT_COMPARISON_HISTORY_2026-11-20.md.

## 기준 A 가정값 불러오기 (2026-11-20)
Claude가 A의 시드·두 팀 6개 가정값만 입력란으로 옮기는 명시 버튼을 구현했다.
현재 밴픽/로스터/역할/자료와 A가 정확히 일치할 때만 허용하며 자동 실행하지 않는다.
Codex 관련30·타입/lint·Pages5·PC/모바일4 통과. 재생 중 B와 기준 A/저장/주소가 유지되고,
역할 불일치 거부와 명시 새 실행의 A 결과 재현을 확인했다. 모바일 캡처 육안 확인 완료.
이번 전수 검사 재실행 없음(최신 전체웹517은 직전 체크포인트). 제품 원격 게시 없음.
상세 EXPERIMENT_BASELINE_INPUTS_2026-11-20.md.

### 검사 목록 오타 교차수정과 전수 재확인
동일 Claude가 검사 목록의 붙은 두 경로를 발견·수정했다. Codex는 파일 존재/유일성/형식 독립 회귀 검사를 추가했다.
새 결함 발견을 근거로 npm test를 다시 실행해 전체526/526 통과(99.22초), 변경 검사 lint 통과.
직접 지정한 관련30/브라우저4의 앞선 통과는 그대로 유효하다. 최신 전체웹은 이제526이다.
다음 기능 검토는 완료됐으나 새 구현은 시작하지 않았다. 제품 원격 게시 없음.

## 자동 선택 복기의 읽기 쉬운 TXT 저장 (2026-11-20)
Claude가 기존 검증된 복사 글 그대로를 명시 클릭으로 .txt 저장 요청하는 기능을 구현했다.
Codex 관련15·타입/lint·Pages5·PC/모바일8 검증 통과. 실제 파일=복사 글, 되돌리기 제거 반영,
다운로드 실패 후 복사/밴픽 유지, 늦은 클립보드 무효를 확인했다. 모바일 캡처 육안 확인.
기존SSR 한 버튼 기대값은 동일 Claude가 수정했다. Codex 제품 소스 수정 없음.
앱 자동저장/복원·파일schema·방·링크 변경 없음. 새로고침 후 이유 복원은 아직 미지원.
전체웹526은 직전검사이고 이번에는 관련범위만 검사했다. 원격게시/배포/수집 없음.
상세 SOLO_HISTORY_DOWNLOAD_2026-11-20.md.

## 복기 로컬 유지 설계와 검증 모듈 착수 (2026-11-20)
Claude 설계 결과를 실제 호출 경로와 대조했다. 자동저장 문자열은 보관함에서도 사용하므로 공유 시나리오 스키마를 확장하지 않고 별도 로컬 기록을 검토한다.
설계만 완료됐으며 복원 기능은 아직 미구현이다. 동일 보드의 구버전 탭 덮어쓰기는 해시만으로 자동/수동 진위를 증명할 수 없다는 제한을 남겼다.
후속1단계는 Claude가 손상/잘못된 맥락을 거르는 순수 codec과 단위 검사만 구현한다. 저장소/화면 연결은 후속 단계다.
현재 실행/결과는 outputs/autonomous-dev-state.json. 이번에 새 검사 통과를 주장하지 않는다.

## 복기 유지 1단계: 순수 검증 codec 완료 (2026-11-20)
Claude가64KiB/엄격필드/맥락·밴픽·SHA결합 검증과 동결 복사를 구현했다. Codex관련33통과,
동일Claude의lint수정후영향18/타입/lint통과. 현재피드검토가능메타가없어해당분기는명시적가상입력검사로구분했다.
독립실제자동선택왕복검사도통과했다. 저장/화면미연결이므로복원기능완료로표시하지않는다.
다음은기존저장기한·직렬쓰기와실패시보드보존을유지하는저장소단계다. 제품원격게시없음.
상세 SOLO_REVIEW_CODEC_2026-11-20.md. 과거전체웹526은이번재실행아님.

## 복기 유지 2단계 저장 검증과 Claude 한도 (2026-11-20)
Claude의원자쌍저장/구버전호출시복기삭제를검증했다. 독립검사에서request error와terminal abort사이큐가먼저진행되는결함을발견해같은Claude가수정했다.
관련24·타입/lint통과. 실제브라우저/화면미연결이며전체검사반복은안했다.
Claude실제5시간한도: resets7:40am Asia/Seoul. 호출중단,07:45KST후같은세션예약등록. 등록이실행성공은아니다.
인수인계 CLAUDE_SOLO_REVIEW_STORAGE_HANDOFF_2026-11-20.md. 데이터수집/원격게시없음.

## 초기화 전 독립 실제 브라우저 검증 (2026-11-20)
Claude 재호출 없이 완료된 저장 모듈을 실제 Chrome/native IndexedDB로 검사했다:1/1통과(5.61초).
원자저장·동일보드legacy복기삭제·쓰기순서·실제비동기요청오류후rollback/fallback·동기setup실패rollback과다음쓰기복구를확인했다.
용량부족/OS eviction은실제재현이아닌요청오류주입이며그한계를구분했다. 제품소스변경없음.
다음화면연결용독립PC/모바일spec과Claude소유작업지시를준비했다(화면미구현이라아직실행안함). 새검사lint통과.
한도초기화07:40/재개하한07:45KST 유지,재호출/유료우회없음.

## 복기 자동저장·새로고침 복원 화면 연결 완료 (2026-11-20)
Claude가현재로컬자동저장만복원하도록연결했다. 저장된설명은연습메모로표시하며자동상대는꺼지고마지막선택카드는복원하지않는다.
Codex관련41,동일Claude lint수정후영향12/타입/lint/빌드통과. PC/모바일8+동일보드보관함/공유경로4=12통과.
전체웹557/557(104.13초),Pages5통과. 실제두탭저장30회교차도메타혼합없음확인. 캡처육안확인.
복기사라짐/잘못된맥락표시를막지만브라우저저장소는진위증명이아니다. 실제기기/OS용량부족/라이브방진입과지연hash경합/파일가져오기노트경로는이번실브라우저검사범위밖.
한도실제복구성공후15분예약복원. Codex제품소스수정없고원격게시없음. 상세 SOLO_REVIEW_RESTORE_2026-11-20.md.

## 선수기록 고정 방향성 연구 결과 (2026-11-20)
규칙7686e064고정후새수집없이보관fcd2원본을검사했다. 지원198/878에서97일치92불일치9동점,반점일치율51.26%.
같은집합팀Elo55.56%/BlueLaplace56.06%보다낮아추가선수효과로채택하지않는다. 가정시뮬레이터/역대선수가드는유지.
기존코호트재실행은전체JSON필드가이전결과와같다. 관련55/ruff/전체Python840통과19.51초.
초기테스트준비값실패는같은Claude가수정했고규칙/임계값은결과에맞춰바꾸지않았다. 학습·제품변경·수집·배포없음.
상세 CONTEXT_SIGNAL_DIRECTION_2026-11-20.md.

## 복원 파일·초기화 경계 추가 확인
남겨둔 실제파일가져오기/초기화경로PC·모바일2개를확인했다. 시나리오파일에복기저장키가없고,
초기화/파일가져오기/재새로고침후개인복기가다시붙지않는다. 이전12와합쳐누적14,제품코드변경없음.
테스트추가뿐이므로전체검사반복없음. 라이브방+지연시작hash경합은아직실브라우저미확인.


## 2026-11-20 · 시작 설정 배포와 결과→준비 연결
- 팀 선택 후 시작하는 흐름에 진행 방식과 첫 선택 진영 설정을 추가했다. PR134/136은 각각 배포 SHA와 공개 PC·모바일 양 진영 검증을 확인했다. 최신 화면 배포는 PR136 / 7ad471cc5f88899faa5e6077e4289d256d0f5c5f / Pages44715499412, 공개 4개 조합 모두 통과했다.
- PR137은 진단 업로드 실패 때문에 24시간 요청 원장이 백업되지 않을 수 있는 단계 순서 문제를 보강했다. 기존 업로드 자료·목적지·수집 주기·엄격한 백업/공개 조건은 유지했다. 관련10개 검사·형식·YAML 파싱·원격 CI 통과 후5622a7e6에 병합했다. 화면 변경이 없어 Pages 경로 조건상 재배포 대상은 아니며 수집 작업을 추가 실행하지 않았다.
- 원본 제공처의 한도/HTML 응답 때문에 마지막 확인 원본은11월18일 그대로다. 이 문제는 해결 완료로 표시하지 않는다. 다음 원본 시도 가능 시각은11월21일18:48KST 이후이며, 그때 자동으로 복구된다는 뜻은 아니다.
- Claude가 완료 리포트에 기존 가정 시뮬레이션 입력 준비로 이동하는 버튼을 연결했다. 기존 A/B 역할 배정 이동과 같은 함수를 쓰며 밴픽/역할/선수/가정값을 바꾸거나 실험을 자동 실행하지 않는다. 독립 검사 결과와 배포 여부는 DRAFT_RESULT_SIMULATION_LINK_2026-11-20.md 및 실제 실행 증거로 구분한다.
- 기존 중간 배포 문서의 예약 중단/머지 제한은 당시 기록이다. 이후 사용자의 검증된 개선 자동 배포 승인이 적용된다. 별도 비공개 원본 메타데이터의 GitHub 아티팩트 반출 승인은 여전히 대기 중이며 관련 변경은 로컬에만 보존했다.

## 2026-11-23 · 테스트 의견 양식
- Claude가 한국어 테스트판 피드백 항목을 앱 안의 의견 양식으로 구현했다. 진입점은 화면 하단과 세트 종료 직후 두 곳이며 복사·.txt 저장으로 테스터가 직접 전달한다. 네트워크 전송·계측은 없고 보낼 주소는 미설정(null)이다.
- 작성 중인 답만 localStorage에 보관, 화면 상태 첨부는 미리보기와 끄기 제공, 연락처 형태 자동 지움.
- 단위9·전체웹647/647·typecheck·lint·새 브라우저6/6(PC/모바일) 통과. 기존 e2e 3개는 변경 전에도 실패(팀 선택 화면 이전 흐름 가정)함을 확인했고 이번에 고치지 않았다. 원격 배포 없음. 상세 TESTER_FEEDBACK_2026-11-23.md.

## 2026-11-23 · 자동 상대 정확도 1단계: 평가 기준 고정
- 사용자 지시로 정확도를 우선한다. 기존 평가는 경기 전 별도 원본이 있는 경기만 채점해 9~32경기에 그쳤다(9월 기록상 첫 세트 3,486개가 이 조건으로만 제외).
- 2026 시즌 원본 하나를 주 단위로 재생하는 평가(모의 24시간 지연, 같은 패치 근거)와 DEV/VALIDATION/봉인 HOLDOUT 기간, 기준선 2개, 경기 단위 bootstrap, 채택 규칙을 실제 실행 전에 문서로 고정했다.
- 준비기(Python)·평가기(Node)·수동 워크플로 추가. Python 검사5·Node 검사7 통과, 합성 보관본으로 준비기→평가기 전체 연결 확인. 실제 보관본 실행은 아직이며 점수 주장 없음.

## 2026-11-23 · 자동 상대 첫 측정 (주간 재생)
- 실제 보관본 실행 성공(run 45118873831). 채점 1,454경기, HOLDOUT 278 봉인 유지.
- VALIDATION top-3: 현재 규칙 16.7%, 단순 패치 빈도 20.1%(차이 −4.5~−2.1%p), 팀 우선픽 15.1%. 밴 15.0% vs 24.8%로 약하고 픽 18.5% vs 15.4%로 낫다.
- 다음은 밴 규칙 개선안. 상세 benchmarks/DRAFT_RULE_WALK_FORWARD_RESULT_2026-11-23.md. 두 차례 실행 중단은 원본 결함(알 수 없는 이름/중복 챔피언) 처리 순서 문제였고 PR142·143으로 고쳤다.

## 2026-11-23 · 2단계 밴 정책 채택
- 실행 전 고정한 두 후보 중 DEV 우세안 `PATCH_PRESENCE`(같은 패치 픽+밴 빈도)를 VALIDATION에서 확인: top-3 16.7%→21.6%(+4.0~+5.8%p), 밴 15.0%→24.8%, 픽 동일.
- 서비스 기본 밴 정책으로 바꾸고 근거 표시 `PATCH_PRESENCE`를 설명·복기·저장 검증에 추가. 피드에 빈도 자료가 생기기 전에는 이전 방식으로 동작. HOLDOUT 봉인 유지.

## 2026-11-23 · 3단계 픽 정책 채택
- 실행 전 고정한 두 후보 중 DEV 우세안 `TEAM_PLUS_PATCH_PRESENCE`(행동 팀 게임 비율 + 같은 패치 픽·밴 비율, 포지션 충족)를 VALIDATION에서 확인: 전체 top-3 21.6%→24.1%(+1.8~+3.1%p), 픽 18.5%→23.4%, 밴 동일, 불법·기권 0.
- 서비스 기본 픽 정책으로 변경. 시작 시점(16.7%) 대비 VALIDATION top-3 +7.4%p. 다음은 HOLDOUT 1회 개봉.

## 2026-11-23 · 최종안 HOLDOUT 개봉
- 최종안(밴 PATCH_PRESENCE + 픽 TEAM_PLUS_PATCH_PRESENCE)으로 봉인 278경기를 1회 개봉: top-3 27.5%, 패치 빈도 기준선 22.8%(+3.8~+5.8%p), 이전에 보지 않은 경기만 27.6%, 불법·기권 0.
- 이전 규칙과의 HOLDOUT 직접 비교는 하지 않았다. 이후 개선은 새 원본의 실제 시점 평가로 확인. 상세 benchmarks/DRAFT_RULE_HOLDOUT_RESULT_2026-11-23.md.

## 2026-11-23 · 로그인·서버 저장 1차: 다른 기기에서 이어하기
- 사용자 결정: Cloudflare(Workers+D1) 구성, 계정 없는 복구 코드부터. 구성안 ACCOUNT_AND_CLOUD_SAVE_PLAN_2026-11-23.md.
- `cloud/` 워커: 시나리오 JSON을 gzip으로 저장하고 10자 코드(코드 자체는 저장하지 않고 SHA-256만)로 조회·갱신·삭제. 30일 만료, 쓰기 시간당 30회/읽기 300회 제한, CORS 허용 출처만, 코드 충돌 재시도, 매일 만료 정리.
- 웹: 서버 주소(VITE_CLOUD_SAVE_URL)가 있을 때만 "다른 기기에서 이어하기" 표시. 불러온 글은 기존 파일 불러오기와 같은 검증을 거친다.
- 검사: 워커 9(실제 SQL을 SQLite로 실행), 클라이언트 5(실제 핸들러 왕복 포함), 로컬 서버+실제 브라우저 두 개로 모바일 저장→데스크톱 복원 확인. 배포는 Cloudflare 계정·토큰 등록 전까지 자동으로 건너뛴다.

## 2026-11-23 · 품질 점검 1차 (테스트 정비·화면 결함)
- 피드 갱신으로 `patch_presence`가 실리면서 새 밴·픽 규칙이 공개 사이트에서 동작한다(상대 밴 Vi·픽 Olaf, 근거 "같은 패치의 공개 픽·밴 빈도" 확인). 같은 이유로 실제 피드를 기록 기반 분기 검사에 쓰던 단위 검사 31개가 실패해 main CI도 깨진 상태였다. 해당 검사는 기록 기반(대체) 경로를 계속 검사하도록 `patch_presence`를 제외하고, 새 기본 경로는 실제 피드로 3세트 피어리스 합법성 검사를 추가했다. 웹 670/670.
- 화면: 챔피언 선택 칸이 44px로 눌려 이름이 전혀 보이지 않고 그림 아래가 잘리던 결함 수정. 포지션 안내 축약·첫 픽 이후 표시, "픽 대기", 경기 설정 펼침 표시, 밴 설명에서 픽 전용 문구 제거.
- 브라우저 검사: 팀 선택 단계 이전 흐름을 가정한 27개 파일 38곳을 공통 진입 도우미로 교체, 공유 링크 미리보기·결승 대응·복기 검사 수정.
- 남은 브라우저 검사 실패(변경 전 main에서도 동일): 이 환경에서 챔피언 이미지·한글 이름 차단(studio-polish, season-player-comparison/pool-context의 '마오카이'), 자료 갱신 후 문구·수치 기대값(publication/local-report-reliability, simulation-readiness/player-evidence, ab-player-evidence, player-pool), 연습 보관함 이름 입력 중복 라벨(draft-practice-library), studio-sidetabs 레일 위치, 친구 방(별도 서버 설정 필요), solo-review-retention 간헐 실패. 다음 정비 대상.

## 2026-11-24 · 품질 점검 2차 (휴대폰 흐름·브라우저 검사)
- 휴대폰(600px 이하): 차례·챔피언 선택·확정을 양 팀 보드보다 위로 올리고, 설명 문구 일부를 숨기고, 시작 직후 선택 영역으로 이동한다. 390×844에서 선택 목록 시작 위치 1482px → 시작 직후 화면 안 407px. PC·태블릿 배치는 그대로.
- 보고서 검증: `patch_presence`의 패치가 보고서와 다르면 보고서 전체를 거부하던 것을, 해당 빈도만 쓰지 않도록 완화(형식 오류는 계속 거부). 패치 ID를 바꾼 로컬 파일이 "잘못된 파일"로 처리되던 원인이었다.
- 작업실 탭 레일과 패널 상단이 12px 어긋나던 것(첫 블록 여백이 패널 밖으로 새던 문제) 수정.
- 브라우저 검사 정비: 연습 보관함 이름 칸 선택자, 공유·후보 근거·보관함 동시성·선수 풀·시뮬레이션 문구/원본 시점 조건, 마오카이 클릭을 그림 ID 기준으로.
- 남은 실패(변경 전 main에서도 실패): ab-player-evidence(비교 파일 재현 상태 문구), studio-polish(실제 초상화 내려받기 필요), season-player-comparison/pool-context의 한글 이름 문구(Data Dragon 한글 자료 필요), solo-review-retention 간헐 실패, 친구 방(별도 서버 설정).

## 2026-11-25 · 품질 점검 3차 (결과 화면)
- A/B 비교 파일 재현 검사 실패 원인: 앱 문제가 아니라 Playwright가 "→"가 들어간 출력 경로의 파일을 조용히 첨부하지 못한 것. 같은 파일을 ASCII 경로로 열면 "일치합니다"로 재현된다. 검사는 파일 내용을 직접 넣도록 수정.
- 결과 리포트: 다시 도전·다음 세트·이미지 저장·시뮬레이션 버튼을 리포트 맨 위로 옮겼다(휴대폰에서 리포트가 두 화면 길이). 기록이 하나도 없는 카드는 두 줄 "미확인" 대신 한 줄로 표시. 휴대폰 리포트 높이 1673→1473px.
- 실시간 시점 정확도 재평가는 HOLDOUT이 11/21 경기까지 포함했으므로, 다음 주 새 경기가 들어온 뒤 진행한다.

## 2026-11-25 · 품질 점검 4차 (이미지 대체·첫 로딩·간헐 실패)
- 챔피언 초상화를 못 불러오면 깨진 이미지 대신 중립 실루엣을 보여준다(이름은 유지). CDN 차단 상황 브라우저 검사 추가.
- 밴픽 첫 화면에서 쓰지 않는 패널 6개를 필요할 때 불러오게 바꿔 메인 JS 507→397 kB(gzip 152→123 kB).
- 공유 링크를 "불러오기"로 받아들이면 주소의 `#draft=`를 지운다. 이전에는 새로고침하면 같은 밴픽을 다시 불러올지 묻는 창이 떴다. 취소는 기존대로 유지.
- 간헐 실패 원인: 공통 진입 도우미가 "공유 버튼 활성"을 밴픽 화면 판단 기준으로 써서, 미리보기가 열려 있거나 공유가 비활성인 정상 상태를 로딩으로 오인했다. "팀 선택으로" 버튼 기준으로 바꿨다. 프로젝트 설정(작업자 1개)으로 2회 반복 44/44 통과.
- 챔피언 한글 이름 기본값을 9개에서 173개로 확장(공식 ko_KR 표기, 미검증인 신규 챔피언 3개는 제외). Data Dragon이 느리거나 막혀도 한글 이름이 바로 보이고, 공식 목록이 오면 덮어쓴다. 마오카이 기반 브라우저 검사 2개가 이 환경에서도 통과.

## 2026-12-02 · 개인 연습 출시 준비 L1~L4 (담당: Claude, web 0.1.0 / pmi 0.10.0)
- 작업 공간: 새 독립 클론 `pmi-launch`(main `0599097`). 원본 저장소·백업은 변경하지 않음. 커밋 작성자는 noreply 메일.
- L1 환경: `npm ci`(461 패키지), Python venv `pip install -e .[dev]`, `npm run build:pages` 성공(실제 실행, draft-lab chunk 522 kB 경고만).
- L2 `c831c20` (`web/app/freshness.ts`, `web/tests/rendered-html.test.mjs`): 확인 시각보다 미래인 스냅샷을 나이 0·최신으로 보이던 것을 "시각 확인 불가"(UNKNOWN)로. 같은 시각은 0시간 유지. 테스트 1/1 통과(실제 실행).
- D4 같은 커밋 (`web/app/feed-display-label.ts`, `web/tests/feed-display-label.test.mjs`): 오래된 공개 자료 헤더에 날짜 옆 "· 갱신 지연" 표시. 테스트 1/1 통과.
- L4 `298f3fc` (`web/app/tester-feedback.ts`, `tester-feedback-panel.tsx`, `web/tests/tester-feedback.test.mjs`, `.github/workflows/pages.yml`): 의견 창의 개인 메일(mailto) 제거, 저장소 변수 `FEEDBACK_FORM_URL`(https만 허용)이 있을 때만 "의견 양식 열기" 링크. 미설정 시 메신저로 보내라는 안내. 테스트 10/10 통과.
- L3 이슈 #173 조사(코드 변경 없음): 원천(Oracle's Elixir)이 11-29·11-30 요청에 `PROVIDER_QUOTA_OR_HTML_RESPONSE`를 돌려줘 백오프 중 캐시 재사용. 마지막 정상 수집 11-28 01:57 UTC. 예약 실행(하루 4회)이 12-01 03:49 UTC 이후 누락돼 재시도 기회도 줄었다. 화면은 "원천 갱신 지연"으로 정직하게 표시됨. 11-26~27에도 같은 패턴 후 자동 회복.
- 점검: 공개 저장소 secret scanning·push protection 켜짐, 탐지 0건. 추적 파일에 비밀키 패턴 없음. 다만 main 히스토리 커밋 336개에 개인 메일이 작성자로 남아 있고, 작업 지시 문서 6개에 로컬 경로가 있음(히스토리 재작성은 하지 않음).
- 미해결: Push·PR·배포 미실행(승인 대기), 전체 회귀는 출시 직전 1회, 사용자 실기기 검사(L5).
- 갱신(같은 날): 사용자 승인으로 Push, PR #180 생성. CI(test·web-test, push·pull_request) 모두 통과(GitHub Actions 실제 실행). 로컬 테스트 재실행 없음.
- 예약 실행 분석(11-16~12-01 기록): OE 수집은 하루 4회로 설정돼 있으나 실제로는 약 2회만 시작되고 1~3시간 늦었다. 운영 감시·일정 갱신도 같은 패턴. 워크플로는 모두 `active`라 GitHub 예약 지연·누락으로 판단. 원천 요청 24시간 제한과 겹쳐 재시도가 하루까지 늦어질 수 있음 → 별도 브랜치에서 확인 주기 조정(승인됨).
- 갱신(같은 날): 사용자 승인으로 머지 직전 CI 4/4 통과·변경 9파일 확인 후 PR #180 squash 머지(`b9aafa2`). main CI 성공, Pages 배포(`Deploy independent dashboard`) 성공, 사이트 응답 200 확인(실제 실행). 머지 커밋 작성자가 개인 메일로 기록됨 → GitHub 메일 비공개 설정 필요(사용자 작업).

## 2026-12-02 · OE 수집 확인 주기 3시간 + 의미 없는 커밋·배포 생략 (담당: Claude, 브랜치 `ops/oe-sync-quiet-heartbeat`)
- 변경: `.github/workflows/hosted-oe-sync.yml` 예약을 `13 */3 * * *`로. 원천 요청 24시간 제한(`minimum_interval_seconds: 86400`)은 그대로라 원천 요청 횟수는 늘지 않음.
- 신규 `ops/oe_publication_change.py`: 바뀐 파일이 `collection-status.json` 하나이고 실행 시각(`updated_at`, `last_attempt.started_at/finished_at`)만 달라졌으면 커밋·Pages 배포 생략. 상태·사유·네트워크·다음 시도 시각 등이 바뀌면 즉시 커밋. 웹의 36시간 생존 검사 때문에 마지막 공개 뒤 12시간이 지나면 시각만 바뀌어도 커밋(하트비트). 판정 실패 시 커밋 쪽으로 처리. 수동 실행은 기존처럼 배포.
- 결정 이유: 시각만 바뀐 커밋을 모두 막으면 화면이 36시간 뒤 '수집 상태 오래됨'으로 바뀌므로 12시간 하트비트를 둠. 외부 유료 서비스·원천 우회 없음.
- 검증(로컬 실제 실행): 신규 테스트 4 passed, 관련 3파일 48 passed, ruff 통과. 공개 중인 상태 파일로 판정 확인(시각만 변경 → HEARTBEAT_DUE, 사유 변경 → STATUS_CHANGED). YAML 구문 검사 도구가 로컬에 없어 CI 결과로 확인. 실제 예약 실행에서의 동작은 머지 뒤 확인 필요(미검증).
- 기존 환경 문제: `tests/test_hosted_history_review.py` 1건이 로컬 `zstandard` 미설치로 실패(main에서도 동일, 이번 변경과 무관).

## 2026-12-04 롤 매니저 재활성화 — 출시 자동 작업 목록 등록 (Claude, 외부 운영 세션)
- 사용자 지시: 사업 우선순위 1로 재활성화, 기존 구현 재사용, 실서비스 출시 목표.
- 변경: `docs/ROADMAP.md`에 '자동 개발 작업 목록' LM1~LM10 추가(AIWS 자동 개발 형식). 브랜치 `dev/launch`, 로컬 커밋만(Push 미실행).
- 로컬 실측(설치 없음): pytest 918 통과·10 실패(전부 `zstandard` 미설치) 23초, `npm test` 800/800 82초.
- 확인한 운영 장애: 원천 정책 재검토 12-03 만료로 일정 갱신 exit 5(`POLICY_REVIEW_EXPIRED`), OE 수집 12-04 실패(네트워크 요청 없음), 예약 실행 누락. 상세 분석은 운영 저장소(비공개)에 기록.

## 2026-12-07 LM8 자동 검증 — PC·모바일 폭 e2e (운영 세션, 실제 실행)

- 명령: `npm --prefix web run test:e2e` (Pages 빌드 + Playwright, desktop 1440×1000 / mobile-width 390×844, Chrome headless). 소요 5432초.
- 결과: 382개 중 **369 통과, 1 건너뜀, 12 실패**(desktop·mobile 각 6개, 같은 테스트).
- 실패 원인(로그 확인, 제품 화면 결함 아님으로 판단):
  - `draft-room.spec.mjs` 5개 × 2: 실시간 방 서버 주소(`VITE_DRAFT_ROOM_ENDPOINT`)가 있어야 하는 테스트. 이 실행은 방 서버 없이 Pages 빌드만 띄워 '현재 밴픽으로 방 만들기' 버튼이 없어 시간 초과. 방 기능 검증은 `test:room:e2e`(별도 설정) 대상이며 LM9(친구 방, 보류)와 묶임.
  - `roster-observation-context-core.spec.mjs` 1개 × 2: 화면 캡처 저장 경로를 `URL.pathname`으로 만들어 Windows에서 `C:\C:\...` 경로 오류(ENOENT). 테스트 보조 코드 문제, 제품 동작 단계(캡처 직전)까지는 진행.
- 사람 확인이 남는 항목: 실기기 터치·글꼴·화면 회전·느린 회선 체감(LM13 체크리스트). 자동 검증으로 대체하지 않는다.

## 2026-12-10 LM8 e2e 단독 재현·LMQ1 반영 (Claude 운영 세션)
- 방식: 다른 무거운 작업 없이 단독, `--workers=1`, 단계별 결과 즉시 기록(1차 시도는 AIWS 전체 테스트와 겹쳐 메모리 부족으로 강제 종료돼 결과 0줄 — 환경 원인).
- A `build:pages` 결과로 draft-room 스펙: 6 통과·나머지 실패 — 방 서버 주소 없이 만든 빌드로 방 기능 스펙을 돌린 절차 문제(코드 결함 아님).
- B `build:room`(방 서버 주소 포함) 결과로 `test:room:e2e`: 10/10 통과(실측).
- C roster 스펙(dev/launch): 2건 실패 — 캡처 경로가 `C:\C:\...`로 만들어지는 Windows 경로 결함(실제 결함).
- D 같은 스펙(LMQ1 bc7dadc 적용본): 2/2 통과. LMQ1의 스펙 파일 변경만 dev/launch에 반영 후 재실행 2/2 통과(41.3초, 실측). 문서 충돌로 cherry-pick 대신 파일 단위 반영.
- 테스트가 덮어쓴 `docs/captures` 이미지는 원래대로 되돌림.

- 2026-12-18 운영 세션: LM37 수동 커밋. AIWS 테스트 3/3이 다시 웹 묶음 300초 초과로 실패(전체 343.6초), Codex 최종 판정 PASS. 운영 세션 실측(같은 작업 트리, Hub 작업 0): 웹 908개 중 907 통과·실패 0·202.8초(진단 출력: 가장 느린 파일 rendered-html.test.mjs 96.0초, 동시 실행 최대 4, CPU 61~72%), 전체 pytest 951 passed·10 skipped·226.69초. AIWS 실행 때 Hub 자원 기록은 CPU 57~65%·가용 메모리 5.9~6.3GiB로 운영 세션 측정과 큰 차이 없음 — 원인은 여전히 미확인. AIWS 실패 메모가 출력 끝부분만 보여 `[test-timing]` 보고서가 잘려 판정 자료가 남지 않았다.

- 2026-12-18 운영 세션: LM30 수동 커밋. AIWS 테스트 1·2회차는 프로젝트 1 `pytest -n 4`(1832.6초) 동시 실행으로 웹 묶음 300초 초과(LM37 진단: 파일 전체 2.5~3배 지연), 수정 2회차도 300초 초과로 정지. 운영 세션 단독 실행 1차(Hub 작업 0)에서 실제 실패 1건 발견 — locale.test.mjs:95 `space.PROOF`(LM30이 숨긴 메뉴를 기대) → 대화 269에 수정 지시, 테스트를 검증 스위치 기준으로 갱신(기본 꺼짐에서 한·중 메뉴 모두 PROOF 없음 단언 추가). 2차 단독 실행: 웹 911개 중 909 통과·실패 0·273.5초(가장 느린 파일 rendered-html 126.8초). 주의: 단독 실행도 300초 제한까지 여유가 약 26초뿐이라 직렬화(AIWS R-OPS-18)만으로는 부족할 수 있음 — 미확인, 후속 확인.

## 2026-12-18 · LM38 후속 최적화 · Codex

- 운영 세션 판정으로 rendered-html 개선 유효·웹 묶음 200초 기준 미달을 확인했다. AIWS 실측값은 완료 기록 참조. 테스트는 직접 실행하지 않았다.
- 변경: shared-vite.mjs와 상위 파일 5개(team-selection-flow·locale·legal-notice·feed-display-label·draft-exchange)의 서버 준비 재사용. 정상 실행 서버 준비 22회→5회(정적 호출 구조 기준). 나머지 지정 3개 파일은 이미 서버를 파일당 1개만 준비해 유지한다. 테스트·단언·시간 제한·실행 목록·제품 코드 유지.
- 앞선 LM38 분석 정정: locale·draft-exchange의 실제 준비는 각각 4회·2회였다. SLOW_FILE 누락만으로 rendered-html 시간 상한을 추정할 수 없고 종료 마커도 확인해야 한다. unknown 상태는 실행 단계 미확인이다. CPU 최고치로 초과 원인을 확정할 수 없으며 전체 시간 차액도 빌드·Python 개별 실측이 아니다. 그 추론에 따른 분할 후보 철회와 추가 승인 요청은 더 이상 현행 판단이 아니다. 현재 근거는 운영 세션의 단독 측정 및 후속 구현 지시다.
- 정적 대조: 변경 5개 파일의 테스트 선언 27개와 준비/import를 제외한 본문 일치. 공용 서버 수명주기·공유 상태 영향은 미검증. 새 테스트 없음. 속도 개선 폭 및 200초 이하 달성은 운영 세션 재측정 전 미측정이다.
- 상세 변경 파일·실패/미해결·검증·커밋 상태: DEVLOG.md의 같은 날짜 LM38 후속 최적화 구현 기록 참조. 기존 기록은 보존하고 이 정정으로 상태를 갱신한다.
## 2026-12-19 · LM39b 검수 FAIL 3회 → LM39c·LM39d 분할(운영 세션)

- 경과: AIWS 체인(대화 284)이 진단 도구(기준 파일 단독 실행·벤치 보조 지표·환경 지문)를 만들었으나 Codex 교차 검수 3회 모두 FAIL로 최대 반복 정지. 테스트 단계까지 가지 않아 실제 테스트 실행 결과 없음.
- 마지막 지적(Codex, 코드 대조만, 발생 실측은 미확인): 기준 실행이 SIGINT로 취소됐는데 자식 종료도 실패하면 `resolveExitCode`가 신호를 먼저 처리해 종료 코드 130이 나옴(문서 약속은 1). 두 상태를 함께 넣는 테스트도 없음.
- 조치: 반복 재개 대신 분할. 부분 작업 6개 파일은 git stash "LM39b 검수 FAIL 3회 부분 작업(대화 284 …)"로 보존하고, 개발 AI가 git 없이 읽을 수 있게 코드·테스트 3개와 전체 diff를 Git이 무시하는 `build/ref/lm39b-p1/`에 복사. ROADMAP: LM39b 분할 표시, LM39c(진단 도구 마무리·종료 코드 수정), LM39d(진단 결과로 원인 판정·수정) 등록. 시간 제한·테스트 기준·보안 설정 변경 없음.
- 위험(미해결): LM39c도 AIWS 전체 테스트 단계에서 웹 묶음 300초 제한에 걸릴 수 있음(LM39가 같은 이유로 예외 커밋됨). 걸리면 예외 커밋 여부는 대표 승인 대상.

## 2026-12-19 · LM39c 운영 세션 예외 커밋, OE 2025 재시도 결과, LM40 등록(운영 세션)

- LM39c: Codex 교차 검수 PASS(대화 285). AIWS 테스트 1/3(실제 실행) 웹 묶음 300초 제한 초과로 `1 failed, 957 passed, 10 skipped in 356.76s`. 같은 변경을 운영 세션에서 단독 실행(실제 실행, `.venv/Scripts/python.exe -m pytest -q`) `958 passed, 10 skipped in 241.57s`. 대표 "알아서 ㄱㄱ"로 LM39와 같은 방식의 예외 커밋. 시간 제한·테스트 기준 변경 없음.
- 진단 출력 비교(실측, 원인 판정은 LM39d — 미확인): 기준 파일 단독 실행 AIWS `cpu:10.6s,wall:8.6s` 대 단독 `cpu:5.1s,wall:3.9s`. node 관련 환경 변수 수 `node-env` AIWS 3개 대 단독 1개, 전체 변수 수 85 대 102(이름·값은 기록 안 함). node v24.15.0·`NODE_OPTIONS` 없음은 양쪽 같음(단독 출력 기준, AIWS 쪽 버전은 미확인).
- 나중 결정(개발 AI, 결정 목록): 묶음 본 실행이 신호 뒤 자식 종료에 실패할 때 종료 코드를 128+신호로 둘지 1로 바꿀지. 이번 커밋은 기준 실행만 1로 처리.
- OE 2025 과거 연도 CSV 재시도(12-17 대표 승인 수집, 실제 실행): 12-19 16:21은 도구 자체 대기(`RATE_LIMITED`, `network_collection_performed: false`) — 요청 없음이라 실패일로 세지 않음. 20:17 실제 요청 → `SOURCE_UNAVAILABLE`, Google Drive 'Quota exceeded' HTML(2040바이트, 진단 파일 갱신 확인). 12-18에 이어 2일째. 12-20 20:23 마지막 1회 예약, 또 실패하면 대체 경로를 대표에게 보고.
- LM40 등록: hosted-oe-sync 실패(12-05~12-07, 이후 실행 없음) 원인 읽기 조사. 워크플로 재실행·예약 복구는 하지 않음.

## 2026-12-19 · LM39d 검수 FAIL 3회 → LM39e 분할, AIWS 실행 CPU 증가 원인 후보 '전력 제한' 직접 측정(운영 세션)

- LM39d 경과(대화 287): 2회차 Codex PASS 뒤 AIWS 테스트 2/3에서 웹 묶음 제한 초과(`1 failed, 957 passed, 10 skipped in 411.85s`), 3회차 문서 표현 지적으로 FAIL → 최대 반복 정지. 부분 작업은 stash "LM39d 검수 FAIL 3회 부분 작업(대화 287 …)"과 `build/ref/lm39d-p1/`에 보존, LM39e로 분할.
- AIWS 쪽 node 관련 변수 이름(AIWS 출력, 실측): `NODE_EXE`, `NO_COLOR`, `UV_RUN_RECURSION_DEPTH`. 계산량을 두 배로 늘릴 만한 변수로 보이지 않음(추정, 단독 쪽 이름 목록은 미확인).
- 장비(실측): Intel Core i7-1165G7(11세대, 성능·효율 코어 구분 없음), 전원 구성표 '균형 조정', AC 전원. AIWS Hub는 작업 스케줄러 'AIWS Hub'(우선순위 7)로 창 없이 실행.
- 가설: Windows 전력 제한(EcoQoS, 백그라운드 프로세스를 낮은 클럭으로 돌림)이 AIWS Hub 아래 node 프로세스에 걸려 같은 계산에 CPU 시간이 늘어남.
- 직접 측정(운영 세션, 실제 실행, 기준 파일 `tests/roster-search.test.mjs`를 `node --test --test-isolation=none`으로 한 프로세스에서 실행, 같은 프로세스에 `SetProcessInformation(ProcessPowerThrottling)`로 전력 제한 켬/끔, 3회씩 번갈아):

  | 조건 | CPU 시간 | 실제 시간 |
  |---|---|---|
  | 전력 제한 끔 | 7.94 / 8.34 / 7.19초 | 6.34 / 6.55 / 5.97초 |
  | 전력 제한 켬 | 14.17 / 14.70 / 14.12초 | 11.97 / 12.23 / 12.19초 |

  전력 제한만으로 CPU 시간 약 1.8배·실제 시간 약 1.9배. AIWS 대 단독 차이(LM39b CPU 합계 약 1.4배 — 1193.0초 대 836.7초, LM39c 기준 실행 CPU 약 2.1배 — 10.6초 대 5.1초)와 같은 방향·비슷한 크기.
- 추가 확인(실측): 부모 프로세스에 전력 제한을 켜도 나중에 뜬 자식 node에는 이어지지 않음(실제 시간 6.94초 대 7.13초). 따라서 AIWS 아래 node에 걸린다면 Windows가 백그라운드 프로세스로 보고 자동으로 거는 경우로 추정.
- 판정: 원인 후보로 강하게 지지되지만 AIWS Hub 아래 node에 실제로 전력 제한이 걸려 있는지는 미확인. 확인 방법 후보: node.exe를 전력 제한 예외로 등록(`powercfg /powerthrottling disable /path <node.exe>`, 되돌리기 `powercfg /powerthrottling reset /path <node.exe>`)한 뒤 AIWS 테스트에서 웹 묶음 시간 비교. 시스템 설정 변경이라 대표 승인 대상.

## 2026-12-19 · node.exe 전력 제한 예외 등록(대표 실행) → LM39e로 체인 재시작(운영 세션)

- 대표 승인("ㅇㅇ") 뒤 운영 세션의 `powercfg /powerthrottling disable /path "C:\Program Files\nodejs\node.exe"`가 관리자 권한 필요로 실패 → 대표가 관리자 터미널에서 같은 명령 실행, 오류 출력 없음. 등록 목록 확인(`/powerthrottling list`)도 관리자 권한이 필요해 운영 세션에서는 미확인.
- 되돌리기: 관리자 터미널에서 `powercfg /powerthrottling reset /path "C:\Program Files\nodejs\node.exe"`.
- 효과 확인 방법: LM39e AIWS 테스트의 웹 묶음 시간·기준 실행 CPU(summary-env)를 LM39c·LM39d AIWS 실행(356.76초·411.85초, 기준 CPU 10.6초)과 비교. 결과는 체인 종료 뒤 이 파일에 추가.

## 2026-12-19 · LM39e LM39d 부분 작업 마무리 — node 관련 변수 이름을 summary-hints 맨 앞에(LM39d 분할)

상태: 구현 끝, 검수 대기. 완료 표시는 AIWS가 한다. 이 세션은 테스트를 실행하지 않았다(AIWS가 실행). CPU 증가 원인 판정·수정은 이 작업 범위가 아니다(운영 세션 측정은 바로 위 두 항목). 시간 제한(300초·900초)·`NODE_TEST_FLAGS`·테스트 기준·보안 검사 설정·제품 코드는 그대로다.

### 옮긴 것(`build/ref/lm39d-p1/`에서 파일 읽기로, 참고 폴더는 고치지 않음)

- `web/scripts/test-timing.mjs`: 새 `NODE_NAMES_SHOWN`(240자)·`nodeEnvNamesText(env)`. 결과는 `node-env-names=<이름,…|none>`이며 이름만 찍고 값은 찍지 않는다. 이름 목록은 기존 `nodeEnvNames`를 그대로 쓴다(이름마다 40자로 먼저 자르고 공백은 `_`, 정렬·중복 제거). 전체가 240자를 넘으면 `…`로 끝을 자른다. env가 객체가 아니면(`null`·문자열) `none`이다.
- 같은 파일 `summaryLines`: 선택 인자 `namesText`를 더했다. 비어 있지 않은 문자열이면 `summary-hints` 줄 **맨 앞**에 240자로 다시 자른 뒤 넣는다. 줄 상한(900자)에 걸리면 뒤의 단서가 잘리고 이름 목록은 남는다. 문자열이 아니거나(`null`·숫자·배열) 빈 문자열이면 예전 줄 그대로다. 진단 끔(2줄)에는 hints 줄이 없으므로 넣지 않는다.
- `web/scripts/run-unit-tests.mjs` `main`: 요약을 만들 때 `namesText: nodeEnvNamesText(process.env)`를 넘긴다. 줄 수(3/2/1줄)·종료 코드·`run-detail` 줄은 그대로다.
- 이유: 이름 목록은 `run-detail` 줄에만 있었다. 이 줄은 요약 3줄 앞이라 AIWS가 받는 출력 끝 3000자에서 빠졌다. LM39d AIWS 실행 출력 끝에 `summary-hints node-env-names=NODE_EXE,NO_COLOR,UV_RUN_RECURSION_DEPTH`가 남아, 보완이 실제 출력에서 동작한 것은 확인됐다(바로 위 'LM39d 검수 FAIL 3회' 항목).

### 테스트(`web/tests/test-timing.test.mjs`, 참고 폴더 판 그대로)

- 새 1개: `LM39d summary-hints starts with node variable names only, bounded, and survives the 800-character pytest cut`. 빈 객체·`null`·문자열 env, 값 비노출, 이름 하나는 40자에서 먼저 잘림, 40자 이름 5개+짧은 이름 1개로 정확히 240자(자르지 않음)·241자(`…`), 이름 500개, 단서가 2000자여도 이름이 앞 800자 안, `namesText`가 `null`·숫자·빈 문자열·배열이면 예전 줄, 240자를 넘는 `namesText`는 요약 안에서도 240자, 진단 끔 2줄.
- 보강 1개: `LM39 real runner normal exit: summary is last, 3 lines with diagnostics on, 2 lines with them off`에서 `summary-hints`가 `node-env-names=`로 시작하고 `run-detail` 줄의 목록(240자로 자른 것)과 같은지 확인한다.
- 실행 결과: AIWS 실측값은 완료 기록 참조.

### LM39d 기록 정정(참고 폴더의 LM39d 판 DEVELOPMENT_LOG 문구에 대한 정정. LM39d 판 본문은 이 파일에 옮기지 않았다)

- '완료 파일 100/117' → **관측된 프로세스 100/117**로 고친다. 이 값은 마커를 남겨 관측된 파일 수 대 러너가 받은 파일 수(`file-cpu-coverage`의 `files=` 칸, 코드 `cpuCoverage`의 `markedFiles`)이며, 끝까지 마친 파일 수가 아니다. 그 회차 원문 칸 이름은 이 문서에 없어 위 대응은 코드 대조 기준이다. 종료 마커를 남긴 프로세스 수(요약의 `exited=`)는 다른 칸이고, 그 회차 값은 이 문서에 기록되지 않았다(미기록).
- `bench`는 원인 후보를 좁히는 **보조 자료**다. `bench` 값만으로 원인(갈래 A 실효 클럭 저하 등)을 확정하지 않으며, 확정에는 별도 확인이 필요하다. 바로 위 운영 세션의 전력 제한 켬/끔 측정도 후보를 강하게 지지하는 자료이지, AIWS 아래 node에 실제로 제한이 걸렸다는 확인은 아니다(그 항목의 판정 '미확인' 그대로).
- 변수 영향: `NODE_EXE`·`NO_COLOR`·`UV_RUN_RECURSION_DEPTH`가 계산량에 영향을 주는지는 **미검증**이다. LM39d 판의 '근거를 찾지 못했다'는 일반 지식 기반 설명일 뿐이라 후보에서 **배제하지 않는다**. 단독 실행 쪽 이름 목록·변수 값도 미확인이다.

### 완료 기준 대조

| 완료 기준 | 상태 |
| --- | --- |
| 이름 출력 코드가 제자리에 있음 | 충족(코드 대조 기준): `test-timing.mjs`·`run-unit-tests.mjs` 반영 |
| 테스트가 제자리에 있음 | 충족(코드 대조 기준): 새 1개·보강 1개 |
| 검수 통과 | 미확인: AIWS 검수·테스트 결과는 완료 기록 참조 |

## 2026-12-20 · LM40 hosted-oe-sync 워크플로 실패 원인 조사(읽기 조사)

상태: **부분 조사, 로그 확인 대기(LM40 완료 조건 ① 미충족)**. 완료 표시는 AIWS가 한다. 이 세션에는 명령 실행 도구(`gh`·git·셸)가 없어 GitHub 실행 로그와 main 브랜치 파일을 직접 보지 못했다. 아래 판정은 저장소 안 파일(워크플로·코드·개발일지·ROADMAP·인계 문서)을 읽은 결과다. 워크플로 재실행·예약 복구·코드 변경은 하지 않았다.

### 읽은 것

- `.github/workflows/hosted-oe-sync.yml`(dev/launch 판), `src/pro_meta_intelligence/sources/registry.py`(`PolicyGate`), `src/pro_meta_intelligence/publishing/collection_status.py`(`_state`·`_reason_code`), `publishing/health.py`(허용 사유 코드 목록), 교차 검수 1회차 뒤 추가로 `ingestion/oe_download.py`(`fetch_year`·`_validate_csv`)·`cli.py`(`_sync_oe_feed`의 `fetch_year` 호출부)·`publishing/job.py`(`run`).
- 이 파일의 2026-12-02(3시간 예약)·2026-12-04(운영 장애 확인)·2026-12-10 LM24(주석 처리)·2026-12-17(별건 메모)·2026-12-19(OE 2025 재시도) 항목, `docs/SOURCE_POLICY_REVIEW_2026-12-07.md` 0장, ROADMAP LM6·LM40 줄, `.handoff/CURRENT.md`.

### ① 12-05~12-07 실행 로그의 실패 단계·오류 원문 — 미확인

- 실행 로그를 보지 못했다(도구 없음). 실패 단계 이름·오류 원문은 이 문서에 적지 않는다(추정으로 채우지 않음).
- 저장소에 남은 관련 기록은 두 가지다. 2026-12-04 항목 "OE 수집 12-04 실패(네트워크 요청 없음) … 상세 분석은 운영 저장소(비공개)", 2026-12-17 항목 "12-05~12-07 예약 실행 연속 실패 후 실행 기록 없음(`COLLECTOR_JOB_FAILED`)". 즉 실패는 12-05가 아니라 **12-04부터** 기록돼 있다.
- 확인 방법(후속 작업 LM40a): 운영 세션이 `gh run list --workflow hosted-oe-sync.yml`·`gh run view <id> --log-failed`로 12-04~12-07 실행의 실패 단계와 오류 줄을 읽고, 인증정보·토큰 값은 가린 뒤 기록한다(읽기만, 재실행 없음).

### ② Google Drive 'Quota exceeded'와 같은 원인인가 — 미확인(정책 만료 가설은 현재 코드와 부합)

- 정리: 정책 검토 만료 가설은 **현재 dev/launch 코드와 부합**한다. 다만 날짜별 원인과 quota 동일 여부는 **미확인**이다. 실행 로그와 당시 main 코드를 보지 못했다.
- 시점: OE 등 ENABLED 원천 3개의 `policy_reviewed_at` 검토가 2026-12-03T14:05Z에 만료됐다(SOURCE_POLICY_REVIEW 0장 1번). 기록상 실패 시작(12-04)이 만료 직후다.
- 현재 코드의 정책 거절 경로(코드 읽기, 교차 검수 1회차 F5 반영):
  - `ingestion/oe_download.py` `fetch_year` 147행이 요청 전에 `gate.require(...)`를 부른다.
  - 만료면 `registry.py`가 `SourcePolicyError`(`PermissionError` 하위)를 던진다.
  - `cli.py` `_sync_oe_feed`의 `fetch_year` 호출부(1010행~)는 `OracleElixirDownloadIntervalError`·`OracleElixirDownloadError`만 잡는다. 그래서 이 예외는 밖으로 전파된다.
  - `publishing/job.py` `run`(68행)이 예외를 `status: FAILED`로 기록한다.
  - `collection_status.py` `_state`가 `RUN_FAILED`로, `_reason_code`가 `COLLECTOR_JOB_FAILED`로 바꾼다.
- 현재 코드의 HTML 응답 경로:
  - `oe_download.py` `_validate_csv`가 HTML이면 `OracleElixirDownloadError`("HTML instead of CSV …quota-limited")를 던진다.
  - `cli.py`가 이를 잡아 `REUSED_CACHE_AFTER_SOURCE_ERROR`·`SOURCE_ERROR_NO_CACHE`로 처리한다. 이 경로의 사유 코드는 보통 `PROVIDER_QUOTA_OR_HTML_RESPONSE`다.
- 정정(교차 검수 1회차 F1): 앞 판에는 "기록된 코드가 다르므로 quota 경로가 아니다"라고 적었다. 이는 근거보다 강한 단정이었다.
  - `_state`는 작업이 `FAILED`이면 quota 문자열을 보기 전에 먼저 `RUN_FAILED`로 분류한다. quota 응답 뒤 다른 단계에서 예외가 나도 `COLLECTOR_JOB_FAILED`가 될 수 있다.
  - 그래서 사유 코드만으로 quota를 배제하지 않는다.
- 정정(F2): "네트워크 요청 없음"은 2026-12-04 실행에 대한 기록뿐이다. 12-05~12-07 실행이 요청을 보냈는지, 같은 원인인지는 미확인이다.
- 별개 사실: 12-18·19 로컬 `fetch-oe --year 2025`의 'Quota exceeded'는 12-12 정책 갱신 뒤(dev/launch 레지스트리 기준)의 실제 요청 결과다. 12-04~07 워크플로 실패와는 시기·명령이 다르다. 같은 원인인지는 위와 같이 미확인이다.

### ③ 예약 실행이 멈춘 것이 의도된 주석 처리 때문인가 — 주석 처리 때문은 아님, GitHub 쪽 수동 비활성화 기록 있음

- 기존 확인 기록(F3 반영): ROADMAP LM24 줄에 "OE 수집 워크플로는 이미 수동 정지 상태다(2026-12-10 `gh workflow list --all` 확인: disabled_manually)"가 있다. 앞 판에서는 이 기록을 놓치고 상태 값을 미확인이라고 적었다. 이를 정정한다.
- 구분해 적는다(F9):
  - 12-10 시점 상태: `disabled_manually`(ROADMAP LM24 기록, 당시 운영 세션 확인).
  - 최초 정지 시점·정지한 사람: 미확인. 12-07 이후 실행이 없다는 기록(12-17)만 있다.
  - 현재(12-20) 워크플로 상태: 미확인.
  - main 반영 여부:
    - LM24 주석 처리(12-10)와 LM6 복구(12-12)는 `dev/launch` 변경이다.
    - `dev/launch`의 Push·main 반영은 LM10 승인 대상이다(ROADMAP LM10). 반영된 기록은 찾지 못했고, main 파일은 보지 못했다(미확인).
- 시기: 주석 처리(12-10)는 마지막 실행 기록(12-07)보다 늦다. 그래서 12-07 이후 정지의 원인일 수 없다. 12-10 확인 때 이미 `disabled_manually`였다.
- 현재 dev/launch 파일: `schedule:`/`cron: "13 */3 * * *"` 줄은 LM6에서 이미 되살아나 있다(주석 아님). ROADMAP LM40 본문과 인계 문서의 "주석 처리해 수동 실행만 남김"은 12-10~12-11 사이의 dev/launch 상태다. 지금은 다르다(인계 문서에 정정 기록).

### 판정

| 확인 항목 | 판정 | 근거 수준 |
| --- | --- | --- |
| ① 실패 단계·오류 원문 | 미확인 | 로그 미열람. 기록상 실패 시작은 12-04 |
| ② quota와 같은 원인 | 미확인. 정책 검토 만료 가설은 현재 코드와 부합 | 현재 코드 경로·12-04 "요청 없음" 기록. 날짜별 원인·당시 main 코드 미확인 |
| ③ 예약 정지 원인 | 주석 처리 때문은 아님. 12-10 시점 GitHub 쪽 수동 비활성화(`disabled_manually`) 기록 있음 | ROADMAP LM24 기록·시기. 최초 정지 시점·현재 상태는 미확인 |

### 고칠 것·후속

- 등록: ROADMAP LM40a(운영 세션, 읽기만). 12-04~12-07 실행 로그와 현재 워크플로 상태를 `gh`로 읽어 ①을 채우고 ②·③의 미확인을 확정한다. 재실행·워크플로 켜기·예약 변경은 하지 않는다. LM40a를 등록했다고 LM40 ①이 충족되지는 않는다. LM40은 ① 미충족 상태로 둔다(F6·F11).
- 코드 결함은 찾지 못했다.
- 재개 위험(F4·F10 정정): 앞 판의 "main에서 워크플로만 다시 켜면 같은 실패가 반복된다"는 main 파일을 보지 않은 단정이었다. 이렇게 고친다. main의 원천 등록 파일이 아직 12-03 만료 상태로 남아 있다면, 워크플로만 다시 켰을 때 같은 정책 거절로 실패할 수 있다. main 파일 상태는 미확인이다. 수집 재개는 대표 승인 사항이다(LM10 또는 별도 승인).
- 바꾸지 않은 것: 워크플로·코드·레지스트리·테스트.
- 문서 변경 방식(F7 정정): 이 항목은 개발일지 끝에 붙였다. `docs/DEVLOG.md`에는 맨 앞(안내 문단 바로 아래)에 새 항목을 넣었다. `.handoff/CURRENT.md`는 머리 두 줄('갱신'·'방금 한 작업')을 바꾸고, 예전 '방금 한 작업'(LM39e)은 '이전 작업'으로 내렸다. ROADMAP에는 LM40 다음 줄에 LM40a를 넣었다. 이 밖의 기존 줄은 바꾸지 않았다.

## 2026-12-20 · LM40a hosted-oe-sync 실행 로그·워크플로 상태 확인 — 실행 못 함(미완료)

상태: **미완료(완료 조건 미충족)**. 이 작업은 `gh` 명령으로 GitHub 실행 로그와 워크플로 상태를 읽는 작업이다. 그런데 이번 세션에도 명령 실행 도구(`gh`·git·셸)가 없었다. 쓸 수 있는 도구는 파일 읽기·검색·편집뿐이었다. 그래서 아래 명령을 하나도 실행하지 않았고, 실행 결과도 이 문서에 적지 않는다(추정으로 채우지 않음).

- 실행하지 못한 명령: `gh run list --workflow hosted-oe-sync.yml`, `gh run view <id> --log-failed`(12-04~12-07 실행), `gh workflow list --all`.
- 하지 않은 것: 재실행, 워크플로 켜기, 예약 변경, 코드·워크플로·레지스트리·테스트 변경. 다른 경로(하위 에이전트 등)로 셸을 얻으려 시도하지도 않았다. 명령 실행은 승인된 경로로만 한다.
- 새로 읽은 것: 이 파일의 LM40 항목, `docs/DEVLOG.md` 첫 항목, `.handoff/CURRENT.md` 머리 부분. 새 사실은 없다.

### LM40 판정과의 일치·불일치

| LM40 항목 | LM40 판정 | LM40a 확인 결과 | 일치 여부 |
| --- | --- | --- | --- |
| ① 실패 단계·오류 원문 | 미확인(기록상 실패 시작 12-04) | 미확인(로그 미열람) | 판단 불가 — 새 자료 없음 |
| ② quota와 같은 원인 | 미확인, 정책 검토 만료 가설은 현재 코드와 부합 | 미확인(로그 미열람) | 판단 불가 — 새 자료 없음 |
| ③ 예약 정지 원인·현재 상태 | 주석 처리 때문 아님, 12-10 `disabled_manually` 기록, 최초 정지 시점·현재 상태 미확인 | 미확인(`gh workflow list --all` 미실행) | 판단 불가 — 새 자료 없음 |

LM40의 세 판정은 그대로 유지된다. 고친 것은 없다.

### 다음에 필요한 것

- `gh`를 실행할 수 있는 세션(운영 세션의 직접 실행, 또는 AIWS 승인 명령)이 위 세 명령을 읽기 전용으로 실행해야 한다. 그 결과(실패 단계 이름·오류 줄, 인증정보·토큰 값은 가림, 현재 워크플로 상태 값)를 붙여 주면 이 항목에 이어 적고 위 표를 채운다.
- 결과를 받으면 확인할 것: 12-04~12-07 각 실행의 실패 단계, 오류 줄에 `SourcePolicyError`/정책 검토 만료 문구가 있는지 또는 `Quota exceeded`/HTML 응답 문구가 있는지(②), 현재 상태가 `disabled_manually`인지와 비활성화 시점을 알 수 있는지(③).

### 운영 세션 직접 확인 결과(2026-12-20, 선택지 A — 읽기 전용 `gh` 실행, 실제 조회)

- `gh workflow list --all`: `Hosted OE collector and publisher`(hosted-oe-sync) **disabled_manually**. `Refresh official schedule`도 disabled_manually. 나머지 9개 워크플로는 active.
- `gh run list --workflow hosted-oe-sync.yml`: 마지막 성공 2026-12-02 21:39Z(run 46976670965). 2026-12-04 01:04Z(47240339346)부터 2026-12-07 00:12Z(47720856939)까지 예약 실행 **9회 연속 failure**, 그 뒤 실행 기록 없음(정지 시점은 12-07 00:12Z 이후, 정확한 정지 시각은 API 목록에 없어 미확인).
- `gh run view --log-failed`(첫·마지막 실패 2건): 실패 단계는 두 번 모두 sync 작업의 `Preserve failed collection health after publishing its public status`. 이 단계는 수집 상태가 비정상인데 '출처 지연만'이 아니면 일부러 `exit 1`을 내는 단계다(오류 원문 `##[error]Process completed with exit code 1.`). 공개 상태 게시·Pages 배포 단계 자체는 계속 진행됨(12-04 배포 단계 `error_count: 10` 표시).
- 전체 로그에서 `SourcePolicyError`·`Quota exceeded`·`policy review`·`text/html` 문구: 두 실행 모두 0건. 상세 실패 사유는 실행마다 올라간 진단 산출물 `oe-sync-diagnostics-<run id>`(약 4KB)에 있는 것으로 보이나 내려받기는 대표 승인 대상이라 열지 않음.
- LM40 판정 갱신: ① 실패 단계 확정(위 단계, 수집 비정상 판정에 따른 의도된 실패), 수집 비정상의 직접 원인은 미확인 / ② quota와 같은 원인인지 미확인(로그에 문구 없음, 진단 산출물 필요) / ③ 현재 상태 disabled_manually 확정, 마지막 실행 12-07 00:12Z.
- 재실행·워크플로 켜기·예약 변경·산출물 내려받기는 하지 않음.

## 2026-12-20 · node.exe 전력 제한 예외 뒤 AIWS 테스트 시간(운영 세션, AIWS 실행 실측)

| 실행 | 전력 제한 예외 | pytest 전체 결과 | 시간 |
|---|---|---|---|
| LM39c AIWS 1/3 | 전 | 1 failed, 957 passed | 356.76초 |
| LM39d AIWS 2/3 | 전 | 1 failed, 957 passed | 411.85초 |
| LM39e(작업 #2114) | 후 | 958 passed, 10 skipped | 278.60초 |
| LM40(작업 #2119) | 후 | 958 passed, 10 skipped | 274.35초 |

- 예외 등록 뒤 AIWS 실행 2회 연속 통과, 전체 시간이 단독 실행(LM39c 241.57초)에 가까워짐. 전력 제한이 원인이었다는 판단을 강하게 지지(실행 2회, 동시 작업 조건은 같지 않음 — 추가 관측 필요).

## 2026-12-20 · LM32 롤만 하는 사람 기준 화면 쉽게 — 3단계 표시·결과 보기 버튼·'고급' 이름표

- 상태: 구현 끝, 검수 대기. 완료 표시는 AIWS가 한다.
- 점검표: 새 `docs/EASY_UX_AUDIT_2026-12-17.md`. 밴픽(팀 고르기·밴픽 단계)·시뮬레이션·로스터 화면의 문제(눈에 안 띔·헷갈리는 말·긴 안내·자주 안 씀)를 순위와 상태(고침/남김)로 적었다. 코드 읽기 기준이며 실제 화면(라이트·다크·모바일)과 사용자 관찰은 미확인이다.
- 고친 상위 항목:
  - ① 단계 표시: `web/app/team-selection-flow.ts`에 새 `DRAFT_FLOW_STAGES`(`1 팀 고르기`·`2 밴픽`·`3 결과 보기`), `draftFlowStage(step, confirmed, total)`, `draftFlowStageItems(stage)`(`done`·`current`·`todo`)를 더했다. 순수 함수이고 import는 없다. `draftFlowStage`는 SETUP이면 1단계로 본다. 확정 수나 전체 수가 유한한 0 이상 숫자가 아니면 결과 단계로 가지 않는다(NaN·Infinity·음수·문자열·불리언, 전체 0). `draft-lab.tsx`에 새 `DraftFlowSteps`를 두고 두 단계의 기존 `<ol class="draft-flow-steps">` 자리에 넣었다. 팀 고르기 화면은 항상 1단계를 표시한다. 밴픽 화면은 `draftFlowStage("DRAFT", selections.length, STANDARD_DRAFT_SEQUENCE.length)`로 정한다. `aria-current="step"`은 하나뿐이다. CSS(`draft-studio.css`)는 현재 단계에 테두리, 끝난 단계에 ✓를 붙이고 글자를 12→13px로 키웠다.
  - ② 큰 다음 버튼: 팀 고르기의 '밴픽 시작'은 이미 큰 버튼이라 그대로 두었다. 밴픽 화면에서 20개를 모두 확정하면 대진 줄에 큰 '결과 보기' 버튼(`draft-flow-primary draft-flow-next`, 48px)이 나온다. 누르면 `showStudioTab("DRAFT")` 다음 기존 `#draft-result`로 화면만 옮긴다. 보드·단계·타이머·저장·공유는 바꾸지 않는다. 결과 패널이 없으면 아무 일도 하지 않는다. (검수 반영: 오류 안내도 같은 `#draft-result`를 가진다. 아래 '검수 반영' 참조.)
  - ③ '고급' 접기: 가정값 공유(`experiment-input-link-panel.tsx`), 입력 원본(`experiment-replay-panel.tsx` '실행에 고정한 입력 보기'), A/B 세부(`experiment-comparison-panel.tsx` '가정 비교')는 이미 `<details>`로 접혀 있었다. 이번에는 제목 앞에 '고급 · '만 붙였다. 처음 상태는 계속 접힘이다. 클래스 이름(e2e 선택자)·기능·저장·링크 형식은 그대로다.
- 그대로: 탭 구성·순서, 버튼 이름('팀 선택으로'·'밴픽 시작'), 단계 상태(`SETUP`/`DRAFT`)와 저장 형식(새 저장 필드 없음), 계산·모델, 다른 언어 문구(단계 표시는 기존처럼 한국어만).
- 테스트(`web/tests/team-selection-flow.test.mjs`, 이미 `package.json` 목록에 있음):
  - 새 `LM32 three-step stage …`: 순수 함수 경계값(19/20/21, NaN·Infinity·음수·null·문자열·불리언, 전체 0, 모르는 단계)과 소스 연결(버튼 조건·이동 전용)을 확인한다.
  - 새 `LM32 advanced folding …`: 세 접기 제목의 '고급 · ', 기본 접힘, 점검표 문서 존재를 확인한다(소스 읽기만, Vite 없음).
  - 기존 `fresh SSR: only team selection …`에 단계 표시 단언을 더했다. 새 서버 렌더링은 늘리지 않았다(웹 묶음 시간 고려).
  - 문구 단언 갱신: `experiment-input-link.test.mjs`·`experiment-replay.test.mjs`의 `<summary>가정값만 공유</summary>` → `고급 · 가정값만 공유`.
  - e2e는 새로 만들지 않았다. 기존 e2e는 클래스 선택자와 exact 이름을 쓴다. 그래서 grep 기준으로는 바뀐 제목·새 '결과 보기' 버튼과 겹치는 곳을 찾지 못했다(실행 확인 아님).
  - 실행 결과: AIWS 실측값은 완료 기록 참조. 미확인: 실제 화면, 타입 검사·lint, 결과 보기 버튼 클릭 동작(e2e 없음).
- 남김(점검표 '남김' 항목): 탭 이름·순서, 'TURN n / 20'·'TURN-BY-TURN EVIDENCE AGENT' 같은 영어 표기, 긴 경계 문구, 첫 방문 안내 위치, 친구 방·공유 접기.
- 검수 반영(자동 수정 1/3, Codex F1–F7):
  - F1/F5 고침: 리포트를 확인하지 못한 경우(`INVALID`) 오류 안내(`draft-result-panel.tsx`)에는 `id="draft-result"`가 없었다. 그래서 '결과 보기'를 눌러도 옮겨 갈 곳이 없었다. 이제 오류 안내도 같은 `id`를 가지므로 버튼이 오류 안내로 옮겨 간다. 찾고 옮기는 부분은 `team-selection-flow.ts`의 새 `DRAFT_RESULT_TARGET_ID`·`revealDraftResult(find, reveal)`로 뺐다. 찾을 대상이 없으면 아무것도 하지 않고 `false`를 돌려준다. `draft-lab.tsx`의 `showDraftResult`는 이 함수를 부른다.
  - F3/F6 보강: 기존 결과 패널 테스트에 오류 안내의 `id`·`role="status"`, `id` 하나뿐, 19개 확정(`INCOMPLETE`)일 때 아무것도 안 그림을 더했다. `LM32 three-step stage`에는 `revealDraftResult`를 가짜 조회로 부르는 동작 확인을 더했다(정상 리포트·오류 안내·대상 없음 null/undefined·두 번 누르기). 브라우저에서 실제로 누르는 확인(탭 전환·스크롤)은 여전히 하지 않았다(e2e 없음, 미검증).
  - F2/F7 정정: 위 '테스트'의 설명을 바로잡는다. `LM32 three-step stage`는 `withVite`로 순수 모듈 `team-selection-flow.ts`를 불러온다(Vite 사용). 새 DraftLab 서버 렌더링은 아니다. Vite 없이 소스만 읽는 새 테스트는 `LM32 advanced folding` 하나다.
  - F4 그대로: 실제 화면에서 잘 보이는지, 모바일, 키보드 사용은 확인할 도구가 없어 미확인으로 남긴다.

## 2026-12-20 · LM33 미니맵 시뮬레이션 V1 [1/2: 엔진] — 챔피언별 구역·교전 기록

- 상태: 구현 끝, 검수 대기. 완료 표시는 AIWS가 한다. 화면(미니맵 재생)은 LM34 범위라 손대지 않았다.
- 새 `web/app/minimap-simulation.ts`(순수 모듈, 새 의존성 없음):
  - 입력 `MinimapInput = { manager, roles }`. `manager`는 기존 `ManagerInput` 그대로다. `roles`는 두 팀 id마다 `TOP`·`JUNGLE`·`MID`·`BOTTOM`·`SUPPORT` 다섯 칸에 챔피언 이름을 하나씩 넣는다(`TeamRoles`와 같은 모양).
  - `isMinimapInput`: 기존 `isManagerInput` 통과, 키 정확히 일치(빠짐·더함 거부), 팀 id가 manager와 같아야 함, 챔피언 이름은 1~64자 문자열·앞뒤 공백 없음·제어 문자 없음, 10명 모두 서로 달라야 한다. 아니면 `simulateMinimap`이 계산 전에 `Unsupported …` 오류를 던진다.
  - `simulateMinimap`: 먼저 기존 `simulateManager(manager)`를 그대로 부른다(팀 결과 `team`은 이 값 그대로, `simulation-core.ts`는 바꾸지 않음). 그 결과를 챔피언과 6개 구역(`TOP`·`MID`·`BOT`·`JUNGLE`·`DRAGON`·`BARON`)으로 나눈다. 난수는 별도 흐름(키에 NUL이 있어 팀 흐름과 겹치지 않음)이라 팀 결과에 영향이 없다.
  - `frames`: 0분부터 경기 끝 분까지 분마다 10명의 구역. 0~13분은 라인전(정글만 정글·라인을 오감), 14분부터는 팀마다 한 구역에 모이고 탑 역할만 반대 사이드 라인. 그 분 교전 참가자는 교전 구역에 있다.
  - `events`: 팀 `SKIRMISH` → `FIGHT`(구역, 양쪽 참가자, 진 쪽 죽은 챔피언 = 팀 킬 수), `OBJECTIVE` → `OBJECTIVE`(20분 전 드래곤, 20분부터 드래곤 또는 바론), `BASE` → `SIEGE`(라인 구역, 피해량 그대로), 끝에 `END`(구역 없음, 59초). 시각은 분+초(0~59)이고 (분, 초) 순으로 정렬된다. 팀 사건 모양이 바뀌면(교전 없는 오브젝트 등) 조용히 넘어가지 않고 오류를 던진다(이 경로는 지금 팀 모델로 만들 수 없어 테스트 없음, 미검증).
  - 원칙: 챔피언 이름은 표시용 이름표일 뿐 난수·규칙에 들어가지 않는다. 팀 id 정렬 순으로 처리해 블루/레드 배열 순서가 결과를 바꾸지 않는다. `boundary`에 실제 경기 예측·재현·학습된 챔피언 효과가 아니라고 적었다.
  - 판단 근거: 좌표(x·y)는 넣지 않고 구역만 기록했다. 블루·레드 쪽 정글 좌표를 넣으면 배열 순서 대칭이 깨지기 때문이다. 좌표 배치는 LM34 화면에서 구역 기준으로 정한다. 저장 파일 형식·재계산 검증(`replayManagerFile` 같은 것)은 이번 범위가 아니라 만들지 않았다.
- 테스트(`web/tests/simulation-core.test.mjs`에 4개 추가, 같은 Vite 서버 재사용 — 웹 묶음 300초 제한 고려로 새 파일·새 서버를 만들지 않음, package.json 변경 없음):
  - `LM33 minimap: same input and seed repeat exactly …`: 같은 입력·시드 두 번 = 같은 기록, 입력 객체 불변, 결과가 호출자 객체와 분리, `team`이 `simulateManager`와 같음, 시드 10개 중 기록이 달라짐, 최대 시드(2^32−1) 동작.
  - `LM33 minimap: 300 seeds stay consistent …`: 시드 300개(가정값 3종)에서 팀 순서를 바꿔도 같은 기록, 프레임 수·10명·구역 값, 라인전 위치, 교전 참가자 구역, 킬·오브젝트·기지 피해 합계가 팀 결과와 일치, 죽은 챔피언은 진 쪽 참가자, 바론은 20분부터, 시각 정렬·0~59초, `END` 1개. 6개 구역과 4가지 사건이 모두 한 번 이상 나오는지.
  - `LM33 minimap: champion names are labels only …`: 이름만 바꾸면 이름 칸 말고는 같다.
  - `LM33 minimap: unsupported inputs fail …`: null·빈 값·NaN·음수·Infinity·불리언 시드·2^32, 팀 빠짐·더함·다른 id, 역할 빠짐·더함, 빈 이름·앞뒤 공백·줄바꿈·NUL·65자·숫자·불리언·null·배열, 팀 안·팀 사이 중복. 64자는 통과. `__proto__` 팀 id는 자기 키로 남고 프로토타입을 건드리지 않음.
  - 실행 결과: AIWS 실측값은 완료 기록 참조. 미확인: 타입 검사·lint(직접 실행하지 않음).

## 2026-12-20 · LM34 미니맵 시뮬레이션 V1 [2/2: 화면] — LM33 기록을 미니맵 위에 재생

- 상태: 구현 끝, 검수 대기. 완료 표시는 AIWS가 한다.
- 위치: '이 밴픽으로 가상 경기 돌려 보기'(`experiment-replay-panel.tsx`)에서 실행한 뒤, 시간 막대·'사건 단위로 이동' 바로 아래에 '미니맵으로 보기'가 나온다. 실행 전에는 보이지 않는다. `key={run.runId}`로 새 실행마다 선택이 비워진다.
- 새 `web/app/minimap-view.ts`(순수 모듈, 난수 없음):
  - `minimapInputOfRun`·`minimapRecordOfRun`: 믿을 수 있는 실행(`isTrustedRun`)만 받는다. 그 실행의 모델 입력(`run.input`)과 역할별 챔피언(`run.snapshot.roles`, team_a/team_b로 옮김)으로 LM33 `simulateMinimap`을 부른다. 팀 사건·승자·끝 분·프레임 수가 실행 결과와 하나라도 다르면 `null`(그림을 그리지 않음). 복제본·JSON 사본·LM33 입력 규칙 위반(앞뒤 공백·중복 등)도 `null`이다.
  - 좌표는 화면 규칙이다(0~1 정사각형, 블루 기지 왼쪽 아래·레드 기지 오른쪽 위). 구역 중심 `ZONE_ANCHORS`, 정글은 팀마다 자기 정글(`JUNGLE_ANCHORS`). 같은 구역에서는 팀마다 자기 기지 쪽으로 조금 비키고, 같은 자리의 같은 팀은 작은 원 위에 역할 순으로 나란히 놓는다. 기록(LM33)에는 좌표를 되돌려 넣지 않는다.
  - 사건 표시 규칙(`eventAnchor`): 정글 교전은 진 팀 정글, 기지 공격은 그 라인의 진 팀 쪽, 오브젝트는 둥지 바로 옆. 그 분의 교전 참가자는 교전 지점에, 처치된 챔피언은 흐리게+X로 그린다.
  - `minimapEventsUpTo`: 보이는 분까지의 사건만(최근 순), `END`는 마지막 분에만. `visibleSelection`: 되감아 선택한 사건이 미래가 되면 숨김. `clampMinute`: NaN·±Infinity·문자열·null은 0, 큰 수는 마지막 분, 소수는 내림.
  - `eventAtPoint`: 지도 클릭 위치에서 반지름 0.05 안의 가장 가까운 사건 표시. NaN·Infinity·반지름 0은 없음.
  - `drawMinimap`: Canvas 2D만 쓴다. 미니맵 그림이 있으면 그 위에, 없거나 실패하면 단순 지도(라인·강·두 기지)를 그린다. 챔피언 아이콘이 없으면 팀 색 원에 이름 첫 글자.
- 새 `web/app/minimap-panel.tsx`·`minimap-panel.css`: `<canvas>`(640×640, `role="img"`, 위치 글 설명을 `aria-label`로), 범례(두 팀 이름·교전·오브젝트·기지 공격), 사건 목록 버튼(누르면 참가 챔피언·처치 여부를 보이고 기존 `jumpTo`로 시간 막대를 그 분으로 옮김, 다시 계산 없음), 지도 위 사건 표시를 누르면 같은 선택(키보드는 목록 버튼으로). 경계 문구: 구역 단위 그림이며 실제 경기 동선·리플레이가 아님.
- 그림 출처: 미니맵 그림은 `champion-assets.ts` 새 `minimapImageUrl()` = `https://ddragon.leagueoflegends.com/cdn/16.16.1/img/map/map11.png`(아이콘과 같은 Data Dragon 주소·버전). 저장소에는 넣지 않았다. 승인 전에는 요청하지 않는다(아래 '검수 1차 FAIL 반영' 참조). 캔버스 픽셀을 읽거나 이미지로 내보내지 않는다. 이 파일이 실제로 있는지는 이 세션에서 확인하지 못했다(미확인, 실패하면 단순 지도로 표시). ROADMAP이 근거로 든 운영 세션의 DECISIONS 기록은 저장소 안에서 찾지 못했다(미확인).
- 그대로: `minimap-simulation.ts`·`simulation-core.ts`·`experiment-replay.ts`, 저장·링크·공유 형식, 새 의존성 없음.
- 판단 근거: 테스트는 웹 묶음 300초 제한을 고려해 새 파일·새 Vite 서버를 만들지 않고, 실제 실행을 이미 만드는 `web/tests/experiment-event-log.test.mjs`에 하위 테스트로 넣었다(package.json 변경 없음).
- 테스트(`experiment-event-log.test.mjs`, 새 하위 테스트 6개, 기존 1개 보강):
  - `LM34 minimap: the record is rebuilt from the run …`: 기록 = 실행 결과(사건·승자·프레임 수·역할), 같은 실행 두 번 같음, null·숫자·문자열·복제본·JSON 사본은 null, 앞뒤 공백 챔피언 실행은 거부되거나 그리지 않음.
  - `LM34 minimap: markers follow the time bar …`: 매 분 10명·지도 안 좌표·같은 팀 겹침 없음, 교전 참가자는 교전 지점 근처, 처치 표시 = 기록의 죽은 챔피언, 나머지는 자기 구역·자기 정글 근처, 같은 분 두 번 같은 그림, `clampMinute` 경계값.
  - `LM34 minimap: events up to the shown minute only …`: 미래 사건 없음, `END`는 끝에만, 최근 순, 지도 표시 클릭이 그 분 사건을 가리킴, 먼 곳·NaN·Infinity·반지름 0·빈 목록은 없음, 되감으면 선택 숨김, 잘못된 번호(−1·1.5·"0"·null·NaN·범위 밖) 없음.
  - `LM34 minimap: event text and detail …`: 참가 챔피언 수·처치 수 = 기록, 이름은 `nameOf`, 문구에 승률·예측·배당 없음.
  - `LM34 minimap: Canvas 2D drawing …`: 가짜 2D 문맥으로 그림 있음(지도 1 + 아이콘 10) / 없음(단순 지도·글자 10), 크기 0·음수·NaN·Infinity면 아무것도 안 그림, 주소 = Data Dragon 같은 버전, `web/public`에 미니맵 파일 없음, 패널 소스는 `getContext("2d")`만(webgl·svg·img 없음).
  - `LM34 minimap: panel renders …`: 서버 렌더링에 캔버스·설명·경계 문구·범례, 사건 버튼은 보이는 분까지만, NaN 분은 0분·큰 수는 끝 분, 믿을 수 없는 실행은 안내 문구.
  - 보강: `replay panel renders no log before a run exists`에 실행 전 미니맵 없음 단언.
  - 실행 결과: AIWS 실측값은 완료 기록 참조. 미확인: 타입 검사·lint·실제 화면(브라우저 캔버스 그리기·이미지 불러오기·클릭·모바일·다크), e2e(만들지 않음).
- 검수 1차 FAIL 반영(자동 수정 1/3):
  - 미니맵 그림 요청 끔: ROADMAP 선행 조건(운영 세션의 Riot 정책·파일 확인과 DECISIONS 기록)이 저장소에 없어서 `champion-assets.ts`에 `MINIMAP_MAP_PICTURE_APPROVED = false`를 추가했다. `minimapImageUrl()`은 승인 전 `null`을 돌려주고, 패널은 주소가 있을 때만 그림을 요청한다. 지금은 `map11.png`를 요청하지 않고 단순 지도를 그리며, '미니맵 그림은 사용 확인 전이라 단순 지도로 표시합니다.'라고 안내한다. 챔피언 아이콘은 기존 `championImageUrl` 그대로다. 그림을 켜는 일은 DECISIONS 기록 뒤 별도 승인 변경으로 한다(플래그와 테스트 한 줄).
  - 아이콘 겹침: 아이콘 반지름을 0.032에서 0.026으로, 같은 팀 배치 원 반지름(`MINIMAP_SPREAD`)을 0.03에서 0.06으로 바꿨다. 5명일 때 중심 간격 ≈0.0705, 아이콘 지름 0.052. 테스트는 좌표 중복 대신 '같은 팀 모든 쌍의 중심 거리 ≥ 아이콘 지름'을 매 분 확인한다. 교전 중 두 팀 아이콘은 닿을 수 있다(같은 팀만 보장). 구역·정글 근처 허용 거리는 0.1에서 0.12로 넓혔다(이동 0.0495 + 원 0.06).
  - 클릭 동작 통일: 새 순수 함수 `minimapChoice(record, index)` → `{ index, minute }` 또는 null. 목록 버튼과 지도 표시 클릭이 모두 `choose()`를 거쳐 선택하고 `onSeek`(= `jumpTo`, 일시정지 후 이동)를 부른다.
  - 테스트: 클릭 판정은 `hit === marker.index`로 확인한다. 새 하위 테스트 `LM34 minimap: list and map clicks share one choice …`를 추가했다. `minimapChoice` 경계값, 두 클릭 경로가 `choose()`를 쓰는지, `setSelected`가 `choose` 안에만 있는지, `key={run.runId}`와 `onSeek={jumpTo}`, `jumpTo`가 PAUSE 다음 SEEK인지를 소스 정적 검사로 본다(이 묶음에는 DOM이 없어 실제 클릭 실행은 미검증). LM34 하위 테스트는 모두 7개다.

## 2026-12-20 · LM34 미니맵 지도 그림(map11.png) 정책·파일 확인(운영 세션, 읽기 조사)

- 상태: LM34 코드(06f4715)는 `MINIMAP_MAP_PICTURE_APPROVED = false`로 지도 그림을 불러오지 않고 대체 지도만 그린다. 켜기는 대표 결정.
- 파일 확인(실측, HEAD 요청만): `https://ddragon.leagueoflegends.com/cdn/16.16.1/img/map/map11.png` → `200 OK`, `image/png`, 70985바이트. 내려받기·저장소 보관 안 함.
- 정책 원문 확인(2026-12-20 열람, 법률 자문 아님):
  - developer.riotgames.com/docs/lol — Data Dragon 자료는 "can be used by third-party developers". 패치별 압축 파일 내려받기 안내는 있으나 직접 링크 금지·허용 문구는 없음(미확인).
  - developer.riotgames.com/policies/general(2025-05-29 갱신) — 개발·홍보에 Data Dragon 자료 사용 가능, 눈에 띄는 위치에 비보증 고지 필요, 모든 제품은 개발자 포털 등록·감사 대상, 새 기능도 포털에서 감사.
  - riotgames.com/en/legal(Legal Jibber Jabber, 2018-08) — 비상업 팬 프로젝트 허용, 다만 게임·앱에서 지도·아이콘 사용은 서면 라이선스나 유효 API 키가 있어야 한다는 문구가 있음 → 두 문서가 앱 사용에 대해 엇갈림(해소 못 함).
- 판단: 지도 그림은 이미 쓰는 챔피언 아이콘과 같은 Data Dragon 자료라 위험 수준이 같다(추정). 기존 근거(`docs/SOURCE_POLICY_EVIDENCE_2026-12-07.md` §3-4 개발자 포털 등록 여부 = 대표 결정)가 해소되기 전에는 켜지 않는 것을 추천. 대체 지도로 기능은 동작.
- 대표 나중 결정: 지도 그림 켜기(플래그 + 테스트 변경) — 개발자 포털 등록 결정과 함께.

## 2026-12-20 · LM36 검수 FAIL 3회 → LM36a·LM36b 분할(운영 세션)

- LM36(대화 294) 3회 모두 대비 검사 도구 쪽 지적으로 FAIL(색 수정 자체는 반영 확인). 부분 작업은 stash "LM36 검수 FAIL 3회 부분 작업(대화 294 …)"과 `build/ref/lm36-p1/`에 보존.
- 분할: LM36a 색 수정 + CSS 색 쌍 단위 대비 검사 / LM36b 브라우저 계산 색 기반 PC·모바일 E2E, 계산 불가 영역은 통과로 세지 않고 '측정 불가'로 대표 확인. 대비 기준 4.5:1 유지.

## 2026-12-20 · LM36a 다크모드 색 수정 + 색 대비 단위 검사(LM36 분할 1/2, AIWS #295)

- 상태: 구현 끝, 검수 대기. 완료 표시는 AIWS가 한다.
- 출처: `build/ref/lm36-p1/`(LM36 부분 작업)를 파일 읽기로 보고 필요한 것만 옮겼다. 참고 폴더는 고치지 않았다. 부분 작업의 DEVELOPMENT_LOG·DEVLOG·CURRENT 본문은 옮기지 않았다(그 본문의 E2E·캡처 설명은 LM36b 몫이다).
- 색 수정(부분 작업 CSS 그대로, 기능·문구·DOM 그대로):
  - `web/app/draft-studio.css` 'Cascade repairs' 끝 LM36 규칙: 상세 분석 상단 막대 `.draft-workspace-nav`(바탕 `--studio-panel`, 버튼·링크 `--studio-raised`, 첫 링크 강조색 + 글자 #201b15), '검증 경계' 옆 버튼 `.draft-lab-boundary a`(바탕 `--studio-raised`), 팀 선택 창 `.team-chooser-sheet`(창·버튼·검색칸·placeholder·선택 칩).
  - `web/app/globals.css`: `html`·`body` 바탕 #111214, 글자 #ececea, `color-scheme: dark`(홈 소개 아래 영역). 첫 로딩 `.draft-lab-loading` 어두운 바탕·화면 높이. 인쇄는 흰 바탕·#172b49. `:root` 값 그대로.
  - `html`·`body` 변경은 전역이다. 다른 화면 영향은 미확인이다.
- 단위 검사: 새 `web/tests/color-contrast.mjs`(순수 도우미), 새 `web/tests/dark-contrast.test.mjs`(10개, `web/package.json` `test` 목록 끝에 추가).
  - CSS에서 직접 읽는다: `--studio-*` 값은 `draft-studio.css` 맨 앞 블록에서, 글자·바탕 쌍은 LM36 규칙(같은 선택자의 여러 규칙은 합치고 뒤 선언이 이김)에서, `body`·`.draft-lab-loading` 쌍은 `globals.css`에서 읽어 4.5:1 이상인지 본다. 주석과 `@media` 블록은 빼고 읽는다(인쇄 규칙 `html, body { background: white }`를 화면 `body`로 읽지 않게).
  - 글자색만 선언한 규칙(placeholder, 창·팀 버튼 안 보조 글자, 선택된 팀 안 글자)은 바탕을 주는 규칙을 표에 명시해 짝짓는다. 실제 겹침 계산(상속·우선순위)은 하지 않는다. 브라우저 계산 색은 LM36b다.
- 검수 지적 반영(문자열이 아닌 입력): 부분 작업은 머리 주석이 '잘못된 입력은 null'이라고 했지만 `effectiveBackground(null)`은 페이지 색, `requiredRatio("24")`는 3(문자열을 숫자로 바꿈), `toColor`는 `new String`·클래스 객체·Map도 객체 검사로만 걸렀다. 이번에는 동작을 정하고 주석·단언을 같게 했다.
  - `parseColor`: 문자열만. 문자열이 아니면 항상 null(유효한 색 객체도 null — 객체는 `toColor`가 읽는다). `rgb()` 숫자는 십진수만(`0x10`·`1e2` 거부).
  - `toColor`: 색 문자열 또는 일반 객체(`Object.prototype`/null 프로토타입)의 숫자 `r·g·b`(0~255)·`a`(0~1, 없으면 1)만. 새 객체를 돌려준다. 숫자·불리언·BigInt·Symbol·함수·배열·Map·Date·`new String`·클래스 객체·문자열/불리언 채널·NaN·±Infinity·−1·256·범위 밖 알파는 null.
  - `compositeOver`·`relativeLuminance`·`contrastRatio`: `toColor`가 거부한 값이면 정확히 null.
  - `effectiveBackground`: 층 목록이 undefined/null이면 층 없음(페이지 색), 그 밖의 배열 아닌 값은 null. 페이지 색 생략(undefined)은 기본값 #111214, null 등 거부 값은 null. 결과는 늘 불투명.
  - `requiredRatio`: null을 돌려주지 않는다(기준값이라). 크기가 유한한 양수 숫자가 아니면(문자열 "24" 포함) 엄격한 4.5, 굵기가 숫자가 아니면 굵지 않음으로 본다. 부분 작업의 `Number()` 변환을 없앴다. 참고 폴더의 E2E는 `Number.parseFloat`·`Number.parseInt`로 만든 숫자를 넘긴다(파일 읽기로 확인, 실행은 LM36b).
- 옮기지 않음(LM36b): `analyseCapturePixels`·`regionColor`·`colorDistance`(캡처 분석)와 그 단위 테스트 3개, `e2e/dark-mode-contrast.spec.mjs`. LM36b가 캡처 비교 방식과 함께 다시 정한다.
- 판단 근거: 4.5:1 기준(`AA_BODY_TEXT`)·큰 글자 3:1 규칙은 그대로다. 도우미가 예전에 받던 문자열 숫자를 이제 4.5로 보는 것은 더 엄격한 쪽이라 통과하던 쌍이 느슨해지지 않는다.
- 테스트 이름(10개): `contrast helpers follow WCAG on known pairs` · `parseColor takes strings only and returns null for every non-string input` · `toColor accepts colour strings and plain {r, g, b, a} objects and nothing else` · `every helper built on toColor returns exactly null for what toColor rejects` · `effectiveBackground: no stack is the page colour, a non-array stack is null, layers flatten onto the dark page` · `requiredRatio is never null: non-number sizes and weights get the strict 4.5` · `studio tokens are declared in draft-studio.css and every text token meets 4.5:1 on every surface` · `text and background colours declared in the LM36 studio rules meet WCAG AA 4.5:1` · `bright-theme white bars, buttons and sheets are overridden inside the studio` · `page shell and first-load fallback are dark and readable; print and brand tokens stay as before`.
- 실행 결과: AIWS 실측값은 완료 기록 참조. 이 세션에서는 테스트를 실행하지 않았다(지시). 미확인: 실제 화면·인쇄 결과·타입 검사·lint·실제 대비 수치.
- 교차 검수 1차 FAIL 반영(자동 수정 1/3, F1~F7):
  - 정정: 위 `effectiveBackground`의 '결과는 늘 불투명'은 맞았지만 계산이 틀렸다. 투명한 페이지 색을 그대로 아래 색으로 썼고, `compositeOver`가 아래 색의 알파를 무시했다. 그래서 완전히 투명한 페이지 색이 결과를 물들였다(예: 투명한 빨강 위 흰색 50% → (255, 127.5, 127.5)).
  - `compositeOver`: 두 알파를 모두 세는 source-over로 바꿨다. 결과 알파 = 위 + 아래·(1 − 위). 한쪽이 불투명하면 정확히 1이다. 둘 다 투명하면 투명한 검정이다. 아래가 불투명할 때의 값은 예전과 같다.
  - `effectiveBackground`: 페이지 색이 반투명이면 먼저 `PAGE_COLOR`(#111214) 위에 합성해 불투명하게 만든 뒤 층을 합성한다. 위 예는 (136, 136.5, 137.5)다.
  - 테스트: `effectiveBackground: …`에 투명 페이지 + 반투명 층, 반투명 페이지 + 반투명 층 2개(기대값을 손으로 계산), '늘 불투명' 3건을 더했다. 새 테스트 `compositeOver counts the bottom colour's alpha (source-over)`를 더해 모두 11개다(위 '10개'는 이 회차 전 기준).
  - CSS 쌍 검사의 결과는 바뀌지 않는다. 검사하는 바탕은 모두 불투명 토큰이나 불투명 색이다.
  - 미확인(F3·F4): 실제 화면·인쇄·브라우저 계산 대비는 LM36b 범위다. 참고 폴더는 이번에도 편집하지 않았다. 편집 도구 기록으로만 확인했고, 해시 비교는 하지 않았다.

## 2026-12-20 · LM36b 검수 FAIL 3회 → LM36c 분할(운영 세션)

- LM36b(대화 296) FAIL 3회. 지적이 회차마다 좁아짐(1회차 한 점 검사·opacity 합성·목록 보존 / 2회차 세 점 검사 빈틈 / 3회차 1px 이하 겹침 제외·의사 요소 범위). 4.5:1 유지와 측정 불가 분리는 검수에서 확인됨.
- 부분 작업은 stash "LM36b 검수 FAIL 3회 부분 작업(대화 296 …)"과 `build/ref/lm36b-p1/`에 보존. LM36c에 3회차 지적 4건만 남김.

## 2026-12-20 · LM36c 검수 FAIL 3회 → LM36d 방식 변경(운영 세션)

- LM36c(대화 297) FAIL 3회. 1px 허용 오차 제거·1px 이하 회귀는 검수에서 확인됨. 남은 지적은 모두 의사 요소 범위 입증의 새 반례(명시·최소 크기 넘침 → 반올림·조상 scale → 의사 요소 zoom·float 왼쪽 넘침).
- 근본 원인: 기하 계산으로 그려지는 범위를 입증하는 방식은 CSS 경우의 수가 끝이 없음. 앱 CSS의 의사 요소 33곳에는 그림·그라데이션 배경이 없음(운영 세션 grep 확인).
- LM36d: 글자만 숨긴 화면 캡처로 배경 균일성을 직접 확인하고, 다르면 측정 불가로 분류하는 방식으로 변경. 4.5:1과 '측정 불가는 통과 아님'은 유지. 부분 작업은 stash와 `build/ref/lm36c-p1/`에 보존.

## 2026-12-20 · LM36d 다크모드 대비 E2E 마무리 — 배경 균일성 화면 검사(LM36c 분할, AIWS #298)

- 상태: 구현 끝, 검수 대기. 완료 표시는 AIWS가 한다.
- 출처: `build/ref/lm36c-p1/`(E2E 파일 3개, `color-contrast.mjs`·`dark-contrast.test.mjs`, `lm36c-partial.diff`)를 파일 읽기로 열어 제자리로 옮겨 썼다. git은 쓰지 않았다. 참고 폴더는 고치지 않았다(편집 도구 기록으로만 확인, 해시 비교 안 함). LM36b·LM36c 부분 작업의 DEVELOPMENT_LOG·DEVLOG·CURRENT 본문은 옮기지 않고 지금 코드에 맞춰 이 항목에 새로 적었다. LM36b·LM36c 코드가 저장소에 들어가는 것은 이번이 처음이다.
- 판정 방식(LM36b·LM36c에서 그대로 온 것):
  - 색은 브라우저 계산값(getComputedStyle). 4개 영역(첫 로딩, 홈 소개 아래, 상세 분석 상단 막대, '검증 경계'와 옆 버튼)의 보이는 글자마다 글자색과 불투명도 사슬(요소 → `<html>`)을 모으고, `paintTextOnChain`이 opacity를 묶음 전체에 적용해 대비를 계산한다. 기준 4.5:1(`AA_BODY_TEXT`), 글자 크기와 관계없이 같다.
  - 측정 불가(통과로 세지 않음): 글자 아래 그림·그라데이션, 요소 자신이나 비치는 조상의 ::before/::after가 색·그림을 칠함, 필터·혼합 효과, 페이지 바탕 반투명, 조상이 아닌 다른 요소(그림·배경)가 어느 글자 줄과 조금이라도 겹침(너비·높이 > 0, 허용 오차 없음 — LM36c), 줄마다 세 점(왼쪽·가운데·오른쪽) 검사에서 화면 밖·다른 요소가 위·아래에 칠함.
  - PC(1440×1000)·모바일(390×844) 판정이 영역·항목마다 같아야 한다. 측정 불가 목록은 `lm36b-unmeasurable-list.{json,md}`로 첨부하고, 캡처 전에 목록에 넣는다.
- LM36d 바꾼 것:
  - ① 배경 균일성 화면 검사(`dark-contrast-sampler.mjs` `captureUniformity`): 대비를 계산한 글자마다 그 요소의 글자만 숨긴다(인라인 `!important`로 color·-webkit-text-fill-color·stroke·decoration·emphasis·caret 색 transparent, text-shadow none, transition none; placeholder는 도우미 스타일 시트). 자식 요소와 그 요소의 ::before/::after는 계산된 글자색으로 고정해 그대로 둔다. 숨김이 실제로 적용됐는지 다시 읽어 확인한다. 글자 줄 사각형(폼 칸은 테두리·안쪽 여백을 뺀 내용 상자)마다 닿는 모든 화면 픽셀(왼쪽·위 내림, 오른쪽·아래 올림, 늘리거나 줄이지 않음)을 `page.screenshot({ clip, scale: "device", animations: "disabled", caret: "hide" })`로 찍고 Node에서 PNG를 풀어(`png-pixels.mjs` `decodePng`) 모든 픽셀을 계산한 배경색과 비교한다(`backgroundUniformity`). 한 픽셀이라도 채널당 1 넘게 다르면 `background-not-uniform`, 캡처·해독 실패·줄 상자 화면 밖·숨김 실패는 `background-capture-failed`. 둘 다 측정 불가다(`applyBackgroundCheck`). 끝나면 손댄 요소의 `style` 속성을 원래 문자열 그대로(없던 것은 제거) 되돌리고 도우미 속성·시트를 지운다. 되돌리기 자체가 실패하면 `capture-restore-failed`를 목록에 넣고 다시 던진다(이후 항목이 바뀐 화면에서 재지 않게).
  - ② 삭제: LM36c의 의사 요소 범위 기하 입증 코드(`pseudoExtent`·`absoluteBox`·`containingBlock`·`unscaledChain`·`clipBox`·`grow`·inset·크기·반올림·zoom·float 분기)와 이유 `pseudo-element-extent-unknown`. 의사 요소는 겹침 후보(`overlapBlock`)에서도 뺐다(상자를 읽을 수 없고, 글자 줄에 닿으면 ①이 잡는다). 그림·배경을 칠하는 요소의 겹침 검사, 세 점 검사, 요소 자신·비치는 조상의 칠하는 의사 요소 차단은 그대로다. 불투명 배경 뒤 조상의 의사 요소는 더 이상 따로 막지 않는다(글자 줄에 닿으면 ①이 잡는다).
  - 허용 오차 1의 근거: 계산 배경은 실수(예: #111214 위 흰색 opacity 0.6 → 159.8, 160.2, 161)라 8비트 화면 픽셀과 정확히 같을 수 없다. 브라우저는 알파를 8비트로 저장하고(반투명 층 하나에 채널 오차 ≤ 0.5) 결과를 반올림한다(≤ 0.5). 이것은 오차 상한 설명이고 전수 계산은 아니다. 단위 테스트는 표본 계산(채널 쌍 6개 × 알파 0~1의 0.001 간격)으로 최대 오차가 1 이하이고 0.5보다 큼(0으로는 안 됨)을 확인하고, 브라우저 회귀가 반투명 패널(0.07 흰색, opacity 0.6) 줄의 실제 화면이 1 이내임과 1 차이 조각은 통과·2 차이 조각은 `background-not-uniform`임을 확인한다. 반투명 층이 여럿이라 1을 넘으면 측정 불가가 된다(통과로 새지 않음).
  - ③ 회귀 테스트(대화 297 반례, `dark-mode-contrast-sampler.spec.mjs`): 명시 height·min-height 넘침(0.5px), 소수 크기 호스트(20.6px)·fixed, 조상 scale(2), width·min-width 넘침(0.3px), 의사 요소 자체 zoom(2), 오른쪽 float 왼쪽 넘침(0.5px). 모두 세 검사점에 걸리지 않고 호스트 상자와도 안 닿게 놓았고, 각 경우 가드(호스트 상자 비접촉, 글자 줄 끝 0.25px 띠에서 elementsFromPoint가 호스트를 찾음, 세 점에서는 못 찾음)를 먼저 확인한 뒤 `background-not-uniform`을 단언한다. 들어맞는 크기 대조군은 통과다.
  - 정정(LM36c 부분 작업과 달라진 기대값): transform·음수 inset·relative로 글자 위로 옮긴 ::after(moved·inset·offset)는 `pseudo-element-extent-unknown` → 왼쪽 검사점이 잡는 `pseudo-element-background`. 멀리 옮긴 ::after(far)는 글자 아래에 없으므로 측정 불가 → 통과. size·bound 경우는 `pseudo-element-background`/`pseudo-element-extent-unknown` → `background-not-uniform`. LM36c 1차 경계(+1px)·소수점 판정 가드는 지웠다(그 코드가 없어졌으므로).
- 파일: `web/tests/color-contrast.mjs`(LM36b·LM36c 판정 도우미 + LM36d `CHANNEL_TOLERANCE`·`backgroundUniformity`·`applyBackgroundCheck`), 새 `web/tests/png-pixels.mjs`(의존성 없는 PNG 해독: 8비트 RGB·RGBA, 비인터레이스, 필터 0~4, CRC 확인, 4096×4096 초과·깨진 입력은 `decodePng: …` 오류), `web/tests/dark-contrast.test.mjs`(LM36a 11개 + LM36b 4개 + LM36c 1개 + LM36d 4개 = 20개), 새 `web/tests/e2e/dark-contrast-sampler.mjs`·`dark-mode-contrast-sampler.spec.mjs`(15개, desktop 프로젝트만, mobile-width에서는 테스트마다 건너뜀으로 셈)·`dark-mode-contrast.spec.mjs`(1개, desktop에서 PC·모바일 둘 다). `web/package.json`은 바꾸지 않았다(`dark-contrast.test.mjs`는 LM36a에서 이미 목록에 있음).
- 한계(측정 못 하거나 보수적으로 측정 불가가 되는 것):
  - 배경색과 채널당 1 이내로 다른 칠, 글자 위에 정확히 배경색으로 칠한 덮개는 화면으로 구분하지 못한다.
  - 숨기는 것은 그 요소 자신의 글자뿐이다. 자식 요소 글자나 장식의 잉크가 그 요소의 글자 줄 사각형에 들어오면 측정 불가가 된다(통과로 새지는 않음). 조상에서 전파된 밑줄 등 장식, `::first-letter`/`::first-line`에 따로 준 글자색도 숨겨지지 않아 측정 불가가 된다.
  - 앱 4개 영역에서 위 이유로 측정 불가가 몇 개 생기는지는 미측정이다(대표 확인 목록에 남는다).
  - 세 점·겹침 검사와 화면 검사는 같은 순간의 화면이 아니다. 검사 사이 애니메이션·지연 로딩으로 바뀐 화면은 다르게 판정될 수 있다(미검증).
- 판단 근거: 기하 계산으로 범위를 입증하는 방식은 CSS 경우의 수가 끝이 없어(LM36b·LM36c 3회씩 새 반례) 실제로 그려진 결과를 보는 쪽으로 바꿨다. 대비 수치는 계속 계산 색으로 내고, 화면은 '계산이 맞는 바탕 위인가'를 거르는 데만 쓴다. 캡처 영역을 1px 늘리면 바탕 상자에 꼭 맞는 글자(F6 흰 패널)가 늘 측정 불가가 되어 늘리지 않고, 대신 회귀 테스트의 칠 경계를 정수 px·글자 줄 경계를 소수 px에 두어 0.3~0.5px 겹침이 반드시 찍힌 픽셀 하나를 덮게 했다.
- 실행 결과: AIWS 실측값은 완료 기록 참조. 이 세션에서는 테스트를 실행하지 않았다(지시). 미확인: E2E 통과 여부, Chromium이 의사 요소 zoom과 넓은 오른쪽 float를 위처럼 배치하는지(가드가 실패하면 테스트가 실패로 드러남), 반투명 패널 실제 화면 오차, 앱 영역의 측정 불가 수, lint.

### LM36d 교차 검수 1차 FAIL 반영(자동 수정 1/3, F1~F9)

- F1·F7 `currentColor` 비글자 칠: 글자색을 transparent로 바꾸면 `border-left: 20px solid currentColor`처럼 색을 따라가는 테두리도 사라져, 글자 줄에 들어온 테두리를 못 보고 통과할 수 있었다. `hideItemText`가 숨기기 전에 요소 자신의 `background-color`·`background-image`·네 테두리 색·`border-image-source`·`outline-color`·`box-shadow`·`column-rule-color`·`accent-color` 계산값을 읽어 인라인 `!important`로 고정하고, 숨긴 뒤 같은 값인지 다시 확인한다(다르면 "a non-text paint of the element changed" → `background-capture-failed`). 계산값에 currentColor가 남으면(예: 그라데이션 안) 고정할 수 없어 캡처하지 않는다(측정 불가). 회귀: 테두리 위로 `text-indent: -10px`로 들어간 글자 → `background-not-uniform`, 찍는 동안 테두리 색이 원래 글자색이었는지 확인, 들여쓰기 없는 대조군 → 통과.
- F2·F8 변형된 입력란: 내용 상자를 화면 상자에서 CSS 테두리·여백(변형 전 값)을 빼 구했기 때문에 scale(0.5)에서 내용 상자 앞부분이 빠졌다. 입력란 자신이나 조상에 이동이 아닌 transform·rotate·scale·zoom이 있거나 화면 상자와 offsetWidth/Height가 1px 넘게 다르면 "form field is scaled, rotated, skewed or zoomed" → `background-capture-failed`. 회귀: 안쪽 그림자가 내용 상자 앞 2px에 칠해진 입력란 — 변형 없음·이동만 → `background-not-uniform`, 자신 scale(0.5)·조상 scale(0.5) → `background-capture-failed`, 그림자 없는 대조군 → 통과.
- F4·F9 되돌리기 실패: `restoreText`가 노드마다 따로 시도하고(하나가 실패해도 나머지는 되돌림) 실패가 있으면 "restore failed for N of M nodes"를 던진다. `checkRegion`이 `capture-restore-failed`를 목록에 넣고 영역 보고에 `samplingError`를 쓰고 다시 던져 그 영역의 다음 항목을 재지 않는다. 회귀: 저장 목록에 깨진 항목을 넣어 실패를 주입 → 거부, 화면 캡처 1번만, 목록 항목 1개, 실제 노드의 `style`·도우미 속성·시트는 원래대로.
- F5 정정: 허용 오차 근거는 "전수 계산"이 아니라 "오차 상한 설명(알파 양자화 ≤ 0.5 + 반올림 ≤ 0.5)과 표본 계산(채널 쌍 6개 × 알파 0.001 간격)"이다. `color-contrast.mjs` 계약 주석과 단위 테스트 주석도 고쳤다.
- F6: E2E 통과는 이번에도 미확인(테스트는 AIWS가 실행).
- 테스트 수: `dark-mode-contrast-sampler.spec.mjs` 15 → 18개. 단위 테스트 20개 그대로.
- 한계 추가: 고정하는 비글자 칠은 위 11개 속성뿐이다(목록 밖의 다른 칠이 글자색을 따라가면 숨김과 함께 사라질 수 있음, 미검증). 글자 요소(입력란 아님)는 변형돼도 줄 상자의 바깥 사각형을 찍어 더 넓게 보므로 통과로 새지 않는다. 회전된 입력란은 세 점 검사 결과가 배치에 따라 달라 회귀에 넣지 않았다(규칙상 `background-capture-failed`, 미검증).
- 판단 근거: 변형된 입력란의 내용 상자를 변형 행렬로 계산하는 대신 측정 불가로 둔 것은, 앱 4개 영역에 변형된 입력란이 없을 가능성이 높고(미확인) 기하 계산을 다시 늘리면 LM36c와 같은 반례가 생기기 때문이다.

### 2026-12-20 · pmi-launch(Banpix) · 운영 세션(Claude Code) · 전체 E2E 실제 실행 + LM41a~e 등록
- 목적: 대표 질문("완성됐어? 테스트해봐")에 답하려고, LM8 사람·실기기 검사 전에 에이전트가 할 수 있는 자동 E2E를 먼저 실제로 돌림.
- 실행(실제 실행, Mock 아님): `web/`에서 `npm run test:e2e -- --reporter=line`(Pages 빌드 + Playwright, PC 1440×1000·모바일 폭 390×844, workers 1). 시작 전 여유 RAM 8GB·Hub 실행 작업 0.
- 결과: **389 통과 · 35 실패 · 20 건너뜀, 108분 3.8초, 종료 코드 1**. 로그 `build/e2e-20261220/run.log`, 실패 자료 `build/e2e-20261220/test-results/`(Git 무시).
- 실패 묶음(원인 판정은 미확인 — 각 작업에서 판정):
  - 다크모드 대비 6건(데스크톱): LM36d 자체 E2E. LM36d 커밋 때 "실제 앱 E2E 통과 미확인"으로 남긴 부분이 실제로는 실패로 확인됨 → LM41a.
  - 역할 배정 기대값 불일치 7종(PC·모바일 폭 12건) → LM41b.
  - 드래프트 방 6종(PC·모바일 폭 12건, "현재 밴픽으로 방 만들기" 버튼 없음·시간 초과) → LM41c.
  - 클럽 두 탭 동시 저장 1건·느린 부속 파일 2건 → LM41d.
- 대표 결정 8(다크모드 측정 불가 캡처 직접 확인): `dark-mode-contrast.spec.mjs:32`가 "route.continue: Route is already handled!"로 먼저 실패해 측정 불가 목록·캡처가 만들어지지 않음 → LM41a에 포함.
- 발생한 문제: 전체 E2E가 추적 캡처 PNG 46개(`docs/captures/`)를 다시 써서 작업 트리가 더러워짐. 새 파일은 `build/e2e-20261220/captures-new/`로 옮기고 `git restore -- docs/captures`로 원래대로 되돌림(목록 `build/e2e-20261220/rewritten-captures.txt`) → LM41e.
- 판단: 체인의 커밋 전 테스트는 단위 테스트뿐이라 E2E 회귀가 쌓여도 잡히지 않음(원인 추정, 미확인). LM10 의존에 LM41a~d 추가.
- 승인 검사: LM41d 줄은 테스트 파일 설명 속 '공개' 단어로 승인 필요로 잡힘 — 단어를 바꿔 피하지 않고 그대로 두고 대표 결정 목록에 올림.
- 미해결: LM41a~e 수정, 수정 뒤 해당 E2E 재실행(운영 세션), 종료 코드 처리(대표 결정 9, 운영 세션 판단 위임).

### 2026-12-20 · pmi-launch · 운영 세션 · LM41a 검수 FAIL 3회 → LM41a2 분할
- 대화 302: 1·2회차 지적(기존 파일 교체, 여러 파일 일관성, scaled 원인 단정 정정, 링크·정션, 완료 표시 원자성)은 반영, 3회차 남은 지적은 기록 루트 상위 경로 정션 검사 누락 하나.
- 부분 작업: git stash "LM41a 검수 FAIL 3회 부분 작업(대화 302 …)", 사본 `build/ref/lm41a-p1/`. 다크모드 E2E 실제 통과는 미확인(커밋 뒤 운영 세션이 실행).

## 2026-12-18~12-20 · OE 2025 과거 연도 CSV 재시도 결과(운영 세션, 2026-12-17 대표 승인 수집)

- 실행: `fetch-oe --year 2025 --historical-usage-only`, 하루 1회(진단 도구 `oe_diag.py`로 응답 종류만 기록, 원본 저장 없음).
- 결과(실측):
  - 12-18 20:07 — Google Drive "Quota exceeded" HTML, `SOURCE_UNAVAILABLE`, `network_collection_performed: true`.
  - 12-19 16:21 — 도구 자체 대기 `RATE_LIMITED`(네트워크 요청 없음, 실패일로 안 셈). 20:17 — 같은 "Quota exceeded" HTML(2040바이트).
  - 12-20 20:23 — 여유 RAM 6.21GiB(기준 6.7 미달)로 1시간 연기(요청 없음). 21:23 — 같은 "Quota exceeded" HTML(2040바이트, `mentions_quota: true`, 바이러스 검사 페이지 아님), 종료 코드 4.
- 판정: 3일 연속 제공처 사용량 초과 → 승인된 재시도 종료. 추가 재시도·다른 경로는 대표 결정.
- 참고: hosted-oe-sync 실패 조사는 LM40·LM40a로 이미 완료(12-04~12-07 9회 연속 실패, 현재 disabled_manually) — 새 작업 등록 안 함.

## 2026-12-21 · LM41b 역할 배정 기대값 불일치 E2E 수정(AIWS #309)

- 근거 자료: `build/e2e-20261220/run.log`의 실패 메시지와 `test-results/*/error-context.md`, 코드 읽기. 이 세션이 연 `draft-result-simulation-link-review` 실패의 error-context에는 실패한 선택 상자(`나르` 선택됨)만 있었다. 다른 실패(예: `experiment-baseline-inputs-review`)의 error-context에는 화면 구조(Page snapshot)가 들어 있다는 검수 지적이 있다. 이 세션은 그 파일들을 모두 열어 보지 않았다(미확인). 이 세션은 명령을 실행하지 않았다(E2E 재실행은 운영 세션).
- 판정: 실패 7종(PC·모바일 폭 각 7건, 운영 세션 기록의 '12건'은 로그 기준 14건) 모두 **테스트가 낡음**. 앱 결함은 찾지 못했다.
  - 공통 원인 ①(6종): LM28이 설계대로 확정된 픽마다 AI 추천 라인을 넣는다. `draft-lab.tsx`가 화면 역할(`effectiveRoles`, 직접+AI)을 시뮬레이션 준비 패널에 넘긴다. 로스터 10명이 차 있으면 그 입력이 준비 완료(`readyInput`)가 된다. A/B 비교는 그 입력의 역할로 기준 A·현재 B를 고정한다(`draft-comparison-panel.tsx` `current`). LM28 개발일지가 "시뮬레이션 준비 탭에서 만드는 입력에는 이제 AI 추천 역할도 들어간다"고 적었고, A/B 비교는 '직접 배정만 쓰는' 목록(저장·공유 링크·친구 방·결과 이미지·리캡·픽 변경 비교)에 없다. 그런데 아래 테스트는 '20개를 끝내면 역할이 비어 있다'를 전제했다. LM28은 e2e 5개를 고쳤지만 이 파일들은 고치지 않았다.
    - `ab-player-evidence.spec.mjs:87`: 기준 A에 AI 역할이 들어가 `recorded`.
    - `draft-result-simulation-link-review.spec.mjs:36` 2건: 준비 탭 선택값이 AI 추천 챔피언(`Gnar`).
    - `observation-continue.spec.mjs:57·127`: 역할이 이미 다 차 있어 '빠진 역할'로 초점이 가지 않는다. 같은 파일의 '역할 완료 → 확인란 초점' 테스트(146)는 통과했으니, 이어가기 이동은 정상이다.
    - `roster-workshop.spec.mjs:148`: 내보낸 v3 파일의 `baseline_a.champion_roles`가 두 팀 AI 역할(로그 원문의 팀 2개 × 5역할).
  - 원인 ②(`experiment-baseline-inputs-review.spec.mjs:44`): LM28과 관계없다. 예시 입력은 역할 10개를 직접 정한다(`simulation-example.ts`). 테스트는 손대지 않은 레드 팀 가정값을 0으로 적어 두었다. 하지만 LM20b부터 손대지 않은 팀 입력은 밴픽 제안값을 따른다(`experiment-replay-panel.tsx` 119–122행). 기준 A 불러오기는 A 실행의 두 팀 값을 모두 넣는다(`experiment-baseline-inputs.ts` `planBaselineInputs`). 받은 0.4는 레드 라인 제안값(PLAYER_OBSERVED, 0.1×관측 4건)이다. 같은 값이 실행 #1에도 쓰였다고 판단했다(추정, 화면 미확인). 0.4는 두 팀 값 말고는 다른 곳에서 들어올 수 없다. 그래서 '불러오기가 A 값을 못 넣는' 결함은 아니다.
- 고친 것(테스트):
  - 새 도우미 `web/tests/e2e/readiness-roles.mjs`:
    - `clearReadinessRoles`: 사용자처럼 준비 탭에서 '챔피언 선택'(빈 값)을 골라 10칸을 비운다. 팀마다 최대 5번이다. 직접 비운 픽은 다시 추천되지 않지만, 남은 AI 픽이 다른 라인으로 옮겨 갈 수 있다. 그래서 매번 '아직 찬 칸'을 다시 찾고, 찬 칸 수가 줄어든 것을 확인한다. 끝에는 10칸이 모두 빈 값인지 단언한다.
    - `expectReadinessRolesArePicks`: 각 팀 5칸 값이 그 팀 픽 5개와 정확히 한 번씩 같다.
    - 파일 이름이 `.spec`이 아니라 Playwright가 테스트로 수집하지 않는다.
  - `ab-player-evidence`: 기준 A를 고정하기 전에 역할을 비우고, '입력 준비 완료'가 없는지 확인한다. 뒤의 '역할 없는 A → 역할 배정 → A 교체' 흐름은 그대로다.
  - `draft-result-simulation-link-review`: 준비 탭이 같은 픽을 보이고 값은 AI 추천 라인임을 새로 단언한다(`toHaveValue("")` 대신). 그 상태에서 재생 영역이 없는지(자동 실행 안 함)를 먼저 확인한다. 그다음 역할을 비우고 실행 버튼이 꺼졌는지, 역할 배정 안내 이동을 확인한다(기존 단언 그대로).
  - `observation-continue` 57·127: 20개를 끝낸 직후 역할을 비우고 진행한다. 127은 비운 뒤 준비 칸을 접는다.
  - `roster-workshop` 148: `champion_roles`가 null이라는 단언을 바꿨다. 이제 두 팀 id만 있고, 팀마다 5역할이며, 값이 그 팀 픽 5개(대소문자 무시)인지 단언한다. 원래 주석 "never inferred"는 LM28 뒤로 맞지 않는다. A/B 비교 패널은 픽 순서로 추정하지 않고, 준비 입력의 역할을 그대로 쓴다.
  - `experiment-baseline-inputs-review`: `start`가 실행 #1 직전 입력 6개를 기록해 돌려준다(첫 값 1e-7, 6개 단언 포함). 44행 테스트는 실행 B 전에 두 팀 입력 6개를 모두 -1~1 안에서 A와 다른 값으로 바꾸고, 화면 값이 바뀌었는지(6개 모두 A와 다름) 단언한다. 그 뒤 불러온 값 6개 전체가 A 기록과 같은지 비교한다. 그래서 불러오기가 어느 한 값(레드 팀 포함)이라도 빠뜨리면 B 값이 남아 실패한다(검수 1차 F1·F3·F5 반영, 미실행·미검증).
- 앱 코드: `draft-comparison-panel.tsx`의 `readyInput` 설명 주석만 고쳤다(예전 "explicit roles"를 "직접+AI 추천(LM28)"으로). 동작은 그대로다.
- 바꾸지 않음: 제품 동작, 다른 e2e, 단위 테스트, package.json, 시간 제한.
- 새 테스트 함수: 0개(기존 테스트 7개의 단계·단언 수정, 도우미 2개).
- 실행 결과: AIWS 실측값은 완료 기록 참조. 이 세션 미실행이라 수정 후 통과는 미확인이다. 운영 세션이 5개 파일을 PC·모바일 폭으로 다시 돌려 확인한다.
- 미확인: 준비 탭 '빈 값' 선택이 모바일 폭에서도 같은 변경 이벤트를 내는지(같은 방법은 `simulation-player-evidence.spec.mjs:230`이 이미 씀). 실행 #1 레드 제안값이 0.4였는지(화면 미확인, 새 단언이 실제 값으로 비교함).
- 판단 근거: 낡은 테스트의 "역할 없음" 흐름(근거 요청 안내·초점 이동·역할 없는 A)은 지금도 사용자가 역할을 비우면 생기는 제품 경로다. 그래서 기대값을 지우지 않고, 사용자처럼 역할을 비우는 단계를 넣어 그 경로를 계속 검사한다. 픽을 끝낸 직후의 새 기본 상태(AI 라인)는 `draft-result`·`roster-workshop`에서 따로 단언한다.

## 2026-12-21 · LM41c 드래프트 방 E2E 실패 수정(AIWS #310)

- 근거 자료: `build/e2e-20261220/run.log`, 실패 폴더 `draft-room-creation-consen-65952-…-desktop/error-context.md`, 코드 읽기. 다른 11개 실패 폴더의 error-context는 열지 않았다(미확인). 이 세션은 명령을 실행하지 않았다.
- 실패 범위(로그 확인): `draft-room.spec.mjs` 45·149·184·195·207·231행 6개 × PC·모바일 폭 = 12건. 12건 모두 `.draft-room` 안의 '현재 밴픽으로 방 만들기' 버튼을 기다리다 시간 초과다. 45·195·231은 공용 `create`(40행)에서, 149·184·207은 본문 160·188·221행에서 멈췄다.
- 판정: **테스트가 낡음**(테스트 대상 설정이 낡음). 앱 결함은 아니다.
  - 화면(error-context): '친구와 밴픽' 접기 안에 "실시간 대전 준비 중 · 지금은 아래 링크 보내기 이용"만 있고 버튼이 없다.
  - 코드: `draft-room-panel.tsx` 49행이 빌드 변수 `VITE_DRAFT_ROOM_ENDPOINT`로 방 주소를 읽고, 111행은 주소가 없으면 그 안내만 보인다. 기본 빌드(`build:pages`)에는 이 변수가 없다.
  - 의도라는 근거: `rendered-html.test.mjs` "launch checklist: room entry stays 'preparing' …"가 이 안내와 '방 만들기' 버튼이 없음을 단언한다. `REALTIME_DRAFT_ROOM_RESULT_2026-11-18.md`에 "일반 빌드는 endpoint가 없어서 실시간 방 준비 안내와 기존 링크 공유를 제공한다"고 적혀 있다. 스펙 머리 주석도 "Parent runner supplies a real room endpoint"다.
  - 이 스펙에는 전용 설정이 이미 있다: `playwright.room.config.mjs`(`npm run test:room:e2e`). 이 설정은 방 서버 `dist-room/server.mjs`(4271)와 방 전용 빌드 `dist-room-pages`(4192)를 띄운다. 그런데 기본 `playwright.config.mjs`에는 `testIgnore`가 없어서 같은 파일을 4190 일반 빌드로도 돌렸다. 같은 판정이 이미 2026-12-07 LM8·2026-12-10 기록에 있다(방 주소 포함 빌드로 `test:room:e2e` 10/10 통과, 당시 기록값). 설정은 그때 정리되지 않았다.
- 고친 것:
  - `web/playwright.config.mjs`: `testIgnore: "draft-room.spec.mjs"`와 이유 주석을 넣었다. 이제 `npm run test:e2e`는 이 파일을 모으지 않는다. 다른 스펙의 수집은 그대로다.
  - `web/playwright.room.config.mjs`: `...base`로 위 건너뛰기를 물려받지 않도록 `testIgnore: []`를 넣었다. `testMatch`·서버·주소는 그대로다.
  - 새 `web/tests/e2e-config-split.test.mjs`(1개, package.json `test` 끝): 두 설정을 불러와 기본 설정은 방 스펙만 건너뛰고(`testMatch` 없음), 방 설정은 건너뛰기가 비어 있고 방 스펙만 모으며, 주소가 다르고 방 서버를 띄우는지 확인한다.
- 바꾸지 않음: `draft-room.spec.mjs` 본문·기대값, 제품 코드, 방 서버, 시간 제한, 다른 E2E. 외부 방 서버를 띄우거나 외부 서비스에 연결하지 않았다.
- 새 테스트 함수: 1개(`LM41c default e2e config skips the room spec and the room config runs only it`).
- 실행 결과: AIWS 실측값은 완료 기록 참조. 이 세션 미실행이라 통과는 미확인이다.
- 운영 세션 확인 방법: 기본 설정에서 방 스펙이 0개로 모이는지는 `npx playwright test --list draft-room.spec.mjs`로 본다. 방 기능 자체는 방 주소를 넣은 `dist-room-pages` 빌드를 만든 뒤 `npm run build:room` → `npm run test:room:e2e`로 확인한다(로컬 loopback 서버만 씀). `dist-room-pages`를 만드는 명령은 package.json에 없다(기존 그대로, 미확인).
- 판단 근거: 방 기능이 꺼진 것은 기본 빌드의 의도이고, 전용 설정이 이미 있다. 그래서 기대값을 현재 화면에 맞추지 않고, 기본 설정이 이 파일을 모으지 않게만 정리했다.

## 2026-12-21 · LM41e E2E 실행이 추적 캡처를 덮어쓰는 문제 정리(AIWS #312)

- 근거: 2026-12-20 운영 세션 기록(전체 E2E가 `docs/captures/` 추적 PNG 46개를 다시 씀, 목록 `build/e2e-20261220/rewritten-captures.txt`). 이 세션은 그 목록 파일과 `captures-new/`를 열지 않았다(미확인). 대신 `web/tests/e2e/*.spec.mjs`를 grep해 `docs/captures/`에 쓰는 스펙 13개를 찾았다. 46개가 이 13개에서 나왔는지 파일 단위 대조는 미확인이다.
- 원인: 스펙 13개가 캡처 폴더를 `new URL("../../../docs/captures/<이름>/", import.meta.url)`로 직접 정해, 실행할 때마다 추적 파일을 같은 이름으로 다시 썼다. `solo-release-journey.spec.mjs`는 PNG 외에 `<project>-observations.json`도 같은 폴더에 썼다.
- 고친 것:
  - 새 `web/tests/e2e/capture-dir.mjs`: `captureDir(name)`이 캡처 폴더 URL(끝 `/`)을 돌려주고 폴더를 만든다.
    - 기본: Git 무시 폴더 `web/test-results-captures/<이름>/`(`.gitignore`의 기존 `web/test-results-*/` 규칙). Playwright `outputDir`(`web/test-results`)와 다른 폴더라 실행 시작 때 지워지지 않는다.
    - 기록 갱신: 환경 변수 `PMI_UPDATE_CAPTURES=1`일 때만 `docs/captures/<이름>/`에 쓴다(같은 이름 파일을 덮어씀).
    - 값 규칙(`captureMode`): 없음·빈 값·`"0"` = 기본, 정확히 `"1"` = 기록 갱신, 그 밖(`true`·` 1`·`2` 등)은 오류를 던진다(스펙 파일 불러오기 실패로 드러남). 오류 문구의 값은 40자로 자른다.
    - 이름 규칙: `YYYY-MM-DD-소문자·숫자 단어`, 80자 이하. 문자열이 아니거나 `..`·구분자·대문자가 있으면 오류.
    - 링크 검사: 루트 폴더(`test-results-captures` 또는 `docs/captures`)를 먼저 realpath로 확인한 뒤 이름 폴더를 만들고 다시 확인한다. 심볼릭 링크·정션으로 다른 곳을 가리키면 오류를 던지고 쓰지 않는다(루트가 링크면 이름 폴더도 만들지 않음).
    - 기존 파일은 지우지 않는다(삭제 코드 없음).
  - 스펙 13개(`change-pick-compare`·`draft-comparison-library`·`draft-pool-candidates`·`draft-room`·`experiment-fixed-input`·`mixed-result-copy`·`mixed-season-run`·`observation-continue`·`roster-observation-context-core`·`series-position-history`·`simulation-position-suggestion`·`solo-release-journey`·`solo-resume`): 폴더 상수만 `captureDir("<기존 이름>")`로 바꾸고 import 1줄을 더했다. 폴더 이름·파일 이름·단언·스크린샷 호출은 그대로다.
  - 새 `web/tests/e2e-capture-dir.test.mjs`(6개, package.json `test` 끝). 임시 폴더만 쓰고 저장소에는 폴더를 만들지 않는다. 링크 테스트는 디렉터리 링크를 만들 수 없는 환경이면 건너뛴다(Windows는 정션 사용).
- 바꾸지 않음: `docs/captures/` 기존 파일(지우거나 옮기지 않음), Playwright 설정·시간 제한, 제품 코드, `.gitignore`.
- 기록 캡처 갱신 방법(운영 세션): `web`에서 PowerShell `$env:PMI_UPDATE_CAPTURES="1"; npm run test:e2e; Remove-Item Env:PMI_UPDATE_CAPTURES`(POSIX 셸은 `PMI_UPDATE_CAPTURES=1 npm run test:e2e`). 기본 `npm run test:e2e`는 `docs/captures/`를 건드리지 않는다.
- 새 테스트 함수: 6개(`LM41e captureMode: …`, `LM41e captureDir: default goes to …`, `LM41e captureDir keeps existing capture files …`, `LM41e captureDir rejects names …`, `LM41e captureDir refuses a scratch folder …`, `LM41e every e2e spec writes captures through captureDir …`).
- 실행 결과: AIWS 실측값은 완료 기록 참조. 이 세션 미실행이라 통과는 미확인이다. 전체 E2E 실행 뒤 `git status`가 깨끗한지도 미확인(운영 세션 확인 몫).
- 판단 근거: 환경 변수는 package.json에 새 스크립트·의존성(cross-env 등) 없이 Windows·POSIX 모두 쓸 수 있다. 오타 값을 기본으로 조용히 넘기면 갱신했다고 착각할 수 있어 오류로 처리했다. 폴더는 Playwright `outputDir` 밖에 두어 실행 중 정리 규칙과 섞이지 않게 했다.
- 교차 검수 1차 FAIL 반영(자동 수정 1/3, F1~F11). 위 본문 중 바뀐 설명은 아래가 맞다.
  - 정정(F6): 운영 목록 `build/e2e-20261220/rewritten-captures.txt`를 이번에 열어 보았다. 46개는 **PNG 44개 + JSON 2개**(`2026-12-01-solo-journey/{desktop,mobile-width}-observations.json`)다. 위의 "PNG 46개"와 "목록 파일을 열지 않았다(미확인)"는 틀렸다. 46개 모두 이번에 바꾼 스펙의 폴더(roster-context·comparison-library·mixed-season-run·position-suggestion·run-fixed-input·change-pick-compare·mixed-result-copy·observation-continue·pool-candidates·series-positions·solo-resume·solo-journey)에 있다. 목록에 없는 스펙 출력(`draft-room`, observation-continue 2·3번 등)은 그 실행에서 만들어지지 않은 것으로 보이나 미확인이다.
  - F1·F8(쓰기 경로 보호): 새 `saveCapture(folder, fileName, data)`를 같은 파일에 두고, 스펙 13개의 PNG·JSON 저장을 모두 이 함수로 바꿨다. 스크린샷은 `path` 없이 바이트로 받는다(`saveCapture(captures, "<이름>.png", await page.screenshot())`). `solo-release-journey`의 `writeFile`과 `roster-observation-context-core`의 `mkdir`도 없앴다.
    - `folder`는 `captureDir`가 돌려준 URL만 받는다. 쓰기 직전과 이름 바꾸기 직전에 폴더를 realpath로 다시 확인한다.
    - 대상 이름이 심볼릭 링크·폴더 등 일반 파일이 아니면 쓰지 않고 오류를 낸다.
    - 같은 폴더에 새 임시 파일(`.<이름>.<pid>.<uuid>.tmp`, 배타 생성 `wx`)을 쓰고 대상 이름으로 바꾼다(rename). rename은 폴더 항목을 바꾸므로 대상이 하드 링크여도 링크된 원래 파일 내용은 바뀌지 않는다. 실패하면 임시 파일을 지우고 오류를 다시 던진다.
    - 파일 이름은 영문·숫자·`-`·점 하나씩, `.png`/`.json`으로 끝나고 120자 이하만 받는다. 데이터는 비어 있지 않은 Buffer·Uint8Array·문자열만 받는다(바이트 그대로 씀).
    - 잠금은 두지 않았다. 근거: 기본 설정이 `workers: 1`이고, 임시 파일 이름이 겹치지 않으며 rename이 원자적이라 동시에 써도 반쯤 쓴 파일은 남지 않는다(마지막 쓰기가 남음, 미검증).
    - 한계: Node에는 폴더 핸들 기준 rename이 없어, 마지막 확인과 rename 사이에 폴더가 바뀌는 경합은 완전히 막지 못한다. 이 경우 임시 파일 경로도 함께 바뀌어 rename이 실패할 것으로 보지만 미검증이다.
  - F2·F9: 단위 테스트는 `env`를 항상 객체(`{}`·`{PMI_UPDATE_CAPTURES:"1"}`)로 넘긴다. 인자를 생략했을 때 `process.env`를 읽는 동작은 별도 테스트가 값을 바꿨다가 `finally`에서 원래대로 되돌린다.
  - F3·F10: 기록 캡처 갱신 방법을 아래로 정정한다(위 줄의 `Remove-Item` 방식은 원래 값이 있었으면 지워 버린다). PowerShell: `$old = $env:PMI_UPDATE_CAPTURES; try { $env:PMI_UPDATE_CAPTURES = "1"; npm run test:e2e } finally { if ($null -eq $old) { Remove-Item Env:PMI_UPDATE_CAPTURES -ErrorAction SilentlyContinue } else { $env:PMI_UPDATE_CAPTURES = $old } }`. POSIX 셸은 `PMI_UPDATE_CAPTURES=1 npm run test:e2e`(그 명령에만 적용).
  - F4·F5·F11(검증 범위): 새 테스트는 `saveCapture` 실제 쓰기까지 본다(기본 실행에서 같은 이름 기록 파일 바이트 보존, 하드 링크·심볼릭 링크·폴더 대상, `captureDir` 뒤 폴더를 링크로 바꿔치기). 실제 브라우저 스크린샷을 거친 보존 확인은 단위 테스트 범위 밖이라 미검증이다(전체 E2E 뒤 `git status`로 운영 세션 확인).
  - F7: 전체 E2E 뒤 추적 파일 보존과 테스트 통과는 여전히 미확인이다(이 세션 미실행).
  - 테스트: `e2e-capture-dir.test.mjs` 6개 → 10개(위 '새 테스트 함수: 6개' 목록을 정정).
    - 새 5개: `LM41e captureMode and captureDir read process.env when no env is given (restored afterwards)`, `LM41e saveCapture in a default run writes the scratch file and leaves the same-named record file byte for byte`, `LM41e saveCapture with PMI_UPDATE_CAPTURES=1 replaces the record file (explicit update) without temp files`, `LM41e saveCapture never writes through a hard or symbolic link at the target name (review F1)`, `LM41e saveCapture re-checks the folder: swapped for a link into the record folder after captureDir, it refuses (review F1/F4)`.
    - 지움 1개: `LM41e captureDir keeps existing capture files …`(captureDir만 불러 보존 검증이 약했다, F5). 위 `saveCapture in a default run …`이 대신한다.
    - 이름 바꿔 넓힘 2개: 이름 검사 → `LM41e captureDir and saveCapture reject bad names, foreign folders and empty or non-byte data`, 스펙 정적 검사 → `LM41e every e2e spec writes captures only through captureDir/saveCapture and the scratch folder is Git-ignored`(스크린샷 `path:`·`writeFile`·`mkdir` 없음 확인 추가).
    - 디렉터리 링크를 만들 수 없으면 최대 2개가 건너뛰고, 파일 심볼릭 링크 권한이 없으면 링크 테스트 안의 심볼릭 링크 부분만 진단 메시지를 남기고 넘어간다. 실행 결과: AIWS 실측값은 완료 기록 참조.
- 교차 검수 2차 FAIL 반영(자동 수정 2/3, F12~F21). 위 1차 반영 설명 중 바뀐 것은 아래가 맞다.
  - F12·F18(정적 검사 범위): 1차의 "스크린샷 `path:` 없음" 검사는 `draft-room.spec.mjs` 120·121행의 정상 저장(`screenshot({ path: testInfo.outputPath(...) })`, Playwright 테스트별 결과 폴더 `web/test-results/`)까지 막아 실패할 코드였다. 이제 캡처 스펙 안의 `screenshot({ … path … })`는 `path`가 `testInfo`·`info`·`test.info()`의 `outputPath(`로 시작하면 허용하고, 그 밖의 경로만 막는다. 위 "스크린샷은 `path` 없이"는 '기록 캡처 13개 세트의 저장은 `path` 없이'로 읽는다.
  - F13·F19(실패 시 정리): 1차 코드는 임시 파일 쓰기(`writeFileSync(temp, …, "wx")`)가 정리용 `try` 밖이라, 만든 뒤 쓰다 실패하면 반쯤 쓴 임시 파일이 남을 수 있었다. 이제 배타 생성(`openSync(temp, "wx")`)부터 쓰기·닫기·재확인·rename까지 한 `try` 안이고, 이번 호출이 임시 파일을 실제로 만들었을 때만(`created`) 지운다. 배타 생성 실패(`EEXIST`)면 아무 파일도 지우지 않는다.
  - F15·F16·F20(경합 범위와 시험): `saveCapture`에 테스트 전용 네 번째 인자 `hooks`(`write(fd, data)` 대체, `stage("written"|"checked")` 호출)를 더했다. 스펙은 이 인자를 쓰지 않는다.
    - 보장 범위: 임시 파일은 확인한 실제 폴더에만 있다. 쓰기 뒤(재확인 전)에 폴더가 링크로 바뀌면 재확인이 거부한다. 재확인 뒤·rename 직전에 바뀌면 rename이 링크 너머에서 임시 파일을 찾지 못해 실패하므로 링크 너머 파일은 바뀌지 않는다. 두 경우 모두 임시 파일은 옮겨진 원래 폴더에 남는다(링크로는 닿지 않아 정리 못 함, 테스트가 이 동작을 단언).
    - 동시 쓰기: `workers: 1`은 별도 E2E 프로세스끼리는 직렬화하지 않는다(1차 근거 정정). 같은 이름을 두 곳에서 써도 각자 다른 임시 파일과 원자적 rename이라 마지막 rename이 완전한 바이트로 남고 임시 파일은 남지 않는다. 잠금은 여전히 두지 않았다. 같은 프로세스 안 끼어들기로만 시험했고 실제 두 프로세스 동시 실행은 미검증이다.
    - 강제 종료: 생성과 rename 사이에 프로세스가 죽으면 `.<이름>.<pid>.<uuid>.tmp`가 남는다(정리하지 않음, 미검증). 기록 갱신 모드였다면 `docs/captures/` 아래 추적 안 된 파일로 `git status`에 보인다.
  - F14·F21: 1차 답변 끝의 '다시 쓰인 46개를 유지/복원' 판단 요청은 틀렸다. 2026-12-20 운영 세션이 이미 `git restore -- docs/captures`로 되돌렸다(위 LM41 운영 기록). 그 요청은 철회한다. 기록 캡처를 새 화면으로 갱신할지는 별도 후속 작업이다.
  - F17: 전체 E2E 통과, 실제 브라우저 캡처를 거친 보존, 강제 종료 시 정리는 여전히 미확인이다.
  - 테스트: `e2e-capture-dir.test.mjs` 10개 → 13개. 새 3개: `LM41e saveCapture removes only its own temporary file when the write fails part-way and keeps the target (review F13/F15/F19)`, `LM41e saveCapture mid-write folder swap: swapped after the write or right before the rename, the record file is not replaced (review F16/F20)`, `LM41e saveCapture: two writers of the same name interleaved leave one complete file and no temporary files (review F16)`. 정적 검사 테스트는 F12 범위로 고쳤다(이름 그대로). 디렉터리 링크를 만들 수 없으면 최대 3개가 건너뛴다. 실행 결과: AIWS 실측값은 완료 기록 참조.
- 교차 검수 3차 FAIL 반영(자동 수정 3/4, F22~F28). 위 2차 설명 중 바뀐 것은 아래가 맞다.
  - F22·F27(정정): 2차의 "임시 파일은 확인한 실제 폴더에만 있다"는 틀렸다. 첫 확인과 임시 파일 생성(`openSync(temp, "wx")`, 문자열 경로) 사이에 폴더가 링크로 바뀌면 임시 파일은 링크 대상(예: `docs/captures/…`)에 생긴다. `wx`는 파일 이름만 배타적으로 만들고 상위 폴더를 고정하지 않는다.
  - 보강: 생성 직후(쓰기 전) 폴더를 다시 확인하고, 연 파일과 '확인한 실제 폴더' 안 같은 이름 항목의 장치·inode(`fstat`/`lstat`, bigint)를 비교한다.
    - 아직 링크면 재확인이 거부하고, 임시 파일을 링크 너머에서 지운다(기록 폴더에 남지 않음).
    - 이미 원래대로 되돌려졌으면 "created outside the checked folder and may remain there"로 거부한다. 대상에는 쓰지 않지만, 링크 대상에 생긴 빈 임시 파일 1개는 더 이상 찾을 수 없어 남는다(남은 한계). 기본 실행에서도 그 파일이 `docs/captures/` 아래 추적 안 된 `.tmp`로 `git status`에 보일 수 있다.
    - 이 비교 뒤의 교체는 2차 설명대로(재확인 거부 또는 rename ENOENT) 처리되고, 임시 파일은 옮겨진 원래 폴더에 남는다.
    - 비교와 생성 사이의 극히 짧은 간격·실제 다른 프로세스의 교체는 미검증이다. 폴더 핸들 기준 생성이 Node에 없어 완전 차단은 아니다.
  - F23·F26: `hooks.stage`에 `"before-open"`·`"created"` 시점을 더하고 두 번째 인자로 임시 파일 경로를 준다. 생성 직전 교체(되돌림 없음/생성 뒤 되돌림)를 시험하고 기록 폴더의 임시 파일 수까지 단언한다.
  - F24·F28: 같은 임시 이름을 다른 작성자가 먼저 만든 경우(`EEXIST`)를 직접 시험한다. 그 파일은 지우지 않고 대상도 그대로다.
  - F25: 전체 E2E 통과, 실제 두 프로세스 동시 실행, 브라우저 캡처를 거친 보존은 여전히 미확인이다.
  - 테스트: 13개 → 15개. 새 2개: `LM41e saveCapture: an exclusive-create clash (EEXIST) removes nothing and leaves the target (review F24/F28)`, `LM41e saveCapture folder swap just before the create: refused, and a swap put back after the create is detected (review F22/F23/F26)`. 디렉터리 링크를 만들 수 없으면 최대 4개가 건너뛴다. 실행 결과: AIWS 실측값은 완료 기록 참조.

## 2026-12-21 · LM34a 미니맵 지도 그림 켜기(AIWS #313)

- 근거: 2026-12-20 대표 승인("ㅇㅇ", 결정 ⑥ 후속). 운영 세션은 Riot 개발자 포털 제품 등록 Approved(2026-12-20, Personal, Banpix)로 Legal Jibber Jabber의 '유효 API 키' 조건이 충족됐다고 판단했다(운영 세션 판단, 법률 자문 아님). 이 세션은 포털 화면·DECISIONS 기록을 직접 보지 않았다(미확인). Data Dragon `map11.png` 실제 존재도 이 세션은 확인하지 않았다(미확인, 네트워크 요청 없음).
- 고친 것:
  - `web/app/champion-assets.ts`: `MINIMAP_MAP_PICTURE_APPROVED`를 `true`로 바꾸고 주석을 승인 근거로 고쳤다. `minimapImageUrl()`은 그대로(인자가 정확히 `true`일 때만 주소, 기본값은 이 상수). 주소는 아이콘과 같은 Data Dragon 호스트·버전(`16.16.1`)의 `img/map/map11.png`다. API 키는 쓰지 않는다. 그림 파일은 저장소에 넣지 않았다.
  - `web/app/minimap-panel.tsx`: 안내 규칙을 순수 함수 `minimapMapNote(mapUrl, mapFailed)`로 뺐다(새 상수 `MAP_NOT_APPROVED_NOTE`·`MAP_LOAD_FAILED_NOTE`, 문구 그대로). 주소가 없으면 '사용 확인 전' 안내, 주소가 있고 불러오기 실패(`mapFailed === true`)면 '불러오지 못해' 안내, 주소가 있고 실패가 아니면(불러오는 중·불러옴) 안내 없음. 불러오기·실패 처리 코드는 그대로다(실패 시 `images.map`이 null로 남아 `drawMinimap`이 단순 지도를 그림).
- 바꾸지 않음: `minimap-view.ts`(그리기), 아이콘 불러오기, 계산·저장 형식, package.json.
- 테스트(`web/tests/experiment-event-log.test.mjs`, 새 함수 없음, 기존 2개 보강):
  - `LM34 minimap: Canvas 2D drawing …`: 284행 기대값을 `true`로, 기본 주소 = Data Dragon 같은 버전 `img/map/map11.png`·아이콘과 같은 origin·주소에 키/질의 없음, `true` 아닌 값(`false`·`"true"`·`1`·`0`·`null`·`NaN`·`{}`)은 null. 예전 목록의 `undefined`는 이제 기본값(true)이 적용되므로 주소가 나오는 쪽으로 옮겼다. 실패 경로 정적 검사(onerror → `done(null)` → `setMapFailed(true)`, map 미설정)와 '지도 실패·아이콘 있음'일 때 drawImage 10개(지도 그림 없음)·단순 지도 fillRect 단언 추가.
  - `LM34 minimap: panel renders …`: 서버 렌더링에 '사용 확인 전' 안내와 `minimap-fallback-note`가 없음을 단언(예전 단언 반대로). `minimapMapNote` 경계(주소 null·undefined·빈 문자열·0, `mapFailed`가 `"true"`·1·null·undefined) 단언.
- 실행 결과: AIWS 실측값은 완료 기록 참조(이 세션 미실행). 미확인: 실제 브라우저에서 그림 표시·실패 시 안내, 타입 검사·lint, e2e.
- 판단 근거: 안내 조건을 JSX 삼항에서 순수 함수로 옮겨 SSR 없이 실패 상태를 단언할 수 있게 했다. '사용 확인 전' 분기는 상수를 다시 false로 돌릴 때를 위해 남겼다.

## 2026-12-20 · LM41a 다크모드 대비 E2E 실제 실행 실패 수정(LM36d 후속, AIWS #302)

- 이 항목은 `build/ref/lm41a-p1/docs/DEVELOPMENT_LOG.md`의 LM41a 본문을 LM41a2가 옮긴 것이고, LM41a3가 `build/ref/lm41a2-p1/`에서 다시 옮겼다(참고 폴더는 그대로). 아래 '교차 검수 2차 반영 F11·F15'의 경로 보장 설명은 LM41a2에서 바뀌었다(정정은 바로 아래 LM41a2 항목).
- 상태: 구현 끝, 검수·운영 세션 재실행 대기. 완료 표시는 AIWS가 한다. 이 세션은 명령을 실행하지 않았다(지시). 근거는 `build/e2e-20261220/run.log`, 실패 6건의 `error-context.md`·`test-failed-1.png`, 코드 읽기다. trace.zip은 열지 않았다.
- 판정 요약: 6건 모두 **테스트가 낡음(테스트 쪽 전제·코드 문제)**이다. 앱 결함은 아니다. 샘플러 회귀 5건은 `page.setContent` 고정 HTML이라 앱 코드를 쓰지 않는다. `dark-mode-contrast.spec.mjs:32`는 앱 판정에 닿기 전에 테스트의 요청 가로채기 코드에서 실패했다.
- ① 111행(plain, "pass" 기대에 "unmeasurable")과 507행(예외 문구 불일치): 507행 'throws' 경우의 오류가 "forced screen failure"가 아니라 "line box off screen"이었다. 이 오류는 `lineClip`이 `grab`을 부르기 전에 낸다. 그래서 같은 `#case-plain p`의 글자 줄 사각형이 화면 밖이었다는 뜻이다. 그 `<p>`는 페이지 맨 위(y = 0)에 있고, 가로로는 글자가 짧아 넘칠 수 없다. 남는 설명은 글자 줄 사각형의 위쪽이 0보다 작다는 것이다. 샘플러의 '글자 줄'은 글자 노드의 `getClientRects()`, 곧 글꼴의 내용 영역이다. 그런데 실행 기계에서는 이 영역이 line-height 20px보다 높았다고 본다(한글 대체 글꼴의 위·아래 높이가 큰 경우). 실제 높이 값은 미측정이다. 111행도 같은 이유로 `background-capture-failed`가 된 것으로 본다(로그에 이유 칸은 없음).
- ② 123행(F6, ratio null)과 402행(반투명 패널, `background-not-uniform`): 같은 원인이다. 내용 영역이 요소의 20px 배경 상자보다 위·아래로 넘쳐, 캡처한 맨 위·아래 줄 픽셀이 페이지 색이 됐다. ratio null은 `applyBackgroundCheck`가 측정 불가로 바꾼 결과다. 실패 화면(402행 PNG)에서 패널과 흰 패널은 높이 약 20px로 보인다. 넘친 줄 수는 미측정이다.
  - 수정: 기대값은 그대로 두고, 고정 HTML의 전제('배경 상자가 글자 줄 사각형 전체를 담는다')를 되살렸다. `#case-plain`에 위 여백 4px, 흐린 흰 패널 `<p>`와 `#panel`에 위·아래 안쪽 여백 4px을 넣었다. 세 테스트 앞에 가드 `lineGeometry`를 새로 두었다. 가드는 줄 사각형이 화면 안에 있는지, 그리고 (123·402행) 배경 상자 안에 있는지를 본다. 브라우저가 다르게 배치하면 판정 대신 가드에서 실패한다. 샘플러(`dark-contrast-sampler.mjs`)는 바꾸지 않았다. 줄 사각형을 line-height로 자르면 글자 잉크가 놓일 수 있는 줄을 덜 보게 된다. 그래서 측정 불가 쪽(보수적)으로 두었다.
  - 507행은 ①이 고쳐지면 `grab`까지 가므로 기대 문구("forced screen failure"·"decodePng")가 그대로 맞는다(미확인).
- ③ 329행 scaled(기대 `background-not-uniform`, 결과 pass): 앞 경우 round·fixed는 통과했고 scaled에서 멈췄다. 이 경우의 가드는 elementsFromPoint 판정을 썼고, 통과했다. 곧 적중 판정으로는 ::after가 글자 줄 0.25px 띠에 닿았다. 로그로 확인되는 것은 샘플러가 pass를 돌려줬다는 것뿐이다. 이는 캡처한 모든 픽셀이 페이지 색과 채널당 1(`CHANNEL_TOLERANCE`) 이내였다는 뜻이며, 완전히 같았다는 뜻은 아니다. 원인은 **추정이며 미확인**이다(교차 검수 1차 F3·F10 정정). 추정 1은 Chromium이 상자 칠을 변형 전 지역 좌표에서 정수 픽셀로 맞춘 뒤 scale(2)를 적용해 칠이 글자 줄에 닿지 않았다는 것이고, 추정 2는 샘플러 결함이다. 둘 중 어느 것인지 가리기 위해 원래 20.25px 사례를 진단 테스트로 그대로 남겼다(아래 교차 검수 반영).
  - 수정: scaled의 ::after 높이를 20.25 → 20.75 지역 px로 바꿨다(화면 41.5 px, 글자 줄 안쪽 1.5 px). 정수로 맞추면 21 지역 px(화면 42 px)이고, 맞추지 않고 경계를 부드럽게 칠해도(안티에일리어싱) '호스트 위 + 40' 줄은 칠해진다. 호스트 상자와 닿지 않음(겹친 높이 0), 세 검사점(줄 가운데 높이 약 +50 px)에 안 걸림이라는 가드 조건은 그대로 성립한다. 대화 297 반례 중 '조상 scale에서 0.5 화면 px 겹침'이 화면에 칠이 없는 경우인지는 진단 테스트 결과로 판단한다(미확인).
  - 같은 테스트의 wide·min-wide·fit은 이번 실행에서 scaled 뒤라 돌지 않았다(결과 미확인).
- ④ `dark-mode-contrast.spec.mjs:32` "route.continue: Route is already handled!": 코드 순서가 `release()` 직후 곧바로 `await page.unroute(…)`였다. 붙잡힌 처리기는 `await gate` 뒤 다음 차례(마이크로태스크)에서 재개된다. 그래서 unroute가 먼저 진행되면서 붙잡힌 요청이 처리기 없이 처리됐다. 그 뒤 처리기의 `route.continue()`가 위 오류를 냈다고 판정했다. 오류 위치는 56행 처리기 안이다. 그 다음 `home-below-intro` 판정 중에 "Test ended"가 났다. 앱 4개 영역의 판정 결과는 이 실행에 없다(측정 불가 목록 '항목 수: ...' 잘림). Playwright 내부 동작(1.65)은 문서·소스로 확인하지 않았다.
  - 수정: 처리기가 돌려주는 continue 약속을 `pending`에 모은다. `release()` 뒤 `await Promise.all(pending)`이 끝난 다음에 unroute한다. continue 실패는 여기서 테스트 실패로 드러난다(삼키지 않음). 실패로 `finally`에 온 경우에도 `Promise.allSettled(pending)` 뒤에 context를 닫는다.
- ⑤ 대표 결정 8(측정 불가 목록·캡처를 `docs/captures/` 새 폴더로): `dark-mode-contrast.spec.mjs`가 `PMI_RECORD_CAPTURES=1`일 때만 다음을 `docs/captures/2026-12-20-dark-mode-contrast/`에 쓴다.
  - 측정 불가 목록(`lm36b-unmeasurable-list.md`·`.json`), 판정 보고(`lm36b-contrast-report.json`), 이번 실행에서 실제로 찍힌 캡처 PNG 전부, 마지막에 `complete.json`(항목 수·캡처 이름·완료 시각·파일 목록).
  - 쓰는 방식(교차 검수 1차 F1·F2·F7로 바꿈): 실행마다 새 하위 폴더 `run-<시각>-p<pid>/`를 배타적으로 만든다(이미 있으면 EEXIST로 실패하고 아무것도 쓰지 않음). 파일도 '없을 때만 만들기'로 쓴다. 기존 파일·폴더는 바꾸거나 지우지 않는다. `complete.json`은 마지막에 쓰므로 이것이 없는 폴더는 중간에 멈춘 실행이다(진단용으로 남김). 구현은 새 `web/tests/e2e/capture-record.mjs`의 `recordRun`이다.
  - 기본 실행은 `docs/`에 아무것도 쓰지 않는다. LM41e(전체 E2E가 추적 캡처를 덮어씀)를 더 키우지 않기 위해서다.
  - 기록이 실패하면 `record-error.txt`를 첨부하고 테스트가 실패한다(앞 단계가 먼저 실패했으면 그 오류가 보고된다).
  - 폴더 설명은 `README.md`에 적었다. 목록·캡처 파일 자체는 아직 없다(미측정). 운영 세션 재실행이 만든다.
- 파일: `web/tests/e2e/dark-mode-contrast-sampler.spec.mjs`(고정 HTML 여백 3곳, `lineGeometry` 가드 3곳, scaled 20.75px, 머리 주석), `web/tests/e2e/dark-mode-contrast.spec.mjs`(route 대기, 기록 폴더), 새 `docs/captures/2026-12-20-dark-mode-contrast/README.md`, (검수 반영) 새 `web/tests/e2e/capture-record.mjs`. 샘플러·`color-contrast.mjs`·앱 코드·package.json은 그대로다.
- 판단 근거: 기대 판정을 바꾼 곳은 없다. 바꾼 것은 고정 HTML의 배치뿐이다. 각 배치에는 그 전제가 실제로 성립하는지 확인하는 가드를 붙였다. scaled는 원인이 추정이라, 20.75px 사례(기대 그대로)와 원래 20.25px 진단 사례를 함께 둔다.
- 교차 검수 1차 반영(FAIL 10건):
  - F1·F2·F4·F7·F8: 기록을 `capture-record.mjs` `recordRun`으로 옮기고 위 방식으로 바꿨다. `dark-mode-contrast.spec.mjs`에 회귀 테스트 5개를 더했다(새 폴더 기록·빈 입력, 기존 폴더·파일 보존, 중간 실패, 동시 실행, 잘못된 이름·타입). 테스트는 자기 출력 폴더 안에서만 쓰고 `docs/`에는 쓰지 않는다.
  - F3·F5·F9·F10: 위 ③의 단정을 '추정, 미확인'으로 고쳤다. 샘플러 테스트에 진단 1개를 더했다. 원래 20.25px 배치에서 샘플러 판정과, 글자를 투명하게 하고 따로 찍은 띠 캡처의 행별 최대 차이를 비교한다. 결과 JSON·PNG를 첨부한다. 판정 자체는 단정하지 않는다.
  - F6: 목록·캡처 파일은 운영 세션 재실행이 만든다(코드로 할 수 없는 일, 그대로 미충족).
- 교차 검수 2차 반영(FAIL 7건, F11~F17):
  - F11·F15 경로 경계: `recordRun`에 필수 `root`(허용 루트)를 두었다. 앱 spec은 `docs/captures/`를 쓴다. 기록 폴더가 root 밖이면 아무것도 만들기 전에 `RecordPathError`를 낸다. root부터 기록 폴더까지 한 단계씩 만들고 `lstat`으로 확인한다. 심볼릭 링크·Windows 정션·파일이 있으면 `RecordPathError`를 낸다. root 자신이 링크여도 거부한다. 실행 폴더를 만든 뒤에는 realpath가 확인한 경로와 같은지 본다. (정정, LM41a2: 이 판은 root **자신만** `lstat`하고 `realpath(root)`를 받아들였다. 그래서 root보다 위 경로에 정션이 있으면, 그 너머의 일반 폴더를 root로 줬을 때 거부하지 못했다. 교차 검수 3차 지적이며 LM41a2에서 고쳤다.)
  - F16 완료 표시: `complete.json`을 `complete.json.partial`에 끝까지 쓴 뒤 이름을 바꿔 게시한다. 완료 판단은 새 `readCompleteRun`이 한다(유효한 JSON, `completedAt` 문자열과 `files` 배열, `files`가 폴더의 나머지 파일과 정확히 같음).
  - F12: 회귀 테스트 2개를 더했다(root 밖·정션·파일·링크 root 거부, manifest 작성·게시 실패).
  - F13·F14·F17 scaled 진단: `hostAtProbe` 가드를 되살렸다. 띠 캡처의 열·행 범위를 샘플러 `lineClip`과 같게 맞췄다. 행마다 full·partial·줄 위·줄 아래로 나눠 최대 차이를 보고하고, 샘플러 판정과 `maxDifference`가 그 값과 맞아야 한다.
  - 테스트 함수 수: sampler 19개(진단 +1), 앱 spec 8개(기록 +7).
- 운영 세션 재실행 방법(이 세션은 실행 안 함): `web/`에서 `PMI_RECORD_CAPTURES=1`을 설정하고 두 파일을 desktop 프로젝트로 실행한다. 예: `npx playwright test tests/e2e/dark-mode-contrast-sampler.spec.mjs tests/e2e/dark-mode-contrast.spec.mjs --project=desktop`. 정확한 빌드 선행 단계는 `npm run test:e2e`의 설정을 따른다.
- 미확인: 6건의 실제 통과, 내용 영역 실제 높이, Chromium 정수 맞춤 동작, 4px 여백이 모든 글꼴에서 충분한지(가드가 드러냄), 앱 4개 영역의 측정 불가 수와 PC·모바일 판정 일치, lint.

## 2026-12-21 · LM41a2 LM41a 부분 작업 마무리 — 캡처 기록 경로 상위 정션 검사(LM41a 분할, AIWS #308)

- 이 항목은 `build/ref/lm41a2-p1/docs/DEVELOPMENT_LOG.md`의 LM41a2 본문을 LM41a3가 옮긴 것이다. '자동 수정 2/3'·'자동 수정 3/4' 두 줄은 교차 검수 4차 지적에 따라 LM41a3에서 고쳐 썼다(바뀐 점은 아래 LM41a3 항목).
- 상태: 구현 끝, 검수 FAIL 4회로 LM41a3에서 마무리. 완료 표시는 AIWS가 한다. 명령·테스트는 실행하지 않았다(지시).
- 옮김: `build/ref/lm41a-p1/`을 git 없이 파일 읽기로 열어 제자리로 옮겼다(참고 폴더는 고치지 않음). 두 spec은 저장소 판이 `lm41a-partial.diff`의 원본과 같은 것을 확인하고 diff 묶음대로 고쳤다. `capture-record.mjs`·캡처 폴더 `README.md`는 새 파일이다. 문서(이 파일·DEVLOG·인계)는 참고 폴더 판으로 덮어쓰지 않고 LM41a 항목만 끝에 더했다(그 뒤에 들어온 운영 세션 기록을 지키기 위해).
- 고친 것(교차 검수 3차): `recordRun`에 필수 인자 `anchor`(프로젝트 안 신뢰 기준점)를 더했다. 앱 spec은 저장소 루트(`RECORD_ANCHOR`)를 준다.
  - 문자열 단계: root가 anchor 밖이면, 또는 기록 폴더가 root 밖이면 아무것도 건드리기 전에 `RecordPathError`.
  - anchor 자신을 `lstat`해 링크·정션·폴더 아님이면 `RecordPathError`. 그 뒤에만 `realpath(anchor)`를 쓴다. anchor보다 위 폴더는 확인하지 않는다(신뢰).
  - anchor → root: 각 구성 요소(`docs`, `captures` 등)를 하나씩 `lstat`한다. 링크·정션·폴더 아님이면 `RecordPathError`. 이 구간은 만들지 않는다(없으면 `lstat`의 ENOENT를 그대로 던짐). root에 `realpath`를 쓰지 않는다.
  - root → 기록 폴더: 예전처럼 한 단계씩 만들고 `lstat`으로 확인한다.
  - 실행 폴더를 만든 직후 그 `realpath`가 `realpath(anchor)` + 확인한 상대 경로와 같은지 본다(다르면 `RecordPathError`).
- 보장 범위(코드와 같게): anchor에서 실행 폴더까지 각 단계가 **확인 시점에** 실제 폴더임을 본다. 확인과 폴더 만들기·파일 쓰기 사이에 누가 경로를 링크로 바꾸는 경합은 막지 못한다. 실행 폴더를 만든 직후의 realpath 비교로 드러내 오류로 끝낼 뿐이며, 그때는 이미 바뀐 링크가 가리키는 곳에 빈 실행 폴더가 생겼을 수 있다. 파일 복사·쓰기 사이의 재검사는 하지 않는다.
- 테스트: `dark-mode-contrast.spec.mjs` 새 1개 `LM41a2: a plain folder reached through a junction above it is refused as root; the target stays empty`(테스트 출력 폴더 안 `anchor/jn`(정션) → `junction-target/plain`(일반 폴더): plain을 root로·기록 폴더로·그 아래 폴더를 root로 줘도, 정션 자신을 root로 줘도 `RecordPathError`, 대상 폴더는 비어 있음. root가 anchor 밖, anchor가 정션이면 거부. 대조군으로 같은 구조의 실제 폴더는 기록 완료). 기존 기록 테스트 7개는 `anchor`(그 테스트의 출력 폴더)를 넘기도록 고쳤고, 잘못된 입력 테스트에 anchor 없음·빈 값·숫자를 더했다. 앱 spec 테스트 함수 9개(기록 8개), sampler 19개. 정션은 `symlink(…, "junction")`으로 만든다(Windows 정션, 다른 OS에서는 폴더 링크).
- 그대로: 샘플러·`color-contrast.mjs`·앱 코드·package.json. 기록 방식(새 실행 폴더·없을 때만 쓰기·`complete.json` 게시)은 바꾸지 않았다.
- 실행 결과: AIWS 실측값은 완료 기록 참조. 미확인: 다크모드 E2E 두 파일의 실제 통과, `PMI_RECORD_CAPTURES=1` 실행에서 대표 결정 8 캡처 생성(운영 세션이 커밋 뒤 확인), lint.
- 교차 검수 1차 반영(FAIL, F1~F8): `capture-record.mjs`를 새로 쓰면서 `runFolderName`(날짜·pid 검사와 이름 형식)을 빠뜨렸다. 그래서 그 이름을 가져오는 `dark-mode-contrast.spec.mjs`가 모듈을 불러오는 단계에서 실패해 수집되지 않았을 것이다. 위의 "옮겼다"는 설명은 그 판 기준으로 불완전했다(정정). 참고 사본의 함수를 그대로 되살렸다(유효하지 않은 Date, 음수·정수 아닌 pid는 TypeError). 두 spec이 가져오는 이름을 실제 export와 하나씩 맞춰 보는 정적 대조를 했고, 모두 있었다. 참고 사본의 export 8개도 새 파일에 모두 있다. 실행으로 확인한 것은 아니다(AIWS 실측값은 완료 기록 참조).
- 자동 수정 2/3(pytest `tests/test_web_suite.py::test_web_suite_passes` 실패, LM41a3 정정판): 출력은 `end=deadline elapsed=300.5s`였다. 곧 `npm --prefix web test`가 300초 제한(`DEFAULT_DEADLINE_MS`)에 걸렸다. 118개 파일 중 끝나지 않은 파일로 `test-timing`·`usage-analytics`·`workspace-header` 3개가 보고됐다. 요약의 중단 상태는 `test-running`(테스트 안에서 진행 기록이 있음)과 `unknown`(진행 기록이 없음, 가져오기·준비 중인지 테스트 안에서 멈췄는지 구분할 수 없음)으로 나뉘고, 요약에 나오지 않은 파일은 상태가 **관측 안 됨**이다. 세 파일 각각이 어느 상태였는지는 이 문서에 옮겨 적지 않았다(원 출력은 AIWS 완료 기록이 기준). 이 묶음은 `web/package.json` `test`에 적힌 단위 테스트 목록이라, 이번에 바꾼 e2e spec 두 개와 `capture-record.mjs`는 들어 있지 않다. 단위 테스트 중 그 파일을 불러오거나 문서·캡처 폴더를 읽는 것도 없다(Grep 확인, `dark-contrast.test.mjs`에는 주석 한 줄뿐). 그래서 이번 변경과 직접 연관된 근거를 찾지 못했다고 보고 코드는 고치지 않았다. 이는 추론이며, 시간 초과의 원인은 미확인이다. 특정 테스트 파일이 원인일 가능성도 배제하지 않는다.
- 자동 수정 3/4(같은 테스트 다시 실패, LM41a3 정정판): 다시 `end=deadline elapsed=300.5s`였다. 끝나지 않은 파일로 보고된 것은 `team-selection-flow`·`test-timing`·`tester-feedback`이다. 참고 판은 이 셋을 '가져오기·준비 단계에서 진행 기록 없음'이라고 적었는데, 진행 기록이 없다는 것은 `unknown` 상태일 뿐 어느 단계였는지는 알 수 없다. 끝나지 않은 파일 이름이 1차와 달랐다는 사실만으로 특정 테스트가 원인이 아니라고 할 수 없다(참고 판의 "특정 테스트가 멈추는 것이 아니라 묶음 전체가 늦게 끝나는 모양"은 철회). 요약의 파일 CPU 합(약 1120~1150초)은 `file-cpu-coverage=partial`인 **부분 CPU 누계**다(끝나지 않은 파일·관측 안 된 파일은 빠져 있을 수 있음). 그래서 이 값을 동시 실행 4로 나눠 완료 시간을 추정할 수 없다(참고 판의 "약 280~290초, 제한에 거의 닿는다"는 철회). 이 변경 전 판에서 같은 묶음이 몇 초에 끝났는지도 미확인이다. 코드는 고치지 않았다.

## 2026-12-21 · LM41a3 LM41a2 부분 작업 마무리 — 시간 초과 분석 문서 정정(LM41a2 분할, AIWS #314)

- 상태: 구현 끝, 검수·운영 세션 재실행 대기. 완료 표시는 AIWS가 한다. 명령·테스트는 실행하지 않았다(지시).
- 옮김: `build/ref/lm41a2-p1/`을 git 없이 파일 읽기로 열어 제자리로 옮겼다(참고 폴더는 고치지 않음).
  - `web/tests/e2e/capture-record.mjs`·`docs/captures/2026-12-20-dark-mode-contrast/README.md`: 저장소에 없던 새 파일이라 참고 사본과 같은 내용으로 만들었다. `recordRun` 상위 경로 검사는 4회차 검수에서 맞는 점으로 확인돼 바꾸지 않았다.
  - `dark-mode-contrast-sampler.spec.mjs`: 저장소 판이 `lm41a2-partial.diff`의 원본과 같은 것을 확인하고 diff 묶음대로 고쳤다(테스트 함수 19개).
  - `dark-mode-contrast.spec.mjs`: 저장소 판이 diff 원본과 같은 것을 확인하고 참고 사본 내용으로 바꿨다(테스트 함수 9개, 기록 8개). 한 가지만 맞췄다. LM41e 단위 테스트(`web/tests/e2e-capture-dir.test.mjs`)는 `*.spec.mjs` 글자에 추적 캡처 폴더 경로(`docs/` + `captures`)가 그대로 있으면 실패한다. 그래서 `RECORD_ROOT`를 `fileURLToPath(new URL("../../../docs/captures/", …))` 대신 `join(RECORD_ANCHOR, "docs", "captures")`로 만들었다(같은 폴더). 그 경로가 글자로 들어 있던 머리 주석·describe 제목·assert 문구·주석 한 줄도 'captures'로 줄였다. 기록 로직·회귀 테스트 본문·테스트 이름(describe 제목 제외)은 그대로다.
  - 문서(이 파일·DEVLOG·인계): 참고 판으로 덮어쓰지 않고 LM41a·LM41a2 항목을 더했다(그 뒤에 들어온 LM41b·LM41c·LM41e·LM34a·운영 세션 기록을 지키기 위해).
- 고친 것(교차 검수 4차 지적, 세 문서 모두):
  - ① 웹 묶음 CPU 계산: 요약의 파일 CPU 합은 `file-cpu-coverage=partial`인 부분 CPU 누계이며, 이를 동시 실행 수로 나눠 완료 시간을 추정할 수 없다고 고쳤다. "약 280~290초, 제한에 거의 닿는다" 해석은 철회했다.
  - ② 중단 상태: `test-running`·`unknown`·관측 안 됨으로 나눠 적었다. "특정 테스트가 멈추는 것이 아니라 묶음 전체가 늦게 끝나는 모양"처럼 특정 테스트 원인을 배제하는 표현은 철회했다.
  - ③ 결정 요청: 제한 시간·동시 실행 수 변경이 근본 해결이라는 단정을 지웠다. 기존 설정으로 다시 돌리는 것을 필수 결정으로 묶지 않는다. 아래 두 가지는 **실행하지 않은 별도 제안**일 뿐이다: (가) 웹 묶음 제한 시간(`DEFAULT_DEADLINE_MS` 300초)이나 동시 실행 수(`--test-concurrency=4`) 변경 — 검사 기준이 바뀌고 해결된다는 근거는 없다. (나) 웹 묶음이 실패한 상태로 커밋하는 것.
- 참고 사실(운영 세션 실측, 이 세션은 확인하지 않음): 2026-12-17부터 남아 있던 개발 서버(vinext dev, node)가 2026-12-21 대표 승인으로 종료됐다. 종료 뒤 웹 묶음 단독 실행은 250.1초에 통과했다. 1회 측정이며, 개발 서버가 시간 초과의 원인이라고 확정한 것은 아니다.
- 바꾸지 않음: `recordRun`·`readCompleteRun`·`runFolderName`, 회귀 테스트 본문, 샘플러·`color-contrast.mjs`·앱 코드·package.json·`web/scripts/run-unit-tests.mjs`.
- 실행 결과: AIWS 실측값은 완료 기록 참조. 미확인: 다크모드 E2E 두 파일의 실제 통과, `PMI_RECORD_CAPTURES=1` 실행에서 대표 결정 8 캡처 생성(운영 세션이 커밋 뒤 확인), lint, 이번 변경 뒤 LM41e 단위 테스트 통과.
- 판단 근거: 4차 검수 지적은 문서의 해석과 결정 요청에 대한 것이라 코드는 건드리지 않았다. `RECORD_ROOT` 표기만 바꾼 것은 옮긴 spec이 이미 커밋된 LM41e 검사에 걸리지 않게 하려는 것이고, 가리키는 폴더와 동작은 같다.

## 2026-12-21 · LM41d 클럽 동시 저장·공개 자료 안정성 E2E 수정(AIWS #311)

- 이 항목은 LM41d 부분 작업(`build/ref/lm41d-p1/`)의 개발일지 본문을 LM41d2에서 옮긴 것이다. 남은 의도 처리(아래 2단계)와 한계 문구는 **LM41d2에서 바뀌었고**, 바뀐 곳마다 '(LM41d2 정정)'을 붙였다. 현재 동작은 바로 아래 LM41d2 항목이 기준이다.
- 근거 자료: `build/e2e-20261220/test-results/`에서 실패 폴더 2개의 `error-context.md`(두 탭 데스크톱, 느린 부속 파일 데스크톱)를 열었다. 두 탭 쪽은 앞 절반만 읽었다. 느린 부속 파일 모바일 폭 폴더는 파일 이름만 확인했고 열지 않았다. 나머지는 코드 읽기다. `run.log`는 열지 않았다. 그 세션은 명령을 실행하지 않았다.
- ① `guest-club.spec.mjs:155` "two tabs saving together preserve both clubs"(실패 폴더는 데스크톱 것만 있고 모바일 폭 것은 없다. run.log로는 확인하지 않음)
  - 증상(error-context, 확인한 것): 2개를 기다렸는데 1개였다. 첫 탭 화면에 '두 번째 탭 구단' 1개만 있고 머리 숫자는 `1 / 10`이다. 첫 탭이 저장한 구단이 **화면 목록에서** 빠졌다.
  - 확인하지 못한 것: 테스트가 목록 개수 단언에서 멈춰 그 뒤의 localStorage 단언까지 가지 않았다. 그래서 저장소에서 영구히 사라졌는지, 화면 갱신만 늦었는지, 아래 추정 원인이 실제 원인인지는 **미확인**이다.
  - 판정: **앱 결함으로 판정**한다. 화면 갱신 문제였더라도 앱 쪽 결함이고, 저장소 손실 가능성이 있는 경로가 코드에 실제로 있으므로 막는다.
    - 추정 원인: Chromium은 탭(렌더러 프로세스)마다 localStorage 사본을 둘 수 있고, 다른 탭의 쓰기는 그 사본에 비동기로 도착한다. Web Lock 허가와 이 도착 사이에는 순서 보장이 없다. 그래서 뒤 탭이 잠금을 얻은 순간 사본에 앞 탭 구단이 아직 없으면, 그 구단이 빠진 목록을 써서 덮을 수 있다. 단위 테스트의 `lateCopyTab`은 이 추정을 흉내 낸 모형이고 실제 브라우저 증명이 아니다.
    - 다른 쓰기 경로는 없다. `CLUB_STORAGE_KEY`에 쓰는 곳은 `saveGuestClub`·`deleteGuestClub` 두 곳뿐이다(grep).
  - 고친 것(`web/app/guest-club.ts`, 화면 `guest-club-panel.tsx`는 넘겨받은 사본에 쓰도록만 바뀜, localStorage 키·내용 형식 그대로):
    - 기록: IndexedDB `pro-meta-guest-clubs-commit`(저장소 `commit`, 키 `library`). 값은 `{ raw }` 또는 `{ raw, next }`(`raw` 위에 `next`를 쓰는 중).
    - `withClubWriteLock(action, deps?)` 순서(잠금 안): 1. 기록을 읽고 `parseClubCommit`로 검사(손상이면 오류, 아무것도 쓰지 않음). 2. 남은 의도 처리 — LM41d 판은 '보이는 글(`raw`·`next`)을 그대로 기록해 정리'였다. **(LM41d2 정정)** 이제 `next`가 보일 때만 정리하고, `raw`가 보이면 저장을 보류한다. 3. 사본이 기록 글과 같아질 때까지 최대 3초(`CLUB_COMMIT_WAIT_MS`) 기다리고 끝내 다르면 거부. 4. 임시 사본에서 변경. 5. 의도 기록 → (재비교) → localStorage → 완료 기록. 성공은 완료 기록 뒤에만 알린다.
    - 손상 판정: 기록 모양과 `raw`·`next` 글 내용(`parseClubLibrary`)을 모두 검사한다.
    - 의도 기록 직후 localStorage를 다시 비교하고, 그사이 바뀌었으면 덮어쓰지 않는다. 바뀐 글이 올바른 목록이면 새 기록으로 남기고, 아니면 기록을 `{ raw: 이전 }`으로 되돌린다.
    - 실패 경로: 의도 기록 실패 → 오류. localStorage 쓰기 실패 → 의도를 되돌리고 원래 오류. 완료 기록 실패 → 성공 대신 오류. 기록 읽기 실패·잠금 API 없음·IndexedDB 없음 → 쓰지 않고 오류.
  - 한계(LM41d 판 문구와 정정):
    - 기록이 생긴 뒤 기록 없이 쓴 값이 남으면 3단계가 계속 거부해 저장·삭제가 막힌다. 데이터는 지우지 않는다(그대로).
    - LM41d 판 문구 "잠금 밖에서 바뀌었는데 기록에 남지 않은 편집은 그 편집을 아직 받지 못한 탭의 저장이 덮을 수 있다. 그 탭은 편집을 볼 수 없어서 어떤 검사로도 막을 수 없다"는 **(LM41d2 정정)** "현재 구현에서 자동 판별 불가하므로 보류"로 바꿨다. 남은 의도가 함께 있으면(의도 기록 뒤 편집이 생기고 기록 정리가 실패한 경우) 그 탭의 저장은 이제 보류된다. 의도도 기록 변화도 없는 편집만은 그 탭이 알아챌 흔적이 없어 현재 구현에서 자동 판별 불가하다(아래 LM41d2 한계).
    - LM41d 판 문구 "완료 기록 전에 탭이 닫힌 저장은 사본이 늦은 탭이 먼저 정리하면 버려질 수 있다"는 **(LM41d2 정정)** 더 이상 맞지 않는다. 사본이 늦은 탭은 `next`를 3초 기다린 뒤 보류한다.
  - 테스트(`web/tests/guest-club.test.mjs`, LM41d 6개, package.json 그대로). E2E(`guest-club.spec.mjs`): 두 탭 테스트는 기대값 그대로 두고 탭별 저장소·거부 안내·화면 목록·기록 일치를 한 묶음으로 비교하는 진단을 앞에 더함. 새 테스트 1개(실제 IndexedDB, 트랜잭션 중단 주입, 새로고침 뒤 남은 의도, 손상 기록 거부).
- ② `publication-reliability.spec.mjs:34` "slow companion files do not block the draft …"(PC·모바일 폭 모두 실패)
  - 증상(error-context): `companionRequests >= 7`을 기대했는데 5였다. 밴픽 1수 진행과 화면은 정상이다.
  - 판정: **테스트가 낡음**이다. `radar-dashboard.tsx` `SCHEDULE_ENABLED && guard(loadScheduleAndChanges(…))` — LM24(2026-12-10 대표 결정 D2-A)부터 기본 빌드는 `schedule.json`·`schedule-changes.json`을 요청하지 않는다.
  - 고친 것: 요청된 부속 파일 이름의 집합을 단언한다(스위치 꺼짐 5개, `VITE_SCHEDULE_ENABLED=true`면 7개). 응답이 하나도 나가지 않았는지(`answered === 0`)도 단언한다. 제품 코드는 바꾸지 않았다.
- 판단 근거: localStorage 형식은 그대로 두고 맞춤용 기록만 IndexedDB에 두었다(저장 형식 이전은 범위가 큼). 불일치 시에는 어느 글이 새것인지 시간으로 짐작하지 않고 거부한다.

## 2026-12-21 · LM41d2 LM41d 부분 작업 마무리 — 클럽 동시 저장의 남은 의도 처리(LM41d 분할, AIWS #315)

- 상태: 구현 끝, 검수·운영 세션 E2E 재실행 대기. 완료 표시는 AIWS가 한다. 명령·테스트는 실행하지 않았다(지시).
- 옮김: `build/ref/lm41d-p1/`의 변경을 git 없이 파일 읽기로 제자리에 다시 적용했다(참고 폴더는 고치지 않음). 저장소 판 `guest-club.ts`·`guest-club-panel.tsx`·`guest-club.spec.mjs`·`publication-reliability.spec.mjs`·`guest-club.test.mjs`는 diff 원본과 같은 것을 확인하고 고쳤다. 문서 세 개는 참고 판으로 덮어쓰지 않고 항목을 더했다.
- 유지(검수 1~4회차 인정): 공개 자료 테스트의 일정 스위치 반영, 3초 뒤 불일치 시 저장 거부, 손상 기록 내용 검사, 쓰기 직전 재비교, 실제 IndexedDB 중단 주입, 두 탭 진단.
- 고친 것(남은 지적 하나): `withClubWriteLock` 1단계.
  - 전(LM41d): 기록에 `next`가 남아 있으면 탭에 보이는 글이 `raw`든 `next`든 그 글을 기록하고 저장을 계속했다. 그래서 의도 기록 뒤 편집이 생기고 기록 정리가 실패한 경우, 그 편집을 받지 못한 탭(`raw`가 보임)이 의도를 버리고 편집을 덮어썼다.
  - 후(LM41d2): `next`가 보일 때(최대 `waitMs`, 기본 3초 기다림)만 `{ raw: next }`로 정리하고 계속한다. 끝내 `raw`가 보이면 새 오류 `CLUB_INTENT_HELD`('…자동으로 판단할 수 없어 저장을 보류했습니다…')로 멈춘다. 기록·localStorage 모두 쓰지 않고 `action`도 실행하지 않는다(편집된 목록과 남은 의도 모두 보존). 둘 다 아니면 예전대로 `CLUB_NOT_CAUGHT_UP`.
  - 이유: `raw`가 보이는 탭은 ① 쓰기 전에 닫힌 저장, ② 거둬들이지 못한 거부된 저장, ③ 다른 탭이 이미 보이는 변경(쓰인 `next`나 기록에 없는 편집)을 아직 받지 못한 탭 중 어느 것인지 현재 구현에서 자동 판별 불가하므로 보류한다.
  - 같이 좋아진 점: 완료 기록 전에 닫힌(또는 완료 기록이 실패한) 저장을, 사본이 늦은 탭이 버리지 않는다(보류). 새 글이 보이는 탭의 다음 저장이 마무리한다.
  - 안내 문구: `UNDO_FAILED`·`CONFLICT_KEPT`는 '이 기기에서 다음 구단 저장은 보류될 수 있습니다'로, `DONE_FAILED`는 '이 구단이 보이는 탭에서 다음에 저장하면 마무리됩니다. 목록을 늦게 받은 탭의 저장은 보류됩니다'로 고쳤다.
  - 코드 주석의 "nothing can protect it"(어떤 검사로도 막을 수 없다)는 "현재 구현에서 자동 판별 불가, 남은 의도가 있으면 보류"로 정정했다.
- 한계(새로 생김·남음):
  - `next`가 localStorage에 끝내 쓰이지 않은 의도(쓰기 전 탭 닫힘, localStorage 거부 뒤 되돌리기 기록 실패, 재비교 충돌 뒤 기록 실패)가 남으면, 그 브라우저의 모든 탭에서 구단 저장·삭제가 계속 보류된다. 데이터는 지우지 않는다. 풀어 주는 방법은 나중 결정으로 올렸다(코드에 해제 경로 없음).
  - 의도도 기록 변화도 없이 잠금 밖에서 생긴 편집(직접 편집, LM41d 이전 판 탭)은 그 편집을 받지 못한 탭이 알아챌 흔적이 없어 현재 구현에서 자동 판별 불가하고, 그 탭의 저장이 덮을 수 있다(LM41d와 같음).
  - 보류 판정까지 최대 3초를 기다린다.
- 테스트(새 테스트 함수 0개, 고쳐 씀):
  - `guest-club.test.mjs`: LM41d 3번째 테스트를 `LM41d2 a leftover intent is kept when this tab shows the new text and held (nothing written) when it shows the old text`로 이름·내용을 바꿈(새 글이면 정리, 옛 글이면 보류·무기록·대기 2회, 늦은 사본이 기다리는 동안 새 글을 받으면 정리, 완료 기록 실패 뒤 늦은 탭 보류·보이는 탭 마무리, 둘 다 아닌 사본 거부, 정리 기록 실패). `failed steps …`의 되돌리기 실패 뒤 다음 저장은 보류·의도 보존으로. `a change made while the intent is being recorded …`의 `stale tab` 분기는 **저장 거부(보류)·편집 목록 보존·기록 보존**을 단언하고, `reverted` 분기도 보류로, 세 분기 모두 기록 쓰기 0회를 단언한다.
  - `guest-club.spec.mjs` 새 E2E 이름을 `… a leftover intent with the old text is held and with the new text is kept after reload …`로 바꾸고, (a) 경우를 '보류 안내·목록 1개·localStorage·기록 그대로'로 바꿨다(보류 판정에 3초 대기가 있어 안내 단언 제한 시간 15초). (b)는 (a) 뒤 상태가 바뀌지 않으므로 처음 저장 글 위에서 진행한다.
- 실행 결과: AIWS 실측값은 완료 기록 참조. 미확인: 단위·E2E 실제 통과, 타입 검사·lint. 운영 세션이 커밋 뒤 `guest-club.spec.mjs`·`publication-reliability.spec.mjs`를 PC·모바일 폭으로 다시 돌린다(완료 기준). 두 탭 테스트는 경합에 달려 있으니 `--repeat-each`로 여러 번 돌린다.
- 판단 근거: 지적이 '`raw`가 보이면 보류'를 요구하므로, 기다림은 `next`만 기준으로 하고 `raw`는 기다림이 끝난 뒤 보류 사유를 고르는 데만 쓴다. 보류 오류를 `CLUB_NOT_CAUGHT_UP`과 다른 문구로 둔 것은 사용자가 '다른 탭 확인'이 필요함을 알게 하고, 테스트가 두 경우를 구분하게 하려는 것이다.

## 2026-12-21 · LM41f 다크모드 대비 E2E의 PC·모바일 판정 불일치 정리(AIWS #316)

- 상태: 구현 끝, 검수·운영 세션 재실행 대기. 완료 표시는 AIWS가 한다. 명령·테스트는 실행하지 않았다(지시).
- 확인한 자료(파일 읽기만): `build/e2e-20261221b/run.log`, 실패 테스트 결과 폴더의 PNG(`mobile-details-nav-unmeasurable-0`·`mobile-boundary-unmeasurable-0/1`·`pc-boundary-unmeasurable-0`·`mobile-details-nav`·`pc-details-nav`·`test-failed-2`).
  - 측정 불가 목록·보고 JSON은 첨부 본문이라 `trace.zip` 안에만 있다. 이 세션은 압축을 풀 수 없어 항목별 이유(`background-not-uniform`/`background-capture-failed`)와 `firstMismatch` 좌표는 **미확인**이다.
  - 로그의 불일치 3건은 `boundary` p(첫 줄 '이 에이전트는 …'), `details-nav` 영역, 그 안의 '모의 밴픽으로' 버튼이다. 모두 PC 통과·모바일 측정 불가다. '검증 경계'(b)는 PC·모바일 모두 측정 불가라 불일치가 아니다.
  - 측정 불가 캡처 PNG는 `attachCapture`(요소 스크린샷, 글자 보임)라서 글자를 숨긴 균일성 캡처가 아니다. 그래서 '둥근 테두리 안 글자'로 보이는 것은 원인을 보여 주지 않는다.
- 원인 판단(검수 1차 F3·F9 반영해 정정): **스크롤 경합 가설**이다. 실제 항목별 원인은 미확인이고, 앱 결함 여부도 미확인이다. 앱 코드에서는 결함을 찾지 못했다. 샘플러에서는 아래 경합 경로를 코드로 확인해 고쳤다.
  - 앱 `globals.css` 5행이 `html { scroll-behavior: smooth }`다. Playwright 설정·테스트 컨텍스트에는 `reducedMotion`이 없다. `draft-studio.css` 236행의 `scroll-behavior: auto`는 `prefers-reduced-motion: reduce`일 때 `main` 안 요소에만 걸리고, 스크롤하는 `html`에는 걸리지 않는다.
  - 가림 판정(`sampleRegion` 안 `hitBlock`)의 `scrollIntoView`·`scrollBy`도 같았다(검수 1차 F2). 화면 밖 줄은 아직 옮겨지기 전 위치에서 읽혀 `text-point-off-screen` 같은 측정 불가가 될 수 있었다. 이 단계에서 측정 불가가 되면 뒤의 캡처는 이를 되돌리지 못한다.
  - 샘플러 `hideItemText`의 `el.scrollIntoView({ block: "center" })`와 `lineClip`의 `window.scrollBy(x, y)`는 behavior를 주지 않아 CSS를 따라 **부드럽게** 스크롤한다. 그런데 `lineClip`은 호출 직후(아직 움직이기 전이나 도중) 줄 사각형을 읽어 clip을 자르고, `page.screenshot`은 그 뒤에 찍는다. 그 사이 화면이 움직이면 같은 clip에 다른 자리(버튼 테두리, 다음 줄, 옆 상자 등)가 찍혀 `background-not-uniform`이 된다.
  - PC·모바일이 갈린 이유(추정): 가운데로 옮기는 거리가 화면 크기(1440×1000 / 390×844)와 배치에 따라 다르다. 그래서 각 항목을 잴 때 스크롤이 생기는지, 얼마나 움직이는지가 화면마다 다르다. 같은 줄에서 '모의 밴픽으로' 버튼(앞 항목)은 측정 불가이고 '선택한 두 팀 분석' 링크(뒤 항목, 이미 가운데로 옮겨진 뒤)는 통과했다. 이 결과는 위 설명과 맞지만, 항목별 이유와 좌표는 미확인이다.
  - 남은 후보(가능성을 낮게 봤지만 배제하지 않음): 모바일 고정 아래 메뉴(`app-navigation.css` 173행, 그림자 `0 -6px 25px`). `test-failed-2.png`에서 '검증 경계' 아래에 의견 보내기·하단 고지가 더 있어 p를 가운데로 옮길 수 있다. 그래서 아래 메뉴·그림자와 겹칠 가능성은 낮다고 봤다(확정 아님, 배제하지 않음). 줄 사각형이 line-height보다 높은 문제(LM41a)도 배제하지 않는다. 화면 폭에 따라 줄바꿈과 상자 배치가 달라 모바일에서만 나타날 수 있기 때문이다(검수 1차 F3). 둘 다 남은 후보이고, 재실행의 항목별 이유로 가린다.
- 고친 것(`web/tests/e2e/dark-contrast-sampler.mjs`만, 앱 코드 그대로):
  - `sampleRegion` 안 `hitBlock`(검수 1차 F2·F8): `scrollIntoView`와 줄별 `scrollBy`에 `behavior: "instant"`. 이로써 샘플러의 스크롤 4곳이 모두 즉시 이동이다.
  - `hideItemText`: `scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" })`.
  - `lineClip`: `window.scrollBy({ left, top, behavior: "instant" })`. clip과 함께 자른 시점의 줄 사각형·`scrollX`·`scrollY`(`placed`)를 돌려준다.
  - 새 `lineMovedDuringCapture`: 캡처 직후 같은 줄 사각형과 스크롤 위치를 다시 읽어 `placed`와 정확히 비교한다. 하나라도 다르거나 줄을 못 찾으면 오류 문구를 돌려준다. `captureUniformity`는 그 오류를 `uniformity.error`로 두고 `uniform: null`이 되어 `background-capture-failed`다. 그 픽셀로는 통과도 '균일하지 않음'도 정하지 않는다. 판정을 느슨하게 하는 경로는 없다. 이 검사는 **캡처 전후 위치 차이**만 검출한다. 캡처 도중 움직였다가 같은 자리로 돌아온 경우는 잡지 못한다(검수 1차 F6).
  - 머리 주석의 보장 3에 LM41f 내용을 더했다.
- 그대로: 대비 기준 4.5:1, 허용 오차 1, `compareViewVerdicts` 단언과 `dark-mode-contrast.spec.mjs` 본문, 대표 결정 8(`PMI_RECORD_CAPTURES=1`일 때만 기록 폴더에 씀), 측정 불가 목록 형식.
- 테스트(`dark-mode-contrast-sampler.spec.mjs`, 새 함수 3개, 19 → 22개, desktop만 실행·mobile-width에서는 기존처럼 건너뜀):
  - `LM41f: with html scroll-behavior smooth the hidden-text capture waits for no animation and passes plain text`: 새 고정 HTML `SMOOTH_FIXTURE`(`html { scroll-behavior: smooth }`, 화면 가운데보다 100px 넘게 아래 있는 글자, 바로 아래 흰 상자). 검수 1차 F1·F7: 처음의 고정 460px 여백은 desktop 1000px 화면에서 글자를 가운데보다 위에 두어 가드·스크롤 단언과 모순됐다. 그래서 여백을 `calc(100vh - 60px)`로 바꿨다(줄 위 ≈ 100vh−56px, 아래 ≈ 100vh−36px, 높이 약 300px 넘는 화면이면 가운데보다 100px 넘게 아래). 가드 3가지를 둔다. ① 이 브라우저에서 smooth가 정말 비동기로 움직이는지 확인하고 instant로 맨 위로 되돌린다. ② 줄이 화면 안이고 가운데보다 아래에 있다. ③ 흰 상자가 p 바로 아래서 시작한다. 그 뒤 통과·`uniform: true`, 그리고 검사가 실제로 스크롤했는지를 단언한다. 고치기 전 코드라면 clip에 흰 상자가 찍혀 `background-not-uniform`이 될 배치다(고치기 전 코드로는 실행하지 않음, 미확인).
  - `LM41f: a page that moves between cutting the clip and the capture is background-capture-failed, never pass or not-uniform`: 캡처 직전 7px 스크롤하는 `grab`을 넣어 `background-capture-failed`, 오류 `line box moved during capture (… scrollY …)`, 목록 항목, style 바이트 복원, 그리고 같은 페이지 기본 캡처의 통과(대조)를 단언한다.
  - `LM41f: with html scroll-behavior smooth an off-screen multi-line target is hit-tested and captured after instant scrolls and passes`(검수 1차 F4·F8): 새 고정 HTML `OFFSCREEN_FIXTURE`. smooth 페이지에서 네 줄짜리 p(`line-height: 50vh`, 높이 200vh)가 화면 아래 밖에서 시작한다. 가운데 정렬 뒤에도 첫 줄과 끝 줄이 화면 밖이라 `hitBlock`과 `lineClip`의 줄별 `scrollBy` 경로를 탄다. 가드는 smooth 적용, 시작 scrollY 0, 네 줄 모두 화면 아래 밖, p가 화면보다 높음이다. 통과, `uniform: true`·`lines: 4`, 측정 불가 0건, 스크롤이 화면 높이보다 많이 됐는지를 단언한다. 고치기 전 코드라면 `text-point-off-screen`이 될 배치다(고치기 전 코드로는 실행하지 않음, 미확인).
- 실행 결과: AIWS 실측값은 완료 기록 참조. 미확인: 새 테스트 실제 통과, Chrome의 `behavior: "instant"` 동작(사양에 있는 값), 앱 spec PC·모바일 판정 일치, lint, 실제 실패 3건의 항목별 측정 불가 이유와 픽셀 좌표(검수 1차 F5, 보고 JSON이 `trace.zip` 안에 있어 확보하지 못함).
- 남은 한계: 이번 원인이 스크롤이 아니면(예: 모바일에서만 어떤 칠이 줄에 겹침), 고친 뒤에도 같은 단언이 실패할 수 있다. 그때는 보고 JSON(`lm36b-contrast-report.json`)의 항목별 `uniformity.error`·`firstMismatch` 좌표로 다시 판정한다. 기대값을 낮추거나 단언을 빼지 않는다.
- 판단 근거: 스크롤만 instant로 바꾸면 다른 원인(중첩 스크롤 상자, 늦은 배치 변경)으로 움직일 때 다시 조용히 틀린 픽셀을 쓸 수 있다. 그래서 캡처 뒤 위치 재확인을 같이 두었다. 움직였으면 측정 불가로 남겨 통과로 새지 않게 했다.
- 다음 할 일: 운영 세션이 커밋 뒤 `dark-mode-contrast.spec.mjs`·`dark-mode-contrast-sampler.spec.mjs`를 실제로 다시 돌린다(desktop 프로젝트, 필요하면 `PMI_RECORD_CAPTURES=1`).

## 2026-12-21 · LM41g LM41f 새 시험의 시간 의존 실패 정리(AIWS #317)

- 상태: 구현 끝, 검수·운영 세션 재실행 대기. 완료 표시는 AIWS가 한다.
- 배경(운영 세션 실측, DEVLOG): LM41f 커밋 뒤 두 파일 실행에서 `dark-mode-contrast-sampler.spec.mjs:853` [desktop]의 사전 확인 `smoothGuard`가 실패했다. 부드러운 스크롤이 도는 중에 `scrollTo({top: 0, behavior: "instant"})`를 하고 두 프레임 뒤 읽은 `scrollY`가 0이 아니라 28이었다. 3개만 다시 돌리면 통과해서, 함께 돌 때만 나는 시간 의존 실패로 본다(추정). 원인(합성 스레드에서 돌던 애니메이션이 순간 스크롤 뒤에도 몇 프레임 더 반영되는지 등)은 미확인이다.
- 고친 것(`web/tests/e2e/dark-mode-contrast-sampler.spec.mjs`의 `smoothGuard`만):
  - 그대로: `scrollIntoView` 직후 위치가 그대로인지(부드러운 스크롤이 실제로 애니메이션되는지), 스크롤이 시작됐는지 확인.
  - 바꿈: 진행 중인 스크롤과 경합하지 않는다. 먼저 스크롤이 **끝날 때까지** 기다린다. 끝남의 기준은 문단 중심이 화면 중심과 1px 이내이고, 100ms 간격으로 두 번 읽은 `scrollY`가 같고 0보다 큰 것이다(`expect.poll`, 최대 10초). 그 뒤 순간 스크롤로 맨 위로 가서 바로 0인지, 그리고 `STAY_MS`(300ms) 동안 25ms 간격으로 주기적으로 관측한 위치가 모두 0인지 확인한다. 프레임 수가 아니라 시간 기준이다. 관측 사이의 모든 순간에 0이었다는 보장은 아니다(검수 1차 F2·F5).
  - 바꾸지 않음: 샘플러(`dark-contrast-sampler.mjs`), 순간 스크롤·캡처 뒤 위치 재확인 판정, 세 시험의 기대 판정, 다른 고정 HTML.
- 코드 재확인(샘플러가 부드러운 스크롤 도중 측정을 시작하는지, 읽기만 함):
  - `dark-contrast-sampler.mjs`에서 페이지를 스크롤하는 호출은 4곳이고 모두 `behavior: "instant"`다. `hitBlock`의 `scrollIntoView`(295행)·`scrollBy`(304~307행), `hideItemText`의 `scrollIntoView`(492행), `lineClip`의 `scrollBy`(513~516행)다.
  - `focus`·`click`·`hover`·마우스·키보드·`scrollTop`/`scrollLeft` 대입·`location.hash` 같은 다른 스크롤 원인은 샘플러에 없다(검색 확인).
  - 예외 후보 1개: 영역 보고를 기록한 뒤의 첨부 캡처 `locator.screenshot`(729·742행, `attachCapture` 사용 시)은 Playwright가 요소를 화면으로 스크롤한다. 이 스크롤이 `scroll-behavior: smooth`를 따르는지는 미확인이다. 따른다면 다음 영역의 측정이 그 애니메이션 도중에 시작될 수 있다.
  - 정정(검수 1차 F4, 이 항목의 처음 판은 "그 경우에도 캡처 전후 위치가 다르면 측정 불가로 남아 통과로 새지 않는다"고 적었다): 위치 검사(`lineMovedDuringCapture`)는 `captureUniformity` 안에서 숨긴 글자 배경 캡처 전후(`lineClip` → 캡처 → 재확인)에만 적용된다. 비교 기준은 그 줄의 `lineClip`에서 새로 만들어진다. 첨부 캡처에는 위치 검사가 없다. 첨부 캡처가 일으킬 수 있는 스크롤부터 다음 영역의 측정 시작(가림 판정 `hitBlock` 포함)까지 전체를 보호하는지는 미확인이다. 이번 작업에서는 고치지 않았다(샘플러 판정 불변 조건). 후속 확인 항목으로 남긴다(F6).
  - 구분(검수 1차 F1): 위에서 확인한 것은 "샘플러가 직접 부르는 스크롤 호출이 모두 순간 이동"이라는 사실뿐이다. "측정을 시작할 때 진행 중인 부드러운 스크롤이 없다"는 보장은 이 코드 확인만으로 확정되지 않았다(미확인).
  - 앱 spec(`dark-mode-contrast.spec.mjs`)이 샘플러를 부르기 전의 이동·클릭은 이번 범위 밖이라 보지 않았다(미확인).
- 테스트: 새 함수 0개(사전 확인 도우미만 고침, sampler spec 22개 그대로). 실행 결과: AIWS 실측값은 완료 기록 참조. 미확인: 실제 통과, 여러 시험을 함께 돌릴 때 재발 여부(검수 1차 F3).
- 후속 확인 후보(검수 1차 F6, 등록 여부는 나중 결정): 첨부 캡처의 Playwright 스크롤이 부드럽게 도는지, 다음 영역 측정이 그 도중에 시작되는지 확인한다. 이번에는 샘플러 판정을 바꾸지 않는다.
- 판단 근거: 실패는 "진행 중인 애니메이션을 순간 스크롤이 정해진 프레임 안에 이긴다"는 전제가 부하에서 깨진 것이다. 이 전제는 사전 확인이 보장할 필요가 없는 것이다(샘플러는 스스로 순간 스크롤만 쓴다). 그래서 기다린 뒤 순간 이동하는 방식으로 바꿨다. 300ms·100ms·1px는 판정값이 아니라 정지 확인용이다.
- 다음 할 일: 운영 세션이 커밋 뒤 `dark-mode-contrast.spec.mjs`·`dark-mode-contrast-sampler.spec.mjs`를 실제로 다시 돌린다.

## 2026-12-31 · LM45 웹 단위 테스트가 띄우는 Vite 서버의 변경 감시 끄기(AIWS #371)

- 상태: 구현 끝, AIWS 테스트·검수 대기. 완료 표시는 AIWS가 한다.
- 배경: `npm test`와 `test_web_suite_passes`가 단독 실행에서도 300초 제한에 걸렸다. 운영 세션 실측(같은 PC, 모듈 7개 불러오기)은 기존 설정 4.1~4.9초, 감시를 끈 설정 0.3초였다. 전체 묶음이 얼마나 줄어드는지는 이 세션에서 미측정이다.
- 코드 확인(설치된 Vite 8.0.13): `server.watch`가 `null`이 아니면 `middlewareMode`와 관계없이 root(`web` 폴더)를 감시한다. `null`이면 아무것도 감시하지 않는 감시자를 쓴다. `server.ws`가 `false`면 웹소켓 서버를 만들지 않는다.
- 고친 것
  - 새 `web/tests/vite-server.mjs`: `NO_WATCH_SERVER`(`watch: null, hmr: false, ws: false`), `withoutWatch(options)`, Vite와 사용법이 같은 `createServer(options)`. 호출한 쪽이 감시를 켜는 옵션을 넘겨도 꺼진다. 나머지 옵션과 넘긴 객체는 바꾸지 않는다.
  - `web/tests`에서 Vite를 직접 불러오던 107개 파일(`shared-vite.mjs`·`current-draft-evaluation-lib.mjs`·`e2e/worlds-final-response.spec.mjs` 포함)의 불러오기 한 줄을 이 파일로 바꿨다. 본문·단언·각 파일의 `server: { middlewareMode: true }` 표기는 그대로다.
  - `web/package.json`: `test` 실행 목록 끝에 새 테스트 파일 1개를 더했다. 의존성은 그대로다.
- 예외 파일: 없음. `web/tests`에서 변경 감시·HMR을 시험하는 테스트를 찾지 못했다(검색 확인). `solo-review-storage-browser-review.test.mjs`는 실제 포트를 열지만 IndexedDB를 시험하므로 같은 설정을 쓴다(`npm test` 목록에 없는 파일이며, 바꾼 뒤 실행은 미확인).
- 테스트: 새 파일 `web/tests/vite-server.test.mjs`, 새 함수 1개, 기존 테스트 함수 추가·제거 0개. 확인 내용은 네 가지다. ① 검사식이 정적·동적 import, `require`, 하위 경로, `node_modules` 경로를 잡는지. ② `web/tests` 전체(e2e 포함)에서 Vite를 직접 불러오는 파일이 `vite-server.mjs`뿐인지. ③ 감시를 켜는 옵션을 넘겨도 꺼지는지. ④ 실제 서버의 최종 설정과 감시 목록. 실행 결과와 시간: AIWS 실측값은 완료 기록 참조.
- 한계: 검사는 파일 글자를 본다. 패키지 이름을 이어 붙여 만드는 우회는 잡지 못한다.
- 바꾸지 않음: 단언, 동시 실행 수, 시간 제한(300초·900초), 앱 화면 코드. `web/scripts`의 도구 5개도 같은 방식으로 Vite 서버를 띄우지만 작업 범위(`web/tests`) 밖이라 그대로다.
- 판단 근거: 설정 값만 공유하면 새 파일이 펼쳐 넣기를 빠뜨릴 수 있다. 그래서 감시를 끄는 `createServer`를 한 곳에 두고, 직접 불러오기를 금지하는 쪽을 골랐다. 파일마다 한 줄만 바뀐다.
- 미확인: 전체 통과, 실행 시간, lint, 타입 검사, E2E(`worlds-final-response`), `test:pages`.

## 2026-12-31 · LM44 출시를 막는 lint 오류 14건 고치기(AIWS #372)

- 상태: 구현 끝, AIWS 테스트·검수 대기. 완료 표시는 AIWS가 한다.
- 배경: LM42 실제 실행에서 `web`의 `npm run lint`가 오류 14건, 경고 1건으로 실패했다. `pages.yml`은 lint가 실패하면 빌드 전에 멈춘다.
- 고친 것
  - `web/app/draft-position-stack.tsx`·`web/app/simulation-readiness-panel.tsx`: 안내 문구의 작은따옴표 2개씩을 `&#39;`로 적었다(`react/no-unescaped-entities` 4건). 화면에 보이는 글자는 그대로다.
  - `web/app/minimap-simulation.ts`: 정규식 대신 새 `hasControlCharacter`가 문자 코드를 비교한다(`no-control-regex` 1건). 거부 범위는 예전과 같은 U+0000~U+001F와 U+007F다.
  - `web/tests/e2e/dark-mode-contrast.spec.mjs`: `({}, testInfo)` 9곳(`beforeEach` 1개, 시험 8개)을 인자 없는 함수와 `test.info()`로 바꿨다(`no-empty-pattern` 9건). 단언과 시험 이름은 그대로다.
- 재발 방지: `web/package.json`의 `test`를 `npm run lint && npm run build && …`로 바꿨다. pytest의 `test_web_suite.py`도 `npm test`를 부르므로 lint를 함께 돌린다.
- 테스트: 새 함수 2개. `simulation-core.test.mjs`의 `LM44 minimap: …`은 U+0000~U+0080 전체를 이름 가운데에 넣고, U+0000·U+001F·U+0020·U+007F는 이름 양 끝에도 넣어 본다. `unit-test-runner.test.mjs`의 `LM44 npm test …`는 명령 순서와 lint 실패를 숨기는 표기가 없는지를 글자로 확인한다(실제 lint 실패를 일으켜 보지는 않는다). 실행 결과: AIWS 실측값은 완료 기록 참조.
- 판단 근거: lint를 맨 앞에 두면 오류가 있을 때 빌드와 테스트 시간을 쓰지 않고 멈춘다. 300초 제한은 단위 테스트 실행기에만 걸리므로 lint 시간은 들어가지 않는다. pytest 쪽 900초 제한에는 들어간다(늘어나는 시간은 미측정).
- 바꾸지 않음: lint 규칙, 무시 주석·무시 폴더, 의존성, 시간 제한, 워크플로, `workspace-header.tsx`의 경고 1건. `web/scripts/test-timing.mjs`에 전부터 있던 무시 주석 1개도 그대로다. CI(`ci.yml`)는 lint 단계가 따로 있어 lint를 두 번 돌린다.
- 미확인: lint 오류 0, 타입 검사, 전체 테스트 통과, 다크모드 E2E 실행.

## 2026-12-31 · LM46 출시 후보 기록·비교 도구, 파일을 쓰지 않는 구조(AIWS #374)

- 상태: 구현 끝, AIWS 테스트·검수 대기. 완료 표시는 AIWS가 한다.
- 배경: LM43은 도구가 파일을 쓰는 구조라 확인과 쓰기 사이의 틈이 계속 지적됐다. 그래서 도구가 파일을 쓰지 않는 구조로 나눠 다시 만들었다. `build/ref/lm43-p1/`은 읽기만 했고 고치지 않았다.
- 만든 것
  - `web/scripts/release-candidate-core.mjs`(순수 함수), `web/scripts/release-candidate.mjs`(명령 `candidate`·`manifest`·`compare`), `docs/RELEASE_CANDIDATE.md`.
  - `node:fs`에서는 읽기 함수 7개만 가져온다. 파일은 `openSync(…, "r")`로만 연다.
  - `candidate`: git 확인 → 환경 변수 결정 → `npm run build:pages` 한 번 → `dist-pages` 두 번 읽기 → git과 `.env` 파일 재확인. 빌드 출력은 버린다.
- 판단 근거
  - 빌드 출력을 가리지 않고 통째로 버린다. 일부만 가리면 값이 나뉘어 찍힐 때 새어 나올 수 있다. Vite의 `DEBUG` 출력도 값을 찍으므로 읽기 전에 끈다.
  - 값이 없는 변수는 빈 값으로 채우지 않는다. 채우면 평소 빌드와 바이트가 달라질 수 있다. 대신 `.env` 파일과 `static-site` 폴더의 지문을 빌드 전후로 비교한다.
  - `dist-pages`가 링크이면 빌드 전에 거부한다. 기존 빌드가 링크 너머에 쓰는 것을 막기 위해서다.
  - JSON은 ASCII로 내고 상태는 `set`·`unset`·`unconfirmed`로 적는다. Windows PowerShell 5.1의 `>`가 글자 형식을 바꾸기 때문이다. 한국어 표시('있음'·'없음'·'미확인')는 요약에 나온다.
- 테스트: 새 파일 1개, 새 함수 12개. 쓰기 함수·쓰기용 열기 표시가 있으면 실패하는 소스 검사와, 명령 전후 폴더 비교를 함께 둔다. 가짜 빌드 명령과 임시 폴더만 쓴다. 폴더 링크를 못 만들면 1개, git을 못 쓰면 1개를 건너뛴다. 실행 결과: AIWS 실측값은 완료 기록 참조.
- 한계: 소스 검사는 글자를 보는 검사다. 같은 `dist-pages`에 빌드 두 개를 동시에 돌리는 것은 지원하지 않는다. 나머지는 `RELEASE_CANDIDATE.md`의 '한계'에 있다.
- 바꾸지 않음: `vite.pages.config.ts`, 의존성, 워크플로, 앱 화면 코드. `verify-url`·`rehearse-rollback`은 LM47이다.
- 검수 1차 FAIL 수정(Codex)
  - 원인: `isEnvList`가 이름의 모양과 중복만 봐서, 모르는 이름 하나만 있는 기록도 받았다. 이제 `PUBLIC_ENV_NAMES` 7개와 정확히 같아야 한다(순서는 무관). 앱의 변수 목록이 바뀌면 예전 JSON은 거부된다.
  - 테스트: 함수 수는 12개 그대로다. 손상 기록 테스트에 누락·교체·추가 등 5가지를 더하고, 링크 테스트에 두 번 읽는 사이 `dist-pages`가 링크로 바뀌는 경우를 더했다.
  - 문서: 링크 거부는 확인 시점 기준이다. 한 번 읽는 도중의 바꿔치기는 보장하지 않는다.
- 미확인: 테스트 통과, lint, 실제 Pages 빌드로 한 `candidate` 실행, 실제 PowerShell 5.1 `>` 저장, 실행 중 취소(Ctrl+C), 한 번 읽는 도중의 링크 바꿔치기.

## 2026-12-31 · LM47 출시 후보 주소 대조·되돌리기 연습, 파일을 쓰지 않는 구조(AIWS #375)

- 상태: 구현 끝, AIWS 테스트·검수 대기. 완료 표시는 AIWS가 한다.
- 만든 것(LM46의 두 파일에 더함)
  - `verify-url`: `build/ref/lm43-p1/`의 GET 대조 코드를 옮겨 다듬었다. 참고 폴더는 고치지 않았다. 동시 4개, 요청 15초, 전체 300초, 다른 프로토콜·호스트·포트로는 이동하지 않는다.
  - `rehearse-rollback`: 폴더 복사·이름 변경 코드는 옮기지 않고 새로 썼다. `127.0.0.1` 임시 포트의 서버가 요청 때마다 디스크에서 읽는다. 단계마다 모든 파일과, 다른 후보에만 있는 파일의 404를 확인한다.
- 판단 근거
  - 서버는 미리 읽은 목록이 아니라 실제 폴더를 보고 답한다. 목록만 보면 404 확인이 항상 통과해 의미가 없다. Windows에서도 대소문자가 다르면 404다(Pages와 같게).
  - 겹침은 경로 글자가 아니라 폴더의 장치·파일 번호로 비교한다. 대소문자나 짧은 이름으로 적어도 같은 폴더를 알아낸다.
  - 내용이 같은 두 후보는 거부하지 않고 '의미 없음'으로 알린다(종료 코드 0). 작업 설명이 '거부'와 '알린다'를 구분했기 때문이다.
  - 시간 상한은 상수로 두고 명령 옵션은 만들지 않았다. 부분 작업의 전체 180초는 느린 회선을 생각해 300초로 늘렸다(추정이며 실제 소요 시간은 미측정).
  - 중단 신호를 받으면 서버를 닫고 종료 코드 2로 끝낸다.
- 테스트: 새 함수 10개(12 → 22개). LM46의 쓰기 금지 검사는 그대로 두고, 허용 목록에 `node:http`의 `createServer`·`request`와 `node:https`의 `request`만 더했다. 거부 예시도 2개 늘렸다. 폴더 링크를 못 만들면 새 테스트 1개를 건너뛴다. 실행 결과: AIWS 실측값은 완료 기록 참조.
- 바꾸지 않음: `package.json`, `vite.pages.config.ts`, 의존성, 워크플로, 앱 화면 코드. 실제 Pages 반영·Push·워크플로 실행 없음.
- 미확인: 테스트 통과, lint, 실제 Pages 주소·https 대조, 실제 두 후보로 한 연습, 실제 키보드 Ctrl+C.

## 2026-12-31 · LM48 새로 고침 뒤 "이 픽 바꾸기"에서 자동 상대 이어가기(AIWS #377)

- 상태: 구현 끝, AIWS 테스트·검수 대기. 완료 표시는 AIWS가 한다.
- 문제: 자동 상대 연습을 20/20까지 끝내고 새로 고침한 뒤 내 픽을 바꾸면, 상대 차례에서 멈추고 이어가기 안내도 없었다. 저장 복원과 `nextSoloResume`이 모두 끝난 세트를 버렸기 때문이다.
- 고친 것
  - `web/app/solo-resume.ts`: 끝난 세트를 복원하면 안내 대신 '대기' 상태(`finished`)를 둔다. 화면에는 나오지 않는다. 그 판에서 내 진영 픽 바꾸기에 들어갔을 때만 되감긴 판의 이어가기 안내로 바뀐다. 기록 수는 되감긴 판에 남은 것만 센다. 새 순수 함수는 `restoredSoloResume`과 `soloResumeOrigin`이다.
  - `web/app/draft-lab.tsx`: 저장 복원과 렌더 중 판정을 위 함수에 연결했다. 안내 문구와 버튼, 누른 뒤의 동작(`resumeSoloPractice`)은 그대로다.
  - 픽 바꾸기에 들어가 안내가 나오면 화면을 안내 위치로 옮긴다. 안내가 없으면 전처럼 선택 영역으로 옮긴다.
- 판단 근거
  - 안내가 판 위쪽에 있어, 기존처럼 선택 영역으로 옮기면 안내를 못 보고 지나칠 수 있다.
  - "원래 밴픽으로 돌아가기"는 대기 상태도 판과 함께 되돌린다. 그러지 않으면 돌아온 뒤 다른 내 픽을 바꿀 때 같은 문제가 다시 생긴다. 돌아온 결과 화면에는 안내가 없다.
- 그대로인 것: 상대 진영 픽 바꾸기, 링크·파일·보관함·친구 방, 끝나지 않은 세트의 규칙, 저장 형식, 의존성.
- 남은 한계: 안내를 누르지 않고 픽을 먼저 확정하면 안내가 사라진다(끝나지 않은 세트의 기존 규칙과 같음). 그때는 양 팀을 직접 고르거나 '상대 자동 밴픽'을 켠다. 켜면 기존 규칙대로 자동 선택 기록이 지워진다.
- 테스트: `solo-resume.test.mjs`에 새 함수 4개, `e2e/solo-resume.spec.mjs`에 새 시험 1개. 기존 단언은 바꾸지 않았다. 실행 결과: AIWS 실측값은 완료 기록 참조.
- 미확인: 단위 테스트·E2E 통과, 타입 검사, lint, 실제 휴대폰 화면.

## 2026-12-31 · LM49 첫 차례 확정 버튼 위치와 준비 중 안내의 하단 색(AIWS #378)

- 상태: 구현 끝, AIWS 테스트·검수 대기. 완료 표시는 AIWS가 한다.
- 문제 ①: PC 1366×768과 1440×900에서 첫 차례에 챔피언을 누르면 '밴 확정'이 잘리거나 안 보였다. `draft-studio.css`가 확정 줄의 화면 고정을 꺼 두었기 때문이다.
- 고친 것 ①
  - `web/app/draft-lab.tsx`: 차례가 열려 있으면 확정 줄에 `data-pinned`를 붙인다. 관측 목록에서 올린 챔피언(`poolStaged`)이면 붙이지 않아 기존 스크롤 동작이 그대로 남는다.
  - `web/app/draft-studio.css`: `data-pinned`가 있는 줄만 화면 아래에 붙인다(`position: sticky`). 960px 이하에서는 하단 메뉴 위에 붙는다. 줄의 원래 자리가 남으므로 카드와 목록이 밀리지 않는다.
  - `.draft-picker`를 grid에서 세로 flex로 바꿨다. grid 칸 안의 sticky는 자기 줄을 벗어나지 못해 붙지 않는다.
  - 키보드로 카드를 옮겨 갈 때 초점이 붙은 줄 뒤로 숨지 않게 화면 아래 스크롤 여백(`scroll-padding-bottom`)을 늘렸다.
- 문제 ②: `/creator/` 준비 중 안내의 하단 고지가 밝은 보라색이었다. ROADMAP은 전역 `footer` 규칙을 원인으로 적었지만, 이 화면에는 `<footer>`가 없다. 실제 원인은 `globals.css`의 `.legal-notice`(`#4f45d6`)다.
- 고친 것 ②: `web/app/legacy-workspace.css`에 `creator-unavailable`·`proof-unavailable` 화면에만 걸리는 규칙을 더했다. 바탕 `#111214`, 글자 `#a7a9ad`. 전역 규칙과 다른 화면은 그대로다.
- 판단 근거: 챔피언을 올리기 전에도 줄을 붙여 둔다. 올린 순간에만 나타나면 화면 아래쪽 카드를 두 번 눌렀을 때 두 번째 누름이 확정 버튼에 닿을 수 있다.
- 남은 한계
  - 화면이 낮으면 붙은 줄이 목록 아래쪽을 덮는다. 페이지를 내리면 줄이 원래 자리로 돌아가 모두 보인다.
  - 키보드로 확정 줄에 들어갈 때 스크롤 여백 때문에 페이지가 조금 내려갈 수 있다(미확인).
- 테스트: 새 파일 `web/tests/e2e/first-turn-lock-in.spec.mjs`(시험 7개). 1366×768·1440×900은 `desktop`, 390×844는 `mobile-width` 프로젝트에서만 돌고 다른 쪽은 건너뛴다. 기존 단언은 바꾸지 않았다. 실행 결과: AIWS 실측값은 완료 기록 참조.
- 미확인: E2E·단위 테스트 통과, 타입 검사, lint, 실제 브라우저와 휴대폰 화면.

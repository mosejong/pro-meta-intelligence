# 개발 기록 안내

개발일지 본문은 [`DEVELOPMENT_LOG.md`](DEVELOPMENT_LOG.md)에 있다. 인계 문서(`.handoff/CURRENT.md`)와 기존 LM 작업 기록이 모두 그 파일을 쓴다. 이 파일에는 작업별 짧은 요약과 본문 위치만 적는다.

## 2026-12-31 · LM49 첫 차례 확정 버튼 위치와 준비 중 안내의 하단 색(AIWS #378)

- 상태: 구현 끝, AIWS 테스트·검수 대기.
- 고친 것: 밴픽 차례 동안 취소·확정 줄이 화면 아래에 붙어 있다. 카드와 목록은 움직이지 않는다. 관측 목록에서 고르면 전처럼 확정 줄로 화면을 옮긴다. `/creator/`와 `/proof/` 준비 중 안내의 하단 고지는 어두운 바탕이다.
- 정정: ROADMAP은 보라색의 원인을 전역 `footer` 규칙으로 적었지만, 실제 원인은 `globals.css`의 `.legal-notice` 규칙이다.
- 남은 한계: 화면이 낮으면 붙어 있는 줄이 목록 아래쪽을 덮는다. 페이지를 내리면 보인다.
- 테스트: E2E 새 파일 `first-turn-lock-in.spec.mjs`. 실행 결과: AIWS 실측값은 완료 기록 참조. 통과, 타입 검사, lint, 실제 화면은 이 세션에서 미확인이다.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM49' 항목.

## 2026-12-31 · LM48 새로 고침 뒤 "이 픽 바꾸기"에서 자동 상대 이어가기(AIWS #377)

- 상태: 구현 끝, AIWS 테스트·검수 대기.
- 고친 것: 이 기기에서 복원한 끝난 자동 상대 연습에서 내 픽 바꾸기에 들어가면 기존 이어가기 안내가 나온다. 누르기 전에는 상대가 움직이지 않는다. 결과 화면과 상대 픽 바꾸기에는 안내가 없다.
- 남은 한계: 안내를 누르지 않고 픽을 먼저 확정하면 안내가 사라진다(기존 규칙).
- 테스트: 단위 새 함수 4개, E2E 새 시험 1개. 실행 결과: AIWS 실측값은 완료 기록 참조. 통과, 타입 검사, lint는 이 세션에서 미확인이다.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM48' 항목.

## 2026-12-31 · LM47 출시 후보 주소 대조·되돌리기 연습, 파일을 쓰지 않는 구조(AIWS #375)

- 상태: 구현 끝, AIWS 테스트·검수 대기.
- 만든 것: LM46 도구에 명령 `verify-url`과 `rehearse-rollback`을 더했다. 연습은 폴더를 복사하지 않고, `127.0.0.1` 읽기 전용 서버가 읽는 폴더를 이전 → 새 → 이전으로 바꾸며 대조한다. 실제 Pages 전환을 재현한 것이 아니다.
- 쓰기 금지 규칙은 그대로다. 소스 검사 테스트의 허용 목록에 `node:http`(함수 2개)와 `node:https`(함수 1개)만 더했다.
- 테스트: `web/tests/release-candidate.test.mjs`에 새 함수 10개(12 → 22개). 임시 폴더와 `127.0.0.1`만 쓴다. 폴더 링크를 못 만드는 환경에서는 새 테스트 1개를 건너뛴다. 실행 결과: AIWS 실측값은 완료 기록 참조. 실제 주소와의 대조는 미확인이다.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM47' 항목.

## 2026-12-31 · LM46 출시 후보 기록·비교 도구, 파일을 쓰지 않는 구조(AIWS #374)

- 상태: 구현 끝, AIWS 테스트·검수 대기.
- 만든 것: `web/scripts/release-candidate.mjs`와 `release-candidate-core.mjs`의 명령 3개(`candidate`·`manifest`·`compare`). 도구 코드는 파일을 읽기만 하고 결과는 표준 출력·표준 오류로만 낸다. 사용법과 한계는 `RELEASE_CANDIDATE.md`에 있다.
- LM43 부분 작업에서 뺀 것: 결과 파일 쓰기, 빌드 환경 변수 기록 파일과 Vite 플러그인, 주소 대조, 되돌리기 연습. `vite.pages.config.ts`는 바꾸지 않았다.
- 테스트: 새 `web/tests/release-candidate.test.mjs` 12개 함수(`package.json`의 `test` 목록 끝). 폴더 링크를 못 만들거나 git을 못 쓰는 환경에서는 최대 2개를 건너뛴다. 실행 결과: AIWS 실측값은 완료 기록 참조. 실제 Pages 빌드로 한 실행은 미확인이다.
- 검수 1차 FAIL 수정: `compare`가 환경 변수 이름 7개가 정확히 맞는 JSON만 받는다. 링크 거부는 확인 시점 기준이며 실행 중 바꿔치기까지 보장하지 않는다고 문서에 적었다.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM46' 항목.

## 2026-12-31 · LM44 출시를 막는 lint 오류 14건 고치기(AIWS #372)

- 상태: 구현 끝, AIWS 테스트·검수 대기.
- 고친 것: 화면 문구의 따옴표 2곳(오류 4건, 보이는 글자는 그대로), `minimap-simulation.ts`의 제어 문자 정규식(1건, 문자 코드 비교로 바꿈), `dark-mode-contrast.spec.mjs`의 빈 구조 분해 9곳(9건, `test.info()` 사용).
- 재발 방지: `web/package.json`의 `test`가 lint를 맨 먼저 돌린다. lint가 실패하면 빌드와 단위 테스트를 시작하지 않는다. 새 의존성, 규칙 끄기, 무시 주석·폴더 추가는 없다.
- 테스트: 새 함수 2개(`simulation-core.test.mjs` 문자 경계, `unit-test-runner.test.mjs` 명령 순서). 실행 결과: AIWS 실측값은 완료 기록 참조. lint·타입 검사·E2E는 이 세션에서 실행하지 않아 미확인이다.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM44' 항목.

## 2026-12-31 · LM45 웹 단위 테스트가 띄우는 Vite 서버의 변경 감시 끄기(AIWS #371)

- 상태: 구현 끝, AIWS 테스트·검수 대기.
- 고친 것: 새 `web/tests/vite-server.mjs`가 감시·HMR·웹소켓을 끈 `createServer`를 제공한다. `web/tests`에서 Vite를 직접 불러오던 107개 파일(공용 `shared-vite.mjs` 포함)의 불러오기 한 줄을 이 파일로 바꿨다. 예외 파일은 없다(감시·HMR을 시험하는 테스트를 찾지 못함).
- 테스트: 새 `web/tests/vite-server.test.mjs` 1개 함수(직접 불러오기 금지, 실제 서버 설정 확인). `package.json`은 `test` 실행 목록에 이 파일만 더했다. 기존 테스트 함수 수는 그대로다. 실행 결과와 시간: AIWS 실측값은 완료 기록 참조.
- 바꾸지 않음: 단언, 동시 실행 수, 시간 제한(300초·900초), 의존성, 앱 화면 코드.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM45' 항목.

## 2026-12-21 · LM41g 커밋 뒤 실제 다크모드 E2E 재확인(운영 세션)

- 실행: `npm run build:pages` 뒤 `dark-mode-contrast`·`dark-mode-contrast-sampler` 2개 파일을 2번(11:35, 이어서 1번 더), 실행 전 여유 메모리 6.9GiB·Hub 작업 0, 기록 환경 변수 없이 기본 실행.
- 결과(실측): 두 번 모두 31개 통과·0개 실패·31개 건너뜀(32.9초·32.6초). 로그 `build/e2e-20261221d/run.log`·`run2.log`(Git 무시). LM41f 판정 비교와 LM41g 사전 확인 모두 실패 없음. 실행 뒤 작업 트리 깨끗함.
## 2026-12-21 · LM41g LM41f 새 시험의 시간 의존 실패 정리(AIWS #317)

- 상태: 구현 끝, 검수·운영 세션 재실행 대기.
- 고친 것(`web/tests/e2e/dark-mode-contrast-sampler.spec.mjs`의 사전 확인 `smoothGuard`만): 부드러운 스크롤이 끝날 때까지(문단이 가운데, 100ms 간격 두 번 같은 위치) 기다린 뒤 순간 스크롤로 맨 위로 가고, 300ms 동안 25ms마다 주기적으로 관측한 위치가 모두 0인지 시간 기준으로 확인한다(관측 사이 순간까지 보장하지는 않음). 예전의 "진행 중에 순간 스크롤 → 두 프레임 뒤 0" 확인은 없앴다. 샘플러와 시험의 기대 판정은 그대로다.
- 코드 재확인: 샘플러가 직접 부르는 스크롤 4곳은 모두 순간 이동이다. 측정 시작 때 진행 중인 스크롤이 없다는 보장은 미확인이다. 첨부 캡처(`locator.screenshot`)의 Playwright 스크롤이 부드럽게 도는지도 미확인이다. 위치 검사는 숨긴 글자 배경 캡처 전후에만 적용되므로 첨부 캡처 뒤의 움직임을 보호하는지 미확인이다(검수 1차 정정, 본문 참고).
- 테스트: 새 함수 0개. 실행 결과: AIWS 실측값은 완료 기록 참조.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM41g' 항목.

## 2026-12-21 · LM41f 커밋 뒤 실제 다크모드 E2E 재확인(운영 세션)

- 실행: `npm run build:pages` 뒤 `dark-mode-contrast`·`dark-mode-contrast-sampler` 2개 파일, 2026-12-21 11:05, 실행 전 여유 메모리 6.9GiB·Hub 작업 0. 기록 환경 변수 없이 기본 실행.
- 결과(실측): 30개 통과, 1개 실패, 31개 건너뜀, 35.6초. 로그 `build/e2e-20261221c/run.log`(Git 무시).
- LM41f 확인: 12-21 오전 실패했던 `dark-mode-contrast.spec.mjs:52`(PC·모바일 판정 비교)가 통과했다.
- 새 실패: LM41f가 더한 `dark-mode-contrast-sampler.spec.mjs:853` [desktop]의 사전 확인 `smoothGuard`(850행, 기대 0·실제 28). LM41f 시험 3개만 desktop에서 3번씩 다시 돌리면 9개 모두 통과(8.6초) — 함께 돌 때만 나는 시간 의존 실패로 본다(추정). 후속 LM41g로 등록.
## 2026-12-21 · LM41f 다크모드 대비 E2E의 PC·모바일 판정 불일치 정리(AIWS #316)

- 상태: 구현 끝, 검수·운영 세션 재실행 대기.
- 판정: 스크롤 경합 가설이다. 실제 항목별 원인과 앱 결함 여부는 미확인이다(재실행 전, 항목별 이유는 `trace.zip` 안이라 확보하지 못함). 앱의 `html { scroll-behavior: smooth }`(`globals.css` 5행) 때문에 샘플러의 `scrollIntoView`·`scrollBy`가 부드럽게 움직였다. 그래서 가림 판정과 캡처 사각형이 스크롤이 끝나기 전 위치로 읽힐 수 있었다. 모바일 아래 메뉴, 화면 폭에 따른 줄 배치 같은 다른 후보도 배제하지 않았다.
- 고친 것(`web/tests/e2e/dark-contrast-sampler.mjs`): 샘플러의 스크롤 4곳(가림 판정 `hitBlock` 2곳, 캡처 `hideItemText`·`lineClip`)을 모두 `behavior: "instant"`로 바꿨다. 캡처 뒤에는 글자 줄 사각형과 스크롤 위치를 다시 읽는다. 자를 때와 하나라도 다르면 `background-capture-failed`(`line box moved during capture (…)`)로 두고, 통과나 균일하지 않음으로 세지 않는다. 이 검사는 캡처 전후 위치 차이만 검출하며, 도중에 움직였다 돌아온 경우는 잡지 못한다. 기대값과 PC·모바일 비교 단언, 대표 결정 8은 그대로다. 앱 코드는 바꾸지 않았다.
- 테스트: `dark-mode-contrast-sampler.spec.mjs`에 새 함수 3개를 더했다(19 → 22개, desktop에서만 실행). 검수 1차 지적으로 smooth 고정 HTML의 여백을 화면 높이 기준(`calc(100vh - 60px)`)으로 고쳤고, 화면 밖 여러 줄 대상 사례를 더했다. 실행 결과: AIWS 실측값은 완료 기록 참조.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM41f' 항목.

## 2026-12-21 · LM41a3·LM41d2 커밋 뒤 실제 E2E 재확인(운영 세션)

- 실행: `npm run build:pages` 뒤 `npx playwright test` 4개 파일(`dark-mode-contrast`·`dark-mode-contrast-sampler`·`guest-club`·`publication-reliability`), 2026-12-21 10:35~10:38, 실행 전 여유 메모리 6.9GiB·Hub 작업 0. 기록 환경 변수(`PMI_RECORD_CAPTURES`·`PMI_UPDATE_CAPTURES`) 없이 기본 실행.
- 결과(실측): 49개 통과, 1개 실패, 28개 건너뜀, 2.1분. 로그 `build/e2e-20261221b/run.log`(Git 무시).
- LM41d2 확인: `guest-club.spec.mjs`·`publication-reliability.spec.mjs`는 PC·모바일 모두 실패 없음(남은 의도 보류 E2E 포함).
- LM41a3 확인: `dark-mode-contrast-sampler.spec.mjs`는 실패 없음. `dark-mode-contrast.spec.mjs:52` [desktop]이 'PC and mobile verdicts differ'로 실패(대비 미달 0건, PC 통과·모바일 측정 불가 3건). LM41a3은 문서 정정이라 이 실패의 원인이 아니며, 12-20 실행의 같은 테스트는 route 순서 오류로 이 단언까지 가지 못했다. 후속 LM41f로 등록.
- 측정 불가 캡처는 기본 실행이라 Playwright 결과 폴더에만 생겼다(대표 결정 8 기록 폴더 쓰기는 이번에 실행하지 않음). 실행 뒤 작업 트리 깨끗함.
## 2026-12-21 · LM41d2 LM41d 부분 작업 마무리 — 클럽 동시 저장의 남은 의도 처리(LM41d 분할, AIWS #315)

- 상태: 구현 끝, 검수·운영 세션 E2E 재실행 대기.
- `build/ref/lm41d-p1/`의 LM41d 부분 작업(코드 2개·테스트 3개)을 파일 읽기로 제자리에 다시 적용했다(참고 폴더 그대로, git 안 씀). 검수 1~4회차에서 인정된 부분(일정 스위치 반영, 3초 뒤 불일치 거부, 손상 기록 내용 검사, 쓰기 직전 재비교, 실제 IndexedDB 중단 주입, 두 탭 진단)은 그대로다.
- 고친 것: IndexedDB에 남은 의도(`next`)가 있는데 탭에 `raw`가 보이면, 예전처럼 기록을 정리하고 저장을 계속하지 않고 **저장을 보류**한다(새 안내 `CLUB_INTENT_HELD`, 기록·localStorage 쓰기 없음, 편집된 목록과 남은 의도 보존). `next`가 보이면(최대 3초 기다림) 예전대로 마무리한다. "어떤 검사로도 막을 수 없다" 표현은 "현재 구현에서 자동 판별 불가하므로 보류"로 정정했다.
- 새 한계: 쓰이지 않은 의도가 남으면 그 브라우저의 구단 저장·삭제가 계속 보류된다(데이터는 그대로, 해제 방법은 나중 결정).
- 테스트: 새 함수 0개. `guest-club.test.mjs` 3개 고쳐 씀(`stale tab` 분기는 보류·편집 목록 보존·기록 보존 단언), `guest-club.spec.mjs` 새 E2E의 (a) 경우를 보류로. 실행 결과: AIWS 실측값은 완료 기록 참조.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM41d'(부분 작업 본문, LM41d2 정정 표시)·'LM41d2' 항목.

## 2026-12-21 · LM41a3 LM41a2 부분 작업 마무리 — 시간 초과 분석 문서 정정(LM41a2 분할, AIWS #314)

- 상태: 구현 끝, 검수·운영 세션 재실행 대기.
- `build/ref/lm41a2-p1/`의 부분 작업(새 `capture-record.mjs`, 두 다크모드 spec, 캡처 폴더 `README.md`, LM41a·LM41a2 문서 항목)을 파일 읽기로 제자리에 옮겼다(참고 폴더 그대로, git 안 씀). `recordRun` 상위 경로 검사와 회귀 테스트는 바꾸지 않았다.
- `dark-mode-contrast.spec.mjs`는 LM41e 단위 테스트(spec 글자에 추적 캡처 폴더 경로 금지)에 걸리지 않게 `RECORD_ROOT`를 `join(RECORD_ANCHOR, "docs", "captures")`로 만들고 관련 문구를 줄였다(같은 폴더, 동작 그대로).
- 4차 검수 정정(세 문서): ① 웹 묶음 파일 CPU 합은 `file-cpu-coverage=partial`인 부분 CPU 누계라 완료 시간을 추정할 수 없다. ② 중단 상태를 `test-running`·`unknown`·관측 안 됨으로 나눴고, 특정 테스트 원인을 배제하는 표현은 철회했다. ③ 제한 시간·동시 실행 수 변경이 근본 해결이라는 단정을 지웠다. 기존 설정 재실행은 필수 결정이 아니다. 설정 변경·실패 상태 커밋은 실행하지 않은 별도 제안이다.
- 참고(운영 세션 실측): 12-17부터 남아 있던 개발 서버(vinext dev)가 12-21 대표 승인으로 종료된 뒤 웹 묶음 단독 실행이 250.1초에 통과했다. 1회 측정이며 원인 확정이 아니다.
- 실행 결과: AIWS 실측값은 완료 기록 참조.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM41a3' 항목.

## 2026-12-21 · LM41a2 LM41a 부분 작업 마무리 — 캡처 기록 경로 상위 정션 검사(LM41a 분할)

- 상태: 구현 끝, 검수 FAIL 4회로 LM41a3에서 마무리.
- `build/ref/lm41a-p1/`의 LM41a 부분 작업(두 다크모드 spec, 새 `capture-record.mjs`, 캡처 폴더 `README.md`, 문서 항목)을 파일 읽기로 제자리에 옮겼다(참고 폴더 그대로, git 안 씀).
- 교차 검수 3차 반영: `recordRun`이 기록 루트 자신만 `lstat`하고 `realpath(root)`를 받아들이던 것을 고쳤다. 새 필수 인자 `anchor`(앱 spec은 저장소 루트)부터 `docs/captures`까지 각 단계를 `realpath` 전에 `lstat`으로 확인하고, 링크·정션·폴더 아님이면 `RecordPathError`로 거부한다. anchor보다 위 폴더는 확인하지 않는다. 확인과 쓰기 사이에 경로를 바꾸는 경합은 막지 못하고, 실행 폴더를 만든 직후 실제 경로 비교로 드러낼 뿐이다.
- 정정: LM41a 판 설명 "가는 길에 링크·정션이 있으면 거부"는 root 아래 경로와 root 자신에만 맞았다. 이제 anchor에서 실행 폴더까지다.
- 회귀 테스트 1개(`LM41a2: a plain folder reached through a junction above it …`)를 더했다(앱 spec 9개, sampler 19개).
- 교차 검수 1차 반영: 새로 쓴 `capture-record.mjs`에서 `runFolderName`이 빠져 앱 spec을 불러오지 못하던 문제를 고쳤다. 참고 사본의 함수를 그대로 되살렸고, 두 spec이 가져오는 이름과 실제 export를 정적으로 대조했다.
- 자동 수정 2/3(LM41a3 정정판): pytest의 웹 묶음 실패는 `npm --prefix web test`가 300초 제한에 걸린 것이었다(끝나지 않은 파일 3개, 상태는 `test-running`·`unknown` 구분이며 파일별 상태는 원 출력 기준). 그 묶음에는 이번에 바꾼 파일이 없어 코드는 고치지 않았다. 시간 초과 원인은 미확인이고 특정 테스트 원인도 배제하지 않는다.
- 자동 수정 3/4(LM41a3 정정판): 같은 시간 초과가 다시 났고, 끝나지 않은 파일 이름은 지난번과 달랐다. 그것만으로 특정 테스트 원인을 배제할 수 없다. 요약의 파일 CPU 합은 `file-cpu-coverage=partial`인 부분 누계라 완료 시간을 추정할 수 없다(참고 판의 "300초 제한에 거의 닿아 있다"는 철회). 참고 판의 '제한 시간·동시 실행 수 변경 결정 요청'도 철회했다(LM41a3 참고).
- 실행 결과: AIWS 실측값은 완료 기록 참조.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM41a'·'LM41a2' 항목.

## 2026-12-20 · LM41a 다크모드 대비 E2E 실제 실행 실패 수정(LM36d 후속)

- 상태: 구현 끝, 검수·운영 세션 재실행 대기(LM41a2·LM41a3로 마무리).
- 판정: 6건 모두 테스트가 낡음(앱 결함 아님). 샘플러 회귀 4건(111·123·402·507행)은 글자 줄 사각형(글꼴 내용 영역)이 20px 배경 상자·화면 위쪽 밖으로 넘친 고정 HTML 배치 문제다. 기대값은 그대로 두고 여백 4px과 위치 가드를 더했다. 329행 scaled는 겹침을 1.5 화면 px로 키웠다. 원래 0.5px 사례가 pass였던 원인은 추정이며 미확인이다(정수 맞춤 또는 샘플러 결함). 그래서 원래 사례를 진단 테스트로 남겨, 따로 찍은 캡처와 샘플러 판정을 대조한다. `dark-mode-contrast.spec.mjs:32`는 unroute가 붙잡힌 요청의 continue보다 먼저 돈 순서 문제다. continue가 끝난 뒤 unroute하도록 고쳤다.
- 대표 결정 8: `PMI_RECORD_CAPTURES=1`일 때만 측정 불가 목록·캡처를 `docs/captures/2026-12-20-dark-mode-contrast/`에 쓴다(기본 실행은 쓰지 않음, LM41e 참고).
- 교차 검수 1차 반영: 실행마다 새 하위 폴더에 쓰고, 기존 파일·폴더는 바꾸지 않는다. 다 쓴 뒤 마지막에 `complete.json`을 쓴다(새 `web/tests/e2e/capture-record.mjs`). 기록 회귀 테스트 5개와 scaled 진단 테스트 1개를 더했다.
- 교차 검수 2차 반영: 기록은 허용 루트(`docs/captures/`) 밖, 그리고 링크·정션을 거친 경로를 쓰기 전에 거부한다(정정, LM41a2: 이 판은 root 자신과 그 아래만 확인했다). `complete.json`은 임시 이름에 다 쓴 뒤 이름을 바꿔 게시하고, `readCompleteRun`이 내용까지 확인한다. scaled 진단은 샘플러와 같은 행·열 범위로 맞추고 `hostAtProbe` 가드를 되살렸다.
- 실행 결과: AIWS 실측값은 완료 기록 참조.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM41a' 항목.

## 2026-12-21 · LM34a 미니맵 지도 그림 켜기(AIWS #313)

- 상태: 구현 끝, 검수 대기. 근거는 2026-12-20 대표 승인(결정 ⑥ 후속)과 운영 세션의 Riot 포털 등록 Approved 판단(법률 자문 아님, 이 세션 미확인).
- 고친 것: `web/app/champion-assets.ts` `MINIMAP_MAP_PICTURE_APPROVED = true`(주소는 그대로 Data Dragon 같은 버전 `img/map/map11.png`, 저장소에 그림 없음, API 키 안 씀). `web/app/minimap-panel.tsx` 새 `minimapMapNote`: 그림 주소가 있으면 '사용 확인 전' 안내를 안 보이고, 불러오기 실패 때만 '불러오지 못해' 안내. 실패 시 단순 지도 대체는 그대로.
- 테스트: `experiment-event-log.test.mjs` 기존 LM34 테스트 2개 보강(새 함수 없음). 실행 결과: AIWS 실측값은 완료 기록 참조(이 세션 미실행). 실제 브라우저 표시는 미확인.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM34a' 항목.

## 2026-12-21 · LM41e E2E 실행이 추적 캡처를 덮어쓰는 문제 정리(AIWS #312)

- 상태: 구현 끝, 검수 대기. 전체 E2E 뒤 작업 트리가 깨끗한지는 운영 세션이 확인한다.
- 원인: E2E 스펙 13개가 `docs/captures/<이름>/`에 직접 스크린샷(과 solo-journey 관측 JSON)을 썼다. 다시 쓴 46개는 PNG 44개 + JSON 2개다(검수 1차 정정, 처음 기록 "PNG 46개"는 틀림).
- 고친 것: 새 `web/tests/e2e/capture-dir.mjs`. `captureDir`는 기본 Git 무시 폴더 `web/test-results-captures/<이름>/`, `PMI_UPDATE_CAPTURES=1`일 때만 `docs/captures/<이름>/`를 고른다. 다른 값·잘못된 이름·링크로 빠지는 폴더는 오류. 모든 PNG·JSON은 `saveCapture`로 쓴다(폴더 재확인, 링크·폴더 대상 거부, 임시 파일 + rename, 실패 시 임시 파일 삭제). 스펙 13개는 폴더 상수와 저장 호출을 바꿨다. 기존 캡처 파일은 지우지 않는다.
- 기록 갱신(PowerShell): `$old = $env:PMI_UPDATE_CAPTURES; try { $env:PMI_UPDATE_CAPTURES = "1"; npm run test:e2e } finally { if ($null -eq $old) { Remove-Item Env:PMI_UPDATE_CAPTURES -ErrorAction SilentlyContinue } else { $env:PMI_UPDATE_CAPTURES = $old } }`.
- 검수 2차 반영: 배타 생성부터 rename까지 한 `try`에서 처리하고 이번 호출이 만든 임시 파일만 지운다. 정적 검사는 `testInfo.outputPath()` 저장(`draft-room`)을 허용한다. 쓰기 중간 폴더 교체·같은 이름 동시 쓰기를 테스트 전용 `hooks`로 시험한다. 강제 종료 때 남는 임시 파일은 정리하지 않는다(미검증).
- 검수 3차 반영: 첫 확인과 임시 파일 생성 사이 폴더 교체를 생성 직후 재확인·장치/inode 비교로 감지해 쓰지 않는다. 교체가 이미 되돌려졌으면 링크 대상에 빈 `.tmp` 1개가 남을 수 있다(남은 한계). `EEXIST` 분기를 직접 시험한다.
- 테스트: 새 `web/tests/e2e-capture-dir.test.mjs`(15개, package.json `test` 끝, 검수 1차에서 10개, 2차에서 13개, 3차에서 15개). 실행 결과: AIWS 실측값은 완료 기록 참조(이 세션 미실행). 실제 브라우저 스크린샷을 거친 보존은 미검증.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM41e' 항목.

## 2026-12-21 · LM41c 드래프트 방 E2E 실패 수정(AIWS #310)

- 상태: 구현 끝, 검수 대기. E2E 재실행은 운영 세션.
- 판정: 앱 결함이 아니라 **테스트가 낡음**이다. 정확히는 테스트 대상 설정이 낡았다. `draft-room.spec.mjs`는 방 서버와 방 주소를 넣은 빌드가 있어야 도는 방 전용 테스트인데, 기본 E2E 설정이 이 파일도 모았다. 방 서버가 없는 빌드에서 '준비 중' 안내만 나오는 것은 의도된 동작이다.
- 고친 것: 기본 설정 `playwright.config.mjs`는 이 파일을 건너뛴다(`testIgnore`). 방 설정 `playwright.room.config.mjs`는 그 건너뛰기를 물려받지 않는다(`testIgnore: []`). 새 단위 테스트 `web/tests/e2e-config-split.test.mjs`(1개, package.json `test` 끝)를 더했다. 테스트 본문·제품 코드는 그대로다.
- 실행 결과: AIWS 실측값은 완료 기록 참조(이 세션 미실행).
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM41c' 항목.

## 2026-12-21 · LM41b 역할 배정 기대값 불일치 E2E 수정(AIWS #309)

- 상태: 구현 끝, 검수 대기. E2E 재실행은 운영 세션.
- 판정: 실패 7종 모두 테스트가 낡음.
  - 6종: LM28 AI 추천 라인이 설계대로 시뮬레이션 준비 입력과 A/B 기준에 들어가는데, 테스트는 "20개 뒤 역할 없음"을 전제했다.
  - `experiment-baseline-inputs-review` 1종: LM28과 무관하다. 손대지 않은 레드 팀 값을 0으로 적었지만, LM20b부터는 제안값을 따른다.
- 고친 것: 새 도우미 `web/tests/e2e/readiness-roles.mjs`(사용자처럼 역할 비우기, AI 라인 = 그 팀 픽 단언)를 만들고 테스트 5개 파일을 고쳤다. `draft-comparison-panel.tsx`는 주석만 고쳤다. 제품 동작은 그대로다.
- 검수 1차 반영: 기준 A 불러오기 테스트가 실행 B 전에 두 팀 입력 6개를 모두 A와 다르게 바꾸고, 불러온 6개 전체를 A와 비교한다. 개발일지의 error-context 설명을 실제로 연 파일 범위로 정정했다.
- 실행 결과: AIWS 실측값은 완료 기록 참조(이 세션 미실행).
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM41b' 항목.

## 2026-12-20 · LM36d 다크모드 대비 E2E 마무리 — 배경 균일성 화면 검사(LM36c 분할)

- 상태: 구현 끝, 검수 대기.
- `build/ref/lm36c-p1/`의 E2E·도우미·단위 테스트를 파일 읽기로 제자리에 옮겼다(참고 폴더 그대로, git 안 씀). LM36b·LM36c 코드가 이번에 처음 저장소에 들어간다.
- 방식 변경: 대비를 계산한 글자마다 그 요소의 글자만 숨기고 글자 줄 사각형을 화면으로 찍어, 모든 픽셀이 계산한 배경색과 채널당 1 이내일 때만 판정을 쓴다. 한 픽셀이라도 다르면 `background-not-uniform`, 캡처 실패는 `background-capture-failed`(둘 다 측정 불가, 통과 아님). 찍은 뒤 `style` 속성을 원래대로 되돌린다.
- LM36c 의사 요소 범위 기하 계산(inset·크기·반올림·zoom·float 분기)과 `pseudo-element-extent-unknown`을 지웠다. 그림·배경 요소 겹침 검사와 세 점 검사는 그대로. 4.5:1 그대로.
- 새 `web/tests/png-pixels.mjs`(의존성 없는 PNG 해독). 단위 테스트는 20개(LM36d 4개: PNG 해독·균일성·판정 결합·허용 오차 1 근거). E2E 회귀 15개(검수 1차 뒤 18개)에 대화 297 반례(크기·최소 크기 넘침, 소수 크기, 조상 scale, 의사 요소 zoom, float 왼쪽 넘침, 0.5px 겹침)를 넣어 모두 측정 불가임을 단언한다.
- 정정: 멀리 옮긴 ::after(far)는 측정 불가 → 통과, 글자 위로 옮긴 ::after는 `pseudo-element-background`로 기대값이 바뀌었다.
- 교차 검수 1차 FAIL 반영(F1~F9): 글자를 숨길 때 currentColor 테두리·그림자 등 요소 자신의 비글자 칠을 계산값으로 고정, 확대·축소·회전된 입력란은 측정 불가, 되돌리기 실패는 노드마다 시도 후 `capture-restore-failed`로 중단. 회귀 3개 추가(E2E 18개). 허용 오차 근거의 "전수"는 "오차 상한 설명과 표본 계산"으로 정정.
- 실행 결과: AIWS 실측값은 완료 기록 참조.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM36d' 항목.

## 2026-12-20 · LM36a 다크모드 색 수정 + 색 대비 단위 검사(LM36 분할 1/2)

- 상태: 구현 끝, 검수 대기.
- `build/ref/lm36-p1/`에서 필요한 것만 옮겼다(참고 폴더 그대로).
- 색 수정(CSS만, 기능·문구 그대로): 상세 분석 상단 막대, '검증 경계' 옆 버튼, 팀 선택 창(`draft-studio.css`), `html`·`body` 바탕(홈 소개 아래)과 첫 로딩 대기 화면(`globals.css`). 인쇄는 흰 바탕, `:root` 값 그대로. 전역 변경의 다른 화면 영향은 미확인.
- 단위 검사: 새 `color-contrast.mjs`, 새 `dark-contrast.test.mjs`(처음 10개, 검수 반영 뒤 11개, package.json `test` 끝에 추가). CSS에 선언된 글자·바탕 쌍을 직접 읽어 4.5:1 이상인지 본다.
- 검수 지적 반영: 도우미가 문자열이 아닌 입력에 무엇을 돌려주는지 정하고 주석·단언을 같게 했다(`parseColor`는 문자열만, `toColor`는 일반 객체만, 파생 함수는 정확히 null, `effectiveBackground(null)`은 페이지 색, `requiredRatio`는 null 대신 4.5).
- LM36b로 넘김: 캡처 분석 도우미와 E2E.
- 교차 검수 1차 반영: 투명한 페이지 색이 결과를 물들이던 합성 계산을 고쳤다. `compositeOver`는 아래 색 알파도 세고, `effectiveBackground`는 페이지 색을 먼저 #111214 위에서 불투명하게 만든다. 회귀 단언과 새 테스트 1개를 더해 단위 테스트는 모두 11개다.
- 실행 결과: AIWS 실측값은 완료 기록 참조.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM36a' 항목.

## 2026-12-20 · LM34 미니맵 시뮬레이션 V1 [2/2: 화면] — LM33 기록을 미니맵 위에 재생

- 상태: 구현 끝, 검수 대기.
- 가상 경기 재생 패널에 '미니맵으로 보기'를 넣었다(실행 뒤에만). 시간 막대와 같은 재생 위치를 쓰며, 분마다 챔피언 아이콘 10개 위치·그 분의 교전/오브젝트/기지 공격 표시를 Canvas 2D로 그린다. 사건(목록 버튼 또는 지도 위 표시)을 누르면 참가 챔피언·처치 여부를 보이고, 목록에서 누르면 시간 막대도 그 분으로 옮긴다. 다시 계산하지 않는다.
- 새 파일: `web/app/minimap-view.ts`(순수 계산·그리기), `minimap-panel.tsx`·`minimap-panel.css`. `champion-assets.ts`에 `minimapImageUrl()`(아이콘과 같은 Data Dragon 주소, 저장소에 그림 없음). DECISIONS 기록 전이라 `MINIMAP_MAP_PICTURE_APPROVED = false`로 그림 요청을 꺼 두었고, 지금은 단순 지도로 그린다. 파일 존재·DECISIONS 기록은 미확인.
- 검수 1차 반영: 지도 클릭도 목록과 같이 선택하고 시간 막대를 옮긴다(`minimapChoice`). 같은 팀 아이콘이 겹치지 않게 간격을 넓혔다.
- 테스트: `experiment-event-log.test.mjs`에 `LM34 minimap: …` 하위 테스트 7개·보강 1개(같은 Vite 서버). 실행 결과: AIWS 실측값은 완료 기록 참조.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM34' 항목.

## 2026-12-20 · LM33 미니맵 시뮬레이션 V1 [1/2: 엔진] — 챔피언별 구역·교전 기록

- 상태: 구현 끝, 검수 대기. 화면은 LM34 범위라 손대지 않았다.
- 새 `web/app/minimap-simulation.ts`: `isMinimapInput`·`simulateMinimap`. 기존 팀 계산(`simulateManager`, 바꾸지 않음) 결과를 분마다 챔피언 10명의 구역(탑·미드·바텀·정글·드래곤·바론)과 사건(교전·오브젝트·기지 공격·끝 — 참가 챔피언·죽은 챔피언·결과·분/초)으로 나눈다. 킬·오브젝트·기지 피해 합계는 팀 결과와 같다. 챔피언 이름은 이름표일 뿐 계산에 들어가지 않는다. 실제 경기 예측이 아니라는 문구(`boundary`)를 유지했다. 새 의존성 없음.
- 테스트: `simulation-core.test.mjs`에 `LM33 minimap: …` 4개 추가(같은 Vite 서버 재사용). 실행 결과: AIWS 실측값은 완료 기록 참조.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM33' 항목.

## 2026-12-20 · LM32 롤만 하는 사람 기준 화면 쉽게 — 3단계 표시·결과 보기 버튼·'고급' 이름표

- 상태: 구현 끝, 검수 대기. 화면별 문제 목록은 새 `docs/EASY_UX_AUDIT_2026-12-17.md`에 적었다(코드 읽기 기준, 실제 화면 미확인). 상위 항목 3개를 고쳤다.
- 고침 ①: 단계 표시를 `1 팀 고르기 · 2 밴픽 · 3 결과 보기` 3단계로 바꿨다(`team-selection-flow.ts` 새 `draftFlowStage`·`draftFlowStageItems`·`DRAFT_FLOW_STAGES`, `draft-lab.tsx` 새 `DraftFlowSteps`). 현재 단계는 테두리, 끝난 단계는 ✓로 표시한다.
- 고침 ②: 20개를 모두 확정하면 대진 줄에 큰 '결과 보기' 버튼이 나온다. 이동만 하고 보드·저장·타이머는 바꾸지 않는다.
- 고침 ③: 이미 접혀 있던 가정값 공유·실행 고정 입력·A/B 비교 제목 앞에 '고급 · '을 붙였다. 클래스 이름·기능·형식은 그대로다.
- 테스트: `team-selection-flow.test.mjs` 새 2개·보강 1개, 문구 단언 갱신 2곳(`experiment-input-link`·`experiment-replay`). 실행 결과: AIWS 실측값은 완료 기록 참조.
- 검수 반영(Codex F1–F7): 리포트를 확인하지 못한 경우의 오류 안내에도 `id="draft-result"`를 붙여 '결과 보기'가 오류 안내로 옮겨 가게 했다. 찾고 옮기는 부분은 새 `revealDraftResult`로 빼서 가짜 조회로 시험한다. 정정: `LM32 three-step stage`는 Vite를 쓴다(순수 모듈만 불러옴). Vite 없는 새 테스트는 `LM32 advanced folding` 하나다. 브라우저에서 실제로 누르는 확인, 실제 화면·모바일·키보드는 미확인이다.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM32' 항목.

## 2026-12-20 · LM40a hosted-oe-sync 실행 로그·워크플로 상태 확인 — 실행 못 함(미완료)

- 상태: 미완료. 이번 세션에도 명령 실행 도구(`gh`·git·셸)가 없어 `gh run list`·`gh run view --log-failed`·`gh workflow list --all`을 하나도 실행하지 못했다. 결과는 적지 않았다(추정 없음).
- LM40 판정 ①②③은 새 자료가 없어 그대로 유지된다(일치·불일치 판단 불가).
- 재실행·워크플로 켜기·예약 변경·코드 변경 없음.
- 다음: `gh`를 실행할 수 있는 세션이 세 명령을 읽기 전용으로 실행하고 결과(인증정보 가림)를 넘겨야 한다.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM40a' 항목.

## 2026-12-20 · LM40 hosted-oe-sync 워크플로 실패 원인 조사(읽기 조사)

- 상태: 부분 조사, 로그 확인 대기(LM40 완료 조건 ① 미충족). 실행 도구가 없어 GitHub 실행 로그·main 파일은 보지 못했다(미확인). 워크플로 재실행·예약 복구·코드 변경 없음.
- ① 실패 단계·오류 원문: 미확인. 저장소 기록상 실패는 12-04부터다(12-04 실행은 네트워크 요청 없음, 12-05~07은 미확인). 12-17 메모의 사유 코드는 `COLLECTOR_JOB_FAILED`다.
- ② quota와 같은 원인인지: 미확인. 정책 검토 만료 가설(12-03T14:05Z 만료 → 요청 전 `SourcePolicyError` → 작업 `FAILED` → `COLLECTOR_JOB_FAILED`)은 현재 코드와 부합한다. 다만 작업이 `FAILED`면 quota 여부와 관계없이 이 코드가 나올 수 있어 사유 코드만으로는 배제하지 않는다. 날짜별 원인·당시 main 코드도 미확인이다.
- ③ 주석 처리 때문이 아님: 주석 처리(12-10)는 마지막 실행(12-07)보다 늦은 dev/launch 변경이다. ROADMAP LM24에 12-10 `gh workflow list --all` 확인 기록(`disabled_manually`)이 있다. 최초 정지 시점·현재 상태·main 반영 여부는 미확인이다. 지금 dev/launch 파일의 예약 줄은 이미 되살아나 있다.
- 재개 위험: main 원천 등록 파일이 아직 만료 상태라면 워크플로만 켰을 때 실패할 수 있다(main 미확인).
- 후속 등록: ROADMAP LM40a(운영 세션이 `gh`로 로그·워크플로 상태 읽기만). 등록만으로 ①이 충족되지는 않는다.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM40' 항목.

## 2026-12-19 · LM39e LM39d 부분 작업 마무리 — node 관련 변수 이름을 summary-hints 맨 앞에

- 상태: 구현 끝, 검수 대기. CPU 증가 원인 판정·수정은 범위 밖이다(운영 세션 전력 제한 측정은 본문 바로 위 항목).
- 이식: `build/ref/lm39d-p1/`의 코드·테스트를 파일 읽기로 옮겼다(참고 폴더는 고치지 않음). `test-timing.mjs` 새 `NODE_NAMES_SHOWN`(240자)·`nodeEnvNamesText`, `summaryLines` 새 인자 `namesText`(문자열일 때만 hints 줄 맨 앞), `run-unit-tests.mjs` `main`이 넘긴다. 이름만 찍고 값은 찍지 않는다. 줄 수·종료 코드는 그대로다.
- 정정: LM39d 판의 '완료 파일 100/117'은 '관측된 프로세스 100/117'이며 종료 마커 수(`exited=`, 미기록)와 다르다. `bench`는 후보를 좁히는 보조 자료이고 원인 확정은 별도 확인이 필요하다. 변수 3개의 영향은 미검증이라 배제하지 않는다.
- 그대로: 300초·900초 제한, `NODE_TEST_FLAGS`, 테스트 기준, 보안 검사 설정, 제품 코드.
- 테스트: `test-timing.test.mjs` 새 1개·보강 1개. 실행 결과: AIWS 실측값은 완료 기록 참조.
- 본문: `DEVELOPMENT_LOG.md` 끝의 'LM39e' 항목.

## 2026-12-19 · LM39c LM39b 진단 도구 마무리(LM39b 분할 1/2)

- 상태: 구현 끝, 검수 대기. 원인 판정·수정은 LM39d 몫이다.
- 이식: `build/ref/lm39b-p1/`의 LM39b 부분 작업(벤치 `bench=`, 기준 파일 단독 실행 `ref=`, 실행 조건 지문, `run-detail` 줄, `slowest` 파일 CPU)을 `web/scripts/run-unit-tests.mjs`·`web/scripts/test-timing.mjs`·`web/tests/test-timing.test.mjs`에 옮겼다. 참고 폴더는 고치지 않았다.
- 정정: 기준 실행이 신호로 취소된 뒤 자식 종료도 실패하면 종료 코드가 130이 아니라 **1**이다(새 `referenceStopExitCode`). 마지막 줄은 `end=reference-kill-failed interrupted=<신호> suite=not-started`. 신호만이면 128+신호, 종료 실패만이면 1(그대로).
- 벤치는 원인 확정이 아니라 보조 지표로 둔다(그대로).
- 그대로: 시간 제한 300초·900초, `NODE_TEST_FLAGS`, 테스트 기준, 보안 검사 설정, 제품 코드.
- 테스트: LM39b에서 옮긴 새 9개·기존 3개 보강, LM39c 새 2개·보강 1개. 실행 결과: AIWS 실측값은 완료 기록 참조.
- AIWS 테스트 1회차: 웹 묶음이 300초 제한으로 실패했다. LM39 때와 같은 증상이다. 벤치·기준 실행은 제한 밖, 묶음 전에 돈다. 끝나지 못한 파일은 LM39c 밖의 기존 파일이다. 앞부분 단언 실패 여부는 미확인이다.
  - 새 진단 값(`bench=cpu:218ms`, `ref=cpu:10.6s,wall:8.6s,exit-0`, 실행 조건 칸)은 본문에 남겼다. 단독 실행 값과의 비교·판정은 LM39d에서 한다.
  - 코드는 바꾸지 않았다.
- 본문: `DEVELOPMENT_LOG.md`의 'LM39c' 항목.

## 2026-12-19 · LM39 진단 변경 예외 커밋(운영 세션)·LM39b 등록

- 상태: Codex 교차 검수 3/3 통과(진단 변경만 해당). AIWS 테스트 3/3은 웹 묶음 300초 제한으로 실패했다(pytest 전체 1 failed·957 passed·10 skipped in 358.41s, 작업 2071).
- LM39 진단 실측(AIWS 실행): `end=deadline` 300.6초, 프로세스 102개 중 98개 종료, CPU 평균 60%, 파일 CPU 합계 1193.0초, 완료 파일 102/117. 느린 파일: draft-room-persistence-v2 21.3초, practice-rename 20.1초, roster-observation-practice 19.5초.
- 같은 날 운영 세션 단독 실측(BelowNormal 우선순위, 여유 RAM 7.7GiB): 207.8초, 프로세스 115개, 파일 CPU 합계 836.7초, 927개 중 925 통과·실패 0. 느린 파일: solo-draft-explanation 15.7초, practice-rename 13.6초.
- 판단: 같은 파일이 AIWS 아래에서 CPU를 약 1.6배 더 쓴다. 다른 Hub 작업과 겹치지 않았다(13:06~13:17). 전원은 균형 조정·AC 전원·클럭 2803MHz로 같았다. 원인은 미확인.
- 결정: 2026-12-19 대표 "ㅇㅇ 커밋". AIWS 테스트를 통과하지 못한 상태로 운영 세션이 진단 변경만 수동 커밋했다(AIWS 자동 검수 통과로 기록하지 않음).
- 후속: LM39b(실행 파일·환경 변수·폴더 차이와 파일 하나 CPU 비교). 원인 확인 전 시간 제한·테스트 기준은 바꾸지 않는다.

## 2026-12-19 · LM39 AIWS에서만 웹 묶음이 느려지는 원인 확인(진행 중)

- ① 러너가 실행 끝에 진단 요약을 맨 마지막에 찍는다. 진단이 켜져 있으면 3줄(`[test-timing] summary` / `summary-env` / `summary-hints`)이다. 진단이 꺼졌거나 임시 폴더를 만들지 못했으면 2줄, 요약 생성이 실패하면 1줄이다. 인자 오류일 때는 찍지 않는다. pytest 실패 메시지 맨 끝에도 같은 줄을 다시 붙인다. 통과해도 새 `tests/conftest.py` 훅이 pytest 출력 맨 끝(짧은 요약 뒤)에 찍는다. 출력 끝 3000자만 남아도 보이게 하려는 것이다.
- ② EACCES 문구는 `test-timing.test.mjs`가 일부러 만든 실패 경로의 경고가 로그에 섞인 것이었다. 근거로 든 실행에서는 진단이 동작했다. 다만 과거 모든 실행에서 실제 실패가 없었다고 입증한 것은 아니다. 그 테스트가 경고를 가로채 단언하게 했다. 앞으로 실제 상태는 요약의 `temp=` 칸(`ok`·`off`·`failed(코드)`)으로 본다.
- ③ 실행 환경 줄(우선순위·여유 메모리·pytest 아래 여부 등 있음/없음만, 값은 안 찍음)과 CPU 평균·테스트 파일 CPU 비율을 추가했다. 비율은 측정 범위가 완전할 때만 찍는다(조건은 아래 2회차 항목). 아니면 `n/a(partial)`와 빠진 수를 찍는다. AIWS와 단독 실행의 차이는 다음 AIWS 로그로 판정한다(미확인).
- 교차 검수 1회차(FAIL, F1~F11) 반영: CPU 누락 표시, 통과 시 요약 보존, 실제 pytest 출력 끝 확인 테스트, 문서 과장 정정.
- 교차 검수 2회차(FAIL) 반영: 비율은 아래 조건을 모두 만족할 때만 찍는다. 아니면 `partial(…)`로 찍는다.
  - 시작·종료 마커 손상이 없다(`bad-markers`).
  - 마커 없는 파일이 없다(`unmarked`).
  - 마커를 남긴 파일 수가 러너가 받은 테스트 파일 수 이상이다(`files=K/N`, 기대 수를 모르면 `files=K/?`).
  - pytest 훅 상한을 줄 단위(3줄·줄당 800자)로 바꿨다. 최대 길이 요약도 더 잘리지 않는다.
- 시간 제한·테스트 기준은 그대로다. 실행 결과: AIWS 실측값은 완료 기록 참조.
- 본문: `DEVELOPMENT_LOG.md`의 'LM39' 항목.

## 2026-12-19 · LM35 예외 커밋(운영 세션)·LM39 등록

- 상태: Codex 교차 검수 4/4 통과. AIWS 테스트 2/3·4/4는 웹 묶음 300초 제한 초과로 실패했다(pytest 전체 344.31초·345.6초, 그 밖의 950개 통과·10개 건너뜀). 최대 반복(4회)에 도달해 멈췄다.
- 운영 세션 단독 실측(같은 작업 트리, `npm test`): 보통 우선순위 207초, BelowNormal(Hub와 같은 우선순위) 218초, 임시 폴더 지정 216초. 세 번 모두 921개 중 919 통과·실패 0·건너뜀 2. 종료 마커 없는 프로세스 0, 최대 동시 4.
- 결정: 2026-12-19 대표 "예외 커밋 후 재개". AIWS 테스트를 통과하지 못한 상태로 운영 세션이 수동 커밋했다(AIWS 자동 검수 통과로 기록하지 않음).
- 후속: AIWS 안에서만 느려지는 원인을 LM39로 등록. 원인 확인 전 시간 제한·테스트 기준은 바꾸지 않는다.

## 2026-12-18 · LM35 선수 로스터 팀·선수 이름 검색

- 선수·로스터 탭 가상 로스터 편집 화면에 '팀·선수 찾기' 검색칸을 두었다. 한글·영문, 대소문자·전각 무시, 부분 일치. 빈 칸·결과 없음·30명 초과 안내가 있다. 결과마다 '블루/레드 ○○ 역할에 넣기' 버튼(기존 선택칸과 같은 검사).
- 새 `web/app/roster-search.ts`(`normalizeRosterQuery`·`searchRoster`), `roster-workshop.tsx` 새 `RosterSearch`, `roster-workshop.css` 규칙. 기존 관측 선수 자료만 쓰고 새 의존성 없음.
- 테스트: 새 `roster-search.test.mjs`(7개, package.json 추가), 새 e2e `roster-search.spec.mjs`(2개). 실행 결과: AIWS 실측값은 완료 기록 참조.
- 교차 검수 1회차 반영: 렌더링 테스트가 샘플 자료에 없는 '선수 있는 팀 2개'를 전제해 실패하는 구조였다. T1과 다른 팀 1개를 고르게 고쳤다. '넣기' 버튼 클릭 e2e 1개를 추가했다(슬롯 이동·이전 슬롯 비움). 버튼 경로의 시즌 충돌 거부는 미검증이다.
- AIWS 테스트 1회차: 웹 묶음 300초 제한 초과(받은 출력 끝부분에 단언 실패 없음, 원인 미확인). 종료 마커가 없는 프로세스 기록은 모두 LM35 이전 파일이며 보고 시점에는 `live=no`였다(종료 경위 미확인). 코드는 바꾸지 않았다(기록만 추가). 기존 설정 재실행은 AIWS 승인 절차를 따른다(교차 검수 3회차로 '지금 결정 필요' 철회). 시간 제한 변경·묶음 나누기·테스트 제외는 운영 세션 몫의 별도 제안이다.
- 본문: `DEVELOPMENT_LOG.md`의 'LM35' 항목.

## 2026-12-18 · LM31 개발자 용어·긴 안내문 정리, 시즌 목록에서 자료 없는 연도 제외

- 용어: 모델 자원 → 가상 골드, 추상 오브젝트 → 가상 오브젝트, 가정 실험 → 가상 경기, 시드 → 재현 번호, JSON 내보내기 → 파일로 저장. 관측 문맥 개발자 값은 '고급' 접기로 이동. 긴 안내문은 뜻을 지키며 줄임.
- 시즌 선택: `LOADED` 연도만 표시(`loadedSeasonYears`·`shownSeasonYear`), '자료 미확보' 표시 없앰. 자료가 들어와 `LOADED`가 되면 자동 표시.
- 바꾼 문구 표·테스트·미확인 항목: `DEVELOPMENT_LOG.md` LM31 항목. 실행 결과: AIWS 실측값은 완료 기록 참조.

## 2026-12-18 · LM38 후속 — 상위 느린 파일 5개의 Vite 서버 재사용

- 운영 세션 단독 측정(선택 A): `rendered-html` 개선은 유효했고(테스트 52개·단언 호출 1045개 그대로), 웹 묶음 전체는 200초 기준을 넘었다. 수치는 운영 세션 기록·AIWS 완료 기록 참조.
- 새 `web/tests/shared-vite.mjs`(`openVite()`): 같은 옵션의 Vite 서버를 파일(프로세스)당 1개만 띄워 같이 쓴다. 시작 실패 시 다음 호출이 다시 시도하고(성공 보장 없음), 실제 종료는 `after()`에서 하며, 종료 실패는 훅 실패로 전달한다.
- 교체: `team-selection-flow`(9회)·`locale`·`legal-notice`(각 4회)·`feed-display-label`(3회)·`draft-exchange`(2회). 정상 실행에서 서버 준비는 22회에서 5회로 준다(코드 구조 기준). 이전 기록의 "`draft-exchange`·`locale`은 서버 1개"는 틀려서 정정했다.
- 그대로: 이미 서버 1개인 `solo-draft-explanation`·`practice-rename`·`roster-observation-practice`, 테스트 선언·단언, 시간 제한, 테스트 목록, 제품 코드. 파일 감시 끄기는 Vite 모듈 캐시 끄기와 이어져 있어 적용하지 않았다.
- 위험: 파일 안 테스트끼리 모듈 상태를 공유한다(오염 여부 미확인). 도우미 수명주기 전용 테스트는 없다(미검증).
- 실행 결과: AIWS 실측값은 완료 기록 참조. 후속 변경 뒤 200초 충족 여부는 미측정이다(운영 세션 단독 재측정으로 판정). LM38은 아직 완료가 아니다.
- 본문: `DEVELOPMENT_LOG.md`의 'LM38' 항목.

## 2026-12-18 · LM38 웹 단위 테스트 묶음 실행 시간 단축(`rendered-html.test.mjs` 공용 준비 재사용)

- 가장 느린 `rendered-html.test.mjs`(운영 세션 실측 126.8초)는 테스트 35개가 같은 옵션으로 Vite 서버를 각자 띄웠고, `render()`가 호출마다 Worker 번들을 새로 불러왔다.
- 이제 Vite 서버는 파일당 1개(`openVite()`, 끝에 `after()`로 닫음), Worker 모듈은 파일당 1회만 불러온다. Vite 시작이 실패하면 다음 테스트가 다시 시작을 시도한다(성공 보장 없음). Worker 불러오기 실패는 다시 평가되지 않는다.
- 공유된 모듈 상태로 테스트끼리 영향을 줄 수 있고, 기존 단언이 그 영향을 모두 잡는다고 보장할 수 없다(실제 오염 여부 미확인).
- 교차 검수 1회차 반영: 처음 기록한 "Worker 불러오기 실패 후 재시도"와 "공유 상태 영향은 단언 실패로 드러남"은 틀린 설명이라 정정했다. Worker 쪽 실패 초기화 코드도 지웠다.
- 테스트 52개·단언·건너뛰기 조건·시간 제한·테스트 목록·제품 코드는 그대로다.
- 실행 결과: AIWS 실측값은 완료 기록 참조. 시간 절감 폭과 200초 이하 충족 여부는 미측정이다.
- AIWS 테스트 1회차: 다시 웹 묶음 300초 제한 초과다. 받은 출력 끝부분에 단언 실패는 없다(앞부분 미확인). `rendered-html`은 느린 파일 목록(상위 3개)에 없지만, 종료 표지 수집 여부가 미확인이라 이 파일의 시간 상한은 추정할 수 없다. 관측 최고 CPU는 98%였고, 초과 원인은 미확인이다. pytest 전체 시간과 러너 제한의 차이(약 128초)는 산술 차이일 뿐 빌드·Python 실측이 아니다. 코드는 바꾸지 않았다. (이전 판의 "끝났다면 33.5초 이하", "약 5배 느림", "기계 전체 부하로 추정", 단독 실측 결정 요청은 교차 검수 3차 지적으로 정정·철회했다.)
- 본문: `DEVELOPMENT_LOG.md`의 'LM38' 항목.

## 2026-12-18 · LM30 '연구 자료 · 검증 상태' 화면을 일반 사용자 메뉴에서 숨김(기본 꺼짐)

- 2026-12-17 대표 승인("ㅇㅇ"). 새 `web/app/proof-launch.ts`(빌드 변수 `VITE_PROOF_ENABLED`, 정확히 `true`만 켜짐, 기본 꺼짐).
- 꺼지면 헤더 '연구 자료' 메뉴와 아래 '전체 메뉴'의 '검증 상태' 링크, 밴픽 화면의 검증 링크 2개('예측 검증 결과', '현재 제품 검증 상태 →')가 빠진다. `/proof/` 직접 접속은 짧은 안내 + 모의 밴픽 링크 + Riot 고지만 보인다.
- 제출 화면 코드(`submission-proof.tsx`)·`app/proof/page.tsx`·정적 진입 `static-site/proof/index.html`·문서는 그대로 둔다(제출·검토용, 켠 빌드에서 다시 보임).
- 테스트: 새 `web/tests/proof-launch.test.mjs`(2개, package.json 추가), `rendered-html.test.mjs` 새 LM30 1개 + 메뉴 단언 조건화 + 제출 화면 테스트는 켠 빌드 전용(기본 실행 건너뜀 1개 증가), `workspace-header.test.mjs` 조건화. 실행 결과: AIWS 실측값은 완료 기록 참조.
- 교차 검수 1회차 설명 정정: '정확히 `true`'는 앞뒤 공백·대소문자를 무시한 `true`를 뜻한다. `/proof/` 안내 화면에도 공통 헤더·아래 메뉴는 보인다.
- AIWS 테스트 1회차: 웹 단위 테스트 전체 300초 제한 초과(LM27·LM29와 같은 증상, 받은 출력에 단언 실패 없음, 원인 미확인). 이번에 늘린 실행량을 줄였다. LM30 렌더링 테스트는 Worker를 9회가 아니라 7회 불러오고, `proof-launch.test.mjs`는 Vite 서버를 1회만 띄운다. 단언·시간 제한·제품 코드는 그대로다(시간 절감 효과 미측정).
- AIWS 테스트 2회차: 다시 300초 제한 초과다. 받은 출력에 단언 실패는 없다. 느린 파일 3개와 멈춘 테스트가 모두 LM30 이전부터 있던 것이고, CPU는 100%였다. 원인은 미확인이다. 코드는 바꾸지 않았다. 시간 제한·묶음 나누기는 운영 세션 결정 사항이라 '지금 결정 필요'로 올렸다.
- 운영 세션 진단 반영(위 "원인 미확인·단언 실패 없음"은 정정됨):
  - 시간 초과는 다른 프로젝트의 동시 pytest 때문이었다. 시간 제한·묶음은 그대로 둔다.
  - 실제 실패 1건은 LM30 때문이었다. `locale.test.mjs`가 zh-CN 아래 메뉴에 `space.PROOF`를 기대했다.
  - 이 테스트를 검증 스위치 조건으로 바꿨다. 켠 빌드는 번역 라벨을 확인하고, 기본 빌드는 ko·zh-CN 모두 검증 라벨·링크가 없음을 단언한다. 다른 단언은 그대로다.
  - `web/tests`를 grep해 보니, 조건 없이 검증 메뉴를 기대하는 단언은 더 발견하지 못했다(실행 확인 아님).
- AIWS 테스트 3회차: 다시 300초 제한 초과다. 받은 출력에 단언 실패는 없고, 실행 중이던 것은 모두 LM30과 상관없는 기존 테스트다. 코드는 바꾸지 않았다. 시간 제한·묶음은 그대로 둔다. 다른 프로젝트와 겹치지 않는 시간에 다시 실행해 달라고 '지금 결정 필요'로 올렸다.
- 본문: `DEVELOPMENT_LOG.md`의 'LM30' 항목.

## 2026-12-18 · LM37 웹 묶음 300초 제한 초과 원인 조사(진단 출력 추가)

- 원인은 아직 미확인이다. 다음 AIWS 실행에서 원인을 가를 파일별 시간 진단을 러너에 넣었다. 시간 제한(300초·900초)·테스트 플래그·종료 코드·테스트 기준은 그대로다.
- 새 `web/scripts/test-timing.mjs`·`test-timing-probe.mjs`·`test-timing-reporter.mjs`. `run-unit-tests.mjs`가 실행마다 임시 표지 폴더를 만들고, 프로브(`--import`)와 spec 옆 사용자 리포터(stderr)를 붙인다. 제한 초과 때는 표지만으로 만든 보고서를 마지막에 출력한다. 출력은 `[test-timing]`으로 시작한다. 30초마다 상태 1줄, 270초에 보고서, 실행 끝에 보고서를 낸다. 원인 단서는 `SLOW_FILE`·`PROCESS_OVERHEAD`·`STILL_ALIVE`·`MACHINE_LOAD`·`PROBE_MISSING`다. `PMI_TEST_TIMING=0`이면 끈다.
- 테스트: 새 `web/tests/test-timing.test.mjs`(15개). 실행 결과: AIWS 실측값은 완료 기록 참조.
- 교차 검수 1회차 반영(위 단서 이름·테스트 수는 정정됨):
  - 프로브가 root `beforeEach`/`afterEach`로 진행 상태를 `progress-<pid>.json`에 쓴다. 그래서 멈춘 테스트(`state=test-running`, 테스트 이름 포함)와 테스트 뒤 종료 지연(`state=idle-after-tests`, 끝난 프로세스는 `after-tests=`)을 구분한다.
  - 표기를 `no-exit-marker`로 바꾸고 생존 여부는 `live=yes/no/unknown`으로 따로 확인한다.
  - 러너가 자기 부하 샘플러를 돌려 마감 보고서에도 `load` 줄이 남는다.
  - 단서는 `SLOW_FILE`·`EXIT_DELAY_AFTER_TESTS`·`PROCESS_OVERHEAD`(진행 자료 없을 때만)·`NO_EXIT_TEST_RUNNING`·`NO_EXIT_AFTER_TESTS`·`NO_EXIT_OTHER`·`MACHINE_LOAD`(이 실행이 차지할 수 있는 상한 포함, 외부 부하 확정은 아님)·`PROBE_MISSING`이다.
  - `main`에 테스트 전용 옵션 `deadlineMs`·`loadSampleMs`를 더했다.
  - 테스트는 22개다. 테스트 뒤 종료 지연 fixture와 6초 제한 강제 종료 fixture를 포함한다.
- 교차 검수 2회차 반영(위 1회차의 0.5초 쓰기, `idle-after-tests`·`after-tests=`·`*_AFTER_TESTS` 이름, 상한 문구는 정정됨):
  - progress 표지를 매 훅에서 동기로 쓴다(타이머 없음). 그래서 이벤트 루프를 동기로 막는 테스트도 `state=test-running`과 이름으로 남는다. 비용은 미측정이다.
  - 시작과 종료는 test context로 짝짓는다. 짝이 없으면 이름으로, 그다음 마지막 항목으로 맞춘다.
  - 테스트 뒤 지연은 `after-last-test=`, `active-at-exit=`, `state=after-last-test-hook`으로 표시한다. 단서는 `EXIT_DELAY_AFTER_LAST_TEST`와 `NO_EXIT_AFTER_LAST_TEST`이며 "cleanup, open handles or exit work"로 적어 원인을 단정하지 않는다.
  - `MACHINE_LOAD`는 관측한 수만 적는다(peak test processes, cores, source not attributed).
  - 테스트는 24개다. 느린 `after()` 정리 fixture와 동기 블로킹 fixture를 더했다. 실행 결과는 AIWS 실측값으로, 완료 기록을 참조한다.
- 본문: `DEVELOPMENT_LOG.md`의 'LM37' 항목.

## 2026-12-18 · LM29 첫 화면 팀 선택 기본값을 커스텀 팀으로

- 내용: 처음 열면 '블루 팀' vs '레드 팀' 커스텀 팀으로 시작한다. 프로팀은 '프로팀 불러오기'(예전 기본 대진)나 팀 고르기 창으로 고르고, '커스텀 팀으로'로 되돌린다. 한쪽이라도 커스텀이면 '커스텀 팀은 선수 기록이 없어 분석이 챔피언 위주로 나옵니다.' 한 줄을 보인다.
- 구현: 새 `web/app/custom-teams.ts`가 밴픽 화면 자료의 팀 목록에 기록이 빈 커스텀 팀 2개를 넣는다. 그래서 저장·파일·공유 링크가 기존 팀 확인 그대로 동작한다. `draft-lab.tsx`·`team-chooser.tsx`·`draft-studio.css`를 고쳤다.
- 교차 검수 1회차: 친구 방 서버는 자료 파일을 그대로 써서 커스텀 판 방 만들기가 400으로 실패했다(처음 기록의 친구 방 설명은 틀림). `draft-room-feed.ts`의 새 `screenReport`로 서버 시작·자료 다시 읽기에 같은 커스텀 팀을 넣었다(방 자료 해시가 화면과 같음, 기존 방은 자기 자료 유지). 새 `draft-room-custom-teams.test.mjs`(3개), 방 e2e 1개, LM29 e2e 3개, 단위 1개를 더했다.
- 교차 검수 2회차: 원본 자료로 쓴 v1 상태 파일이 있으면 서버가 아예 시작되지 않던 문제를 고쳤다. 새 선택 옵션 `feedFileReport`(원본 자료 파일, v1 복원에만 씀)를 더했다. v1 복원·만료 방 테스트 2개를 추가했다(총 5개).
- AIWS 테스트 1회차 실패: 첫 화면(커스텀 팀)에서 Draft Agent의 '안전안' 카드가 비어 SSR 테스트가 실패했다. `draft-agent.ts`에서 관찰 팀이 커스텀이면 안전안을 글로벌 레이더에서 고르게 했다(프로팀 규칙 그대로). `custom-teams.test.mjs`에 1개 추가(총 7개, 이전 세트 잠금·레이더 후보 없음 확인 포함).
- 운영 세션 진단: SSR 자료는 검토 대상 레이더 후보가 2개뿐이라 커스텀 판에서 실험안이 비었다. 커스텀 팀이 낀 판에서만 검토 기준 미달 레이더 항목을 '표본 부족' 예비 후보로 붙였다(프로팀끼리 판은 그대로). `custom-teams.test.mjs`에 검토 대상 2개 자료 회귀 테스트 1개 추가(총 8개). 이 세션에는 명령 실행 도구가 없어 `npm --prefix web test`는 실행하지 못함.
- 그 뒤 교차 검수 1회차: 프로팀 대 커스텀 판에서 예비 후보가 프로팀 기록 때문에 '표본 부족'·낮은 표본 표시를 잃던 경로를 고쳤다(예비 후보는 항상 LOW, 팀 기록 문구 뒤에도 '표본 부족'). 근거 설명을 정정했고(레이더 근거만 그 항목 자신의 것, 팀 근거는 따로), 혼합 판 회귀 테스트 1개를 추가했다(총 9개).
- AIWS 테스트 2회차 실패: 웹 단위 테스트 전체 시간 제한(300초) 초과. 받은 출력에는 실패한 단언이 없었고, 원인은 미확인이다. 원인 후보 하나를 없앴다. `custom-teams.test.mjs`의 드래프트 반복문 3개는 선택이 거부되면 끝없이 돌 수 있었다. 이제 공용 함수 `advance`로 한 번 둘 때마다 진행을 확인해, 그런 경우 단언 실패로 끝난다. 제품 코드와 시간 제한은 바꾸지 않았다.
- 테스트: 새 단위 `custom-teams.test.mjs`(5개), `rendered-html.test.mjs` LM29 1개, 새 e2e `custom-team-default.spec.mjs`(2개). 기존 e2e는 공용 진입 도우미가 '프로팀 불러오기'를 먼저 눌러 예전 기본값으로 시작하게 했다(새 `pro-teams.mjs`, 기대값 변경 없음).
- 테스트 결과: AIWS 실측값은 완료 기록 참조. 실제 화면·타입 검사·lint: 미확인.
- 본문: `DEVELOPMENT_LOG.md`의 'LM29' 항목.

## 2026-12-18 · LM28 픽 즉시 AI 추천 라인 자동 배정

- 내용: 픽이 확정되면 기존 포지션 추정 규칙(팀 기록 우선, 동점이면 리그 전체 라인 기록)으로 팀 5개 라인을 바로 채운다. 겹치면 팀 전체로 가장 자연스러운 조합(최대 120가지를 모두 비교)을 고른다. 자동 배정 라인에는 작은 'AI 추천' 표시가 붙고, 사용자가 바꾸면 표시가 사라지고 '배정'이 된다. 같은 배정이 시뮬레이션 준비 탭의 역할 10개에도 이어진다('제안 그대로 쓰기' 버튼은 없앰).
- 저장: 사용자가 직접 고른 배정만 저장한다. AI 추천은 화면마다 다시 계산하며 공유 링크·친구 방·결과 이미지·리캡에는 들어가지 않는다(기존과 같음).
- 테스트: 단위 `draft-position-board.test.mjs`(새 7개·고친 2개), `simulation-scenario.test.mjs`(새 하위 1개·문구 단언 수정), 새 e2e `ai-position-autofill.spec.mjs`(1개), 기존 e2e 5개를 새 흐름에 맞게 수정.
- 테스트 결과: AIWS 실측값은 완료 기록 참조. 실제 화면·타입 검사·lint: 미확인.
- 교차 검수 1회차 반영: 큰 수 단언의 기대값이 동점 규칙과 어긋나 있었다(코드상 MID는 Akali). 동점 테스트와 상한 테스트로 나눴고, 배열이 아닌 팀 기록 묶음은 빈 것으로 처리하게 고쳤다. 처음 기록한 새 테스트 6개는 실제로 5개였다. 이번에 2개를 더해 7개다.
- 본문: `DEVELOPMENT_LOG.md`의 'LM28' 항목.

## 2026-12-17 · LM27 밴·픽된 챔피언 회색 LOCK 표시를 기본으로

- 내용: 모의 밴픽 '선택 가능한 챔피언만' 체크의 기본값을 꺼짐으로 바꿨다(`draft-lab.tsx` `availableOnly`). 밴·픽된 챔피언이 사라지지 않고 제자리에서 비활성 회색 'LOCK' 카드로 남아 목록이 당겨지지 않는다. 체크하면 지금처럼 숨긴다.
- 테스트: 새 e2e `champion-lock-in-place.spec.mjs`(1개), `rendered-html.test.mjs` 기본 꺼짐 단언 추가, `worlds-final-response.spec.mjs`는 숨김 확인 전에 체크를 켜도록 수정.
- 테스트 결과: AIWS 실측값은 완료 기록 참조. 실제 화면: 미확인.
- 자동 수정 요청 1회차: 웹 단위 테스트 전체가 시간 제한 300초에 걸려 강제 종료됐다. 출력 앞부분에 단언 실패가 있었는지와 지연 원인은 미확인이다. 이번 변경(기본값 변경과 추가한 서버 렌더링 단언)도 이 실행에 들어간다. 다만 시간 초과와의 인과관계는 확인하지 못했다. 코드와 시간 제한은 그대로 두고 기록만 고쳤다(시간 초과를 해결한 변경은 없음). AIWS 재실행으로 재현되는지 확인한다.
- 본문: `DEVELOPMENT_LOG.md`의 'LM27' 항목.

## 2026-12-11 · LM25 새 브랜드 Banpix 적용(이름·슬로건·슬롯 마크·파비콘·소개 문구)

- 내용: 새 `web/app/brand.ts`(이름·한글 이름·워드마크·슬로건·`BRAND_SITE_TITLE`·`brandTitle`)를 앱 코드가 가져다 쓴다. 메뉴 라벨(`locale-messages.ts`)·정적 HTML·manifest는 문자열을 직접 적고, 상수와 같은지 테스트로 확인한다. 페이지 제목·OG/트위터 제목(정적 페이지 7개)·manifest `name`/`short_name`·헤더 브랜드 표시·홈 하단·`/proof` 소개 문장·의견 글 머리말·크리에이터 이미지 하단·고지의 제품명 자리를 Banpix로 바꿨다. 고지 문구 자체(Riot·팬 콘텐츠·OE 출처)는 그대로다.
- 바꾸지 않음: 저장소 키 `pmi.*`, 배포 경로 `/pro-meta-intelligence/`, Python 패키지 이름, 문서.
- 교차 검수 1회차 반영: Worker 경로 공유 카드 제목을 'Meta Radar · Banpix'에서 사이트 공통 'Banpix · 밴픽, 결과까지 미리 본다'로 바꿨다. 공용 상수 설명을 실제 범위로 줄였다. 잔존 검사는 텍스트 파일만 대상이다(PNG·OG 이미지 그림은 미확인). 슬로건은 한국어 적용, 영문 미적용(표시 위치는 확정안 대기)으로 나눠 적었다.
- 교차 검수 2회차 반영: Worker 공유 제목 테스트가 태그 존재와 정확한 값을 단언하고 `/t1`·`/creator`를 포함한다. 정적 페이지 `og:title`은 필수이고, `twitter:title` 생략은 `draft`·`proof`만 허용한다. `brand.ts` 주석을 실제 범위로 고쳤다.
- 참조 자료 반영(운영 세션 A 결정): 저장소 안 `docs/brand/BANPIX_BRAND_DECISION.md`와 `docs/brand/banpix_v2/` 사본을 그대로 썼다. 새 그림은 만들지 않았다. 빌드 때 `prepare-public.ts`가 승인 사본을 `favicon.ico`·`icon-192.png`·`icon-512.png`·`apple-touch-icon.png`로 복사한다. 정적 페이지 파비콘 링크는 `/favicon.ico`다. 헤더 3곳 글자 'B'를 승인 마크 이미지로 바꿨다. 확정 소개 한 줄은 공유 설명·홈 설명·정적 홈·manifest에 넣었다. 색은 기존 값이 결정 표와 같아 테스트로 고정만 했다. manifest `maskable` 항목은 뺐다(여백 6%라 안전 영역 부족).
- 참조 반영 후 교차 검수 1회차 반영: 영문 슬로건이 실제로 렌더링되지 않는 `ProductHome`에만 있었다. 그래서 실제 홈·`/draft`의 `DraftLab` 하단에 두 슬로건 줄을 넣었다(렌더링 테스트 추가). 옛 이름 그림 `og.png`는 공개 목록에서 뺐다. 파일은 보존했다(테스트 추가). (정정: 짧은 소개 문단을 '나중 결정'으로 둔 것은 잘못이었다. 아래 2회차에서 승인 범위 내 구현으로 처리했다.)
- 참조 반영 후 교차 검수 2회차 반영: 짧은 소개 문단(§6) 네 문장을 코드와 대조했다. 비교·근거·링크 공유·로그인 없음·광고 없음 두 문장은 맞아서 승인 문구 그대로 `DraftLab` 하단 브랜드 줄 다음(`p.studio-brand-intro`)에 넣었다. 기존 조작 안내는 그대로다. '그 밴 하나가 없었다면? … 프로 경기 밴픽을 그대로 불러와 한 수씩 바꿔 보세요'는 프로 경기 밴픽을 불러오는 기능이 코드에 없어 표시하지 않았다(지금 결정 필요). 테스트는 `brand.test.mjs` 1개 추가(10개), `rendered-html.test.mjs` LM25 단언 추가.
- 운영 세션 결정(A): 불일치 두 문장은 빼고 나머지 승인 문장만 표시한다. 이미 구현된 상태와 같아 코드는 바꾸지 않았다. 대체 문구 여부는 운영 세션이 대표 나중 결정으로 올린다.
- 테스트 실패 수정: 공용 헤더가 zh-CN에서도 한글 '밴픽스'를 출력해 `workspace-header.test.mjs`가 실패했다. 한글 표기는 한국어 화면에서만 출력한다. 테스트 기대값은 완화하지 않고 언어별 단언을 더했다. 2차: `<small>`을 빼면 언어별 구조 동일 검사(`locale.test.mjs`)가 깨져, `<small>`은 남기고 글자만 메시지 `draft.brandShortName`(ko '밴픽스', zh-CN 'Banpix')으로 바꿨다.
- 남은 일: 실제 화면 라이트·다크 확인(미확인). 팬 고지 조사 '은'과 '는' 중 무엇을 쓸지 확인해야 한다(나중 결정). 쓰지 않는 옛 아이콘·`og.png`는 공개하지 않고 보존한다.
- 테스트: 새 `brand.test.mjs`(10개), `rendered-html.test.mjs` LM25 1개(설명·마크 단언 추가), `app-icons.test.mjs` 3개(승인 사본 대응), `pages-build.test.mjs`(아이콘 바이트 비교·홈 설명), 기대값 갱신 `legal-notice`·`tester-feedback`·e2e `tester-feedback`.
- 테스트 결과: 미측정(AIWS 실행 예정). 실제 화면 렌더링(라이트·다크)·e2e: 미확인. 마크 대비는 승인 README 실측값만 근거로 삼았다.
- 본문: `DEVELOPMENT_LOG.md`의 'LM25' 항목.

## 2026-12-10 · LM26 Riot 고지문 원문 일치 정정과 공용 상수

- 내용: 새 `web/app/legal-notice.tsx`에 제품명 자리·Riot 비제휴 고지('Riot Games properties')·팬 콘텐츠 정책 6절 고지(한국어 공식 문구)·`경기 자료: Oracle's Elixir`를 모았다. 홈(`product-home.tsx`)·분석 화면(`radar-dashboard.tsx`)·밴픽 화면(`draft-lab.tsx`)이 모두 여기서 가져온다. 홈의 'League of Legends properties'는 사라졌다.
- 원문 대조 출처: Business-HQ `IP_TERMS_REVIEW_2026-12-10.md` 3-1절 원문 사본(2026-12-10 운영 세션 제공, 원출처 Riot 팬 콘텐츠 정책 6절 영문/한국어 공식 문구).
- 테스트: 새 `legal-notice.test.mjs`(5개), `rendered-html.test.mjs` 새 1개.
- 작업 부산물: 실수로 만든 `docs/DEVELOPMENT_LOG.md.lm26-tmp`는 운영 세션이 지웠다(없음 확인).
- 교차 검수 1회차 반영: 홈 컴포넌트 직접 렌더링 테스트를 추가했다. 번역 누락을 테스트로 드러냈고, 원문 사본을 받은 뒤 한국어 공식 문구로 바꿔 일반 테스트로 전환했다.
- 테스트 결과: 미측정(AIWS 실행 예정). 타입 검사·lint·e2e: 미확인.
- 본문: `DEVELOPMENT_LOG.md`의 'LM26' 항목.

## 2026-12-10 · LM24 경기 일정 화면 첫 출시에서 숨김(기본 꺼짐)

- 내용: 빌드 변수 `VITE_SCHEDULE_ENABLED`(정확히 `true`일 때만 켜짐, 기본 꺼짐). 꺼지면 `schedule.json`·`schedule-changes.json`을 요청하지 않고, 신뢰 막대의 '공식 일정' 신호, 내 팀 렌즈 일정 상태, '선택한 상대 다음 경기' 카드, 다음 공식 경기 상자, 경기 당일 패널을 숨긴다. `schedule-refresh.yml`·`hosted-oe-sync.yml`의 예약 실행 줄은 주석 처리(수동 실행 유지).
- 바꾸지 않음: 수집 코드·레지스트리·피드 파일·`production-watchdog.yml`.
- 교차 검수 1회차 반영: `/proof` 소개 문구 3곳의 일정 언급도 같은 변수로 조건화하고, `/proof` 테스트에 꺼진 빌드의 문구 없음 단언을 추가했다.
- 테스트: 새 `schedule-launch.test.mjs`(2개), `rendered-html.test.mjs` 새 1개 + 기존 일정 단언 조건화, Python 워크플로 단언 2곳 갱신.
- 테스트 결과: 미측정(AIWS 실행 예정). 변수를 켠 빌드·e2e·타입 검사: 미확인.
- 본문: `DEVELOPMENT_LOG.md`의 'LM24' 항목.

## 2026-12-10 · LM23 크리에이터 기능 첫 출시에서 끔(기본 꺼짐)

- 내용: 빌드 변수 `VITE_CREATOR_ENABLED`(정확히 `true`일 때만 켜짐, 기본 꺼짐) 하나로 세 곳을 함께 막았다. ① 하단·상단 메뉴와 팀·레이더 화면의 크리에이터 링크/카드 숨김 ② `/creator/` 직접 경로는 '크리에이터 기능은 준비 중입니다' 안내 + Riot 고지만 표시 ③ `CreatorExportLab` 렌더링(스플래시를 쓰는 유일한 곳) 차단. 챔피언 아이콘·고지문은 그대로.
- 테스트: 새 `creator-launch.test.mjs`(2개), `rendered-html.test.mjs` 새 테스트 2개, 기존 크리에이터 단언은 변수를 켠 조건으로 유지(꺼진 빌드에서 건너뜀 1개 추가), `workspace-header.test.mjs` 조건화.
- 교차 검수 1회차 반영: 판정 함수 `creatorEnabled(raw)`가 환경값을 기본값으로 쓰지 않게 했다(변수를 켠 빌드에서 경계값 단언이 실패하던 모순 해소). 새 e2e `creator-off.spec.mjs`(2개)는 기본 Pages 빌드를 브라우저로 열어 스플래시 요청 0건·캔버스 PNG 인코딩 0회·링크/버튼 0개를 확인한다.
- 테스트 결과: 미측정(AIWS 실행 예정). 변수를 켠 빌드 실행: 미확인.
- 본문: `DEVELOPMENT_LOG.md`의 'LM23' 항목.

## 2026-12-10 · LM22 출시 최소 계측 어댑터(기본 꺼짐)

- 내용: GoatCounter 계측 어댑터(`web/app/usage-analytics.ts`). 사이트 코드 없으면 요청 0. 경로는 `location.pathname`에서 고정 화면 경로만(그 밖은 `/(other)`), `ref`는 허용 목록(yt·ig·tt·inven·etc), 이벤트 4개만(속성 없음), 재방문 날짜 하나로 `return_7d` 1회. '이용 통계 보내지 않기' 설정과 개인정보 처리방침 자리(문구는 대표 확정)를 추가했다.
- 교차 검수 1회차 반영: 고정 경로 허용 목록, 설정 안내 방향 수정, 완료 이벤트는 확정 경로에서만, 이미지 대체 전송 제거.
- 교차 검수 2회차 반영: 전송 함수의 실제 `fetch` 기본값 제거(테스트의 외부 요청 가능성 차단), 전송 테스트는 가짜 전역 `fetch`로 호출 0회 확인.
- 외부 연결·계정·사이트 코드 입력: 하지 않음(U-LM-8, LM10과 함께 대표 승인).
- 테스트 결과: 미측정(AIWS 실행 예정). 새 테스트 `usage-analytics.test.mjs` 하위 17개.
- 본문: `DEVELOPMENT_LOG.md`의 'LM22' 항목.

## 2026-12-07 · LM20b 밴픽 → 가정값 제안 화면 연결

- 내용: 제안 패널(입력란이 제안값에서 시작하고 고칠 수 있음), 검증된 예측값(없음)과 사용자 가정 기반 결과 분리 표시, 다른 밴픽 A/B 비교(옵션으로만 허용), 밴픽 차이와 가정값 제안 근거, LM19 문구 수정, 시나리오 파일 v2(v1 계속 읽음).
- 교차 검수 1회차 반영(2026-12-10): 제안할 수 없을 때 안내 문장이 실제 입력 상태를 따른다. wip 폴더 상태 기록을 고쳤다. 이 파일을 만들었다.
- 테스트 결과: 미측정(AIWS 실행 예정).
- 본문: `DEVELOPMENT_LOG.md`의 'LM20b' 항목.
### 2026-12-21 · 롤 매니저(pmi-launch) · LM41a2 분할 → LM41a3 · Claude(운영 세션)
- 경과(대화 308)
  - 1~3회차: 웹 단위 묶음이 300초 제한을 넘어 테스트 실패.
  - 운영 세션이 원인 후보를 찾음: 12-17부터 남아 있던 개발 서버(vinext dev, node)가 CPU를 차지하고 있었다. 대표 승인으로 종료했다. 종료 뒤 단독 재측정 250.1초 통과(1회).
  - 4회차: 대표가 A안(제한 그대로 재실행)을 승인. Codex 재검수는 FAIL. 코드는 맞는 점으로 확인됐고, 지적은 분석 문서와 결정 요청의 근거 부족이다(부분 CPU 누계 해석, 중단 상태 구분, B안 해결 단정, 재실행을 필수 결정으로 묶음).
- 조치: 최대 반복 FAIL 규칙에 따라 분할.
  - 부분 작업 보존: `build/ref/lm41a2-p1/`, git stash "LM41a2 검수 FAIL 4회 부분 작업(대화 308, 2026-12-21)".
  - ROADMAP에 LM41a3(문서 정정만)을 등록하고, LM10 의존을 LM41a2에서 LM41a3으로 교체했다.
- 미해결
  - LM41a3 문장의 '삭제' 낱말 때문에 승인 대상으로 파싱됨. 실제 삭제 작업이 아니라 문서 속 단정 문구를 지우는 것이다. 단어 바꾸기는 하지 않았고 대표 승인을 기다린다.
  - 웹 묶음 시간 초과의 원인은 확정되지 않았다.

### 2026-12-21 · 롤 매니저(pmi-launch) · LM41d 분할 → LM41d2 · Claude(운영 세션)
- 경과(대화 311, 4회 모두 Codex FAIL, 테스트 단계까지 가지 못함)
  - 회차마다 지적이 좁아졌다. 1회차: 3초 뒤 불일치면 덮어씀. 2회차: 손상 복구 기록 반영·쓰기 직전 재비교 없음. 3회차: 철회 실패 뒤 다른 탭이 거부된 변경을 다시 적용. 4회차: 남은 의도가 있을 때 이전 사본 탭이 최신 편집을 덮어쓸 수 있고, `stale tab` 테스트가 이를 정상으로 인정함.
  - 검수가 인정한 부분: 공개 자료 테스트의 일정 스위치 반영, 저장 거부, 손상 기록 내용 검사, 쓰기 직전 재비교, 실제 IndexedDB 중단 주입, 두 탭 진단.
- 조치: 최대 반복 FAIL 규칙에 따라 분할.
  - 부분 작업 보존: `build/ref/lm41d-p1/`(변경 파일 8개 + `lm41d-partial.diff`), git stash "LM41d 검수 FAIL 4회 부분 작업(대화 311, 2026-12-21)".
  - ROADMAP에 LM41d2(남은 의도 처리 하나만)를 등록하고, LM10 의존을 LM41d에서 LM41d2로 교체했다.
- 미해결
  - LM41d2 문장에 '공개 자료'(테스트 파일 이름 설명)가 있어 승인 대상으로 파싱됨. LM41d 승인 기록(2026-12-20)은 LM41d에만 걸려 있어, LM41d2 승인 기록 행은 대표 지시가 있어야 추가한다. 단어 바꾸기는 하지 않았다.

### 2026-12-21 · 롤 매니저(pmi-launch) · LM41b·LM41c·LM41e 커밋 뒤 실제 E2E 재확인 · Claude(운영 세션)
- 대상: LM41b(9477f25)·LM41c(f8b9182)·LM41e(98047e7)·LM34a(d159b82)를 반영한 HEAD(a35719b 이후 d159b82)에서, LM41b·LM41c·LM41e가 바꾼 E2E 파일 17개(`ab-player-evidence`·`draft-result-simulation-link-review`·`experiment-baseline-inputs-review`·`roster-workshop`·`observation-continue`·`draft-room` 외 캡처 경로를 바꾼 11개).
- 실제 실행: `npm run build:pages` 후 `npx playwright test <17개> --reporter=line`, PC 1440·모바일 폭 390. 06:06~06:23(17.2분).
- 결과: **82개 모두 통과**(실패 0). 실행 뒤 `git status`가 깨끗했다. `docs/captures/` 추적 파일이 다시 쓰이지 않아 LM41e 목적도 실제 확인됐다.
- 로그: `build/e2e-20261221/run.log`(Git 무시 폴더).
- 범위 밖: 전체 E2E(444개)는 다시 돌리지 않았다. LM41a3·LM41d2(승인 대기) 대상인 `guest-club`·`publication-reliability`·다크 모드 파일은 이번 실행에 넣지 않았다.

### 2026-12-31 · 롤 매니저(pmi-launch) · LM42 출시 후보 점검 1차(가벼운 검사)와 LM43~LM45 등록 · Claude(운영 세션)
- 대상 커밋 `7253d17`(앱 코드는 `4ec665e`와 같은지 이번에 따로 대조하지 않음). 실제 실행 결과, 로그 `build/e2e-20261231/`(Git 제외).
  - lint 실패(오류 14, 경고 1) → LM44. `pages.yml`이 lint에서 멈추므로 출시를 막는 문제다.
  - typecheck 통과, `test:pages` 통과.
  - `npm test` 실패: 300초 제한 초과(115개 프로세스 중 113개 종료, 출력에서 단언 실패는 보이지 않음).
  - pytest 957 통과, 10 건너뜀, 1 실패(`test_web_suite_passes`, 같은 300초 제한 초과).
- 300초 초과의 유력한 원인: 단위 테스트가 띄우는 Vite 서버가 `web` 폴더 전체의 변경 감시를 함께 켠다. 같은 모듈 7개 불러오기를 재면 지금 설정 4.1~4.9초, 감시를 끈 설정 0.3초(각 2회, 감시만 끈 설정은 1회). 전체 묶음이 줄어드는지는 아직 미확인 → LM45. 시간 제한은 바꾸지 않았다.
- 순서: LM45 → LM44 → LM43 → 전체 E2E(LM42 나머지, 미실행).

### 2026-12-31 · 롤 매니저(pmi-launch) · LM43 분할 → LM46·LM47 · Claude(운영 세션)
- 경과(대화 373, 3회 모두 Codex FAIL, 테스트 단계까지 가지 못함): 결과 JSON 덮어쓰기, 작업 폴더 밖 쓰기, 기록 확인과 이름 변경 사이의 틈이 차례로 지적됐다. 한 틈을 막으면 다음 틈이 나왔다.
- 원인: 설계 문제다. 도구가 파일을 만들고 복사하고 이름을 바꾸는 한, 확인과 실행 사이의 틈은 없어지지 않는다. "남는 한계"로 문서에 적는 것은 '작업 폴더 안에서만' 조건을 채운 것이 아니라는 검수 판단이 맞다.
- 조치: 조건을 낮추지 않고 도구가 파일을 하나도 쓰지 않는 구조로 바꾼다. 결과는 표준 출력으로만 내고, 되돌리기 연습은 폴더 교체 대신 읽기 전용 로컬 서버가 가리키는 후보를 바꾼다. 빌드에 쓴 환경 변수는 도구가 직접 빌드를 실행해 알아낸다.
- 부분 작업 보존: `build/ref/lm43-p1/`(변경 파일 10개 + `lm43-partial.diff`), git stash "LM43 검수 FAIL 3회 부분 작업(대화 373, 2026-12-31)".
- 순서: LM46 → LM47 → 전체 E2E(LM42 나머지, 미실행).

### 2026-12-31 · 롤 매니저(pmi-launch) · LM42 출시 후보 전체 확인 통과 · Claude(운영 세션)
- 후보 커밋 `8eca95a`. 모두 이 PC에서 실제로 실행했다. 로그는 `build/e2e-20261231/`(Git 제외).
  - 전체 E2E(PC 1440·모바일 폭 390, 03:31~05:06, 1.6시간): **426 통과, 32 건너뜀, 실패 0**.
  - lint 오류 0(경고 1: `web/app/workspace-header.tsx`의 `<img>`), 타입 검사 통과, 단위 테스트 묶음 통과(104초, 제한 300초), `test:pages` 5개 통과, pytest 958 통과·10 건너뜀(선택 설치 도구 없음).
- 건너뛴 32개: 모바일 폭 실행에서 PC 전용으로 정한 시험만 빠졌다(`dark-mode-contrast-sampler` 22, `dark-mode-contrast` 9, `studio-layout-review` 1). 다시 돌려 이름까지 확인했다. 같은 시험은 PC 실행에서 돌아 통과했다. 다크모드 대비 시험은 PC 실행 한 번 안에서 두 폭을 함께 비교한다.
- 앞서 막던 것: lint 14건(LM44), 300초 초과(LM45)는 고쳐졌다. 제한 시간과 기준은 바꾸지 않았다.
- LM47 커밋은 운영 세션이 손으로 했다. 자동 커밋이 시험 파일의 가짜 주소 한 줄(예약 도메인)을 이메일로 보고 멈췄기 때문이다. 바뀐 줄 전체를 다시 검사해 그 한 줄뿐임을 확인했고 검사 기준은 그대로다.
- 미확인: 실제 휴대폰, 실제 Pages 주소와 https, 배포 뒤 되돌리기, 화면 읽기 프로그램, 느린 통신.
- 다음: LM8 PC 과제(운영 세션) → 대표 휴대폰 확인 → LM10 공개 승인.

### 2026-12-31 · 롤 매니저(pmi-launch) · PC 사전 시험과 LM48·LM49 등록 · Claude(운영 세션)
- 출시 후보 `8eca95a`를 실제 Chrome·Edge로 처음부터 끝까지 써 봤다. 팀 고르기, 선수 교체, 20/20 완주, 픽 바꿔 비교, 새로 고침, 링크 공유가 두 브라우저에서 됐고 화면 오류는 0건이다. 표는 `docs/PC_SELF_TEST_2026-12-31.md`. **LM8 판정이 아니다**(실제 사람·실제 기기 아님).
- 고칠 것 두 가지를 등록했다. LM48: 새로 고침 뒤 픽을 바꾸면 자동 상대가 멈춘다. LM49: 첫 차례 확정 버튼이 화면 밖, `/creator/` 하단 색.
- 실패한 시도: 시험 스크립트 1·2차는 새로 고침 뒤의 자동 상대를 기다리다 멈췄고, 같은 챔피언을 다시 골라 비교가 0줄로 나왔다. 앞의 것은 제품 문제(LM48), 뒤의 것은 스크립트 잘못이다.
- 미확인: 실제 휴대폰, 실제 공개 주소, 의견 양식 전송, T3.
- 다음: LM48 → LM49 → 다시 빌드해 관련 E2E와 PC 시험 → 대표 휴대폰 확인.

### 2026-12-31 · 롤 매니저(pmi-launch) · 고친 빌드 `f329f62` 전체 확인 · Claude(운영 세션)
- 실제 실행 결과(Mock 아님): lint 통과, 타입 검사 통과, 전체 E2E **439 통과, 35 건너뜀, 실패 0**(1.6시간). Chrome·Edge PC 재시험도 통과(`docs/PC_SELF_TEST_2026-12-31.md` 끝).
- 건너뛴 35개: 앞서 확인한 32개와 `first-turn-lock-in` 3개. 모두 화면 크기가 정해진 시험이다.
- pytest와 단위 테스트는 LM48·LM49 자동 개발 때 AIWS가 돌렸다. 이번에 따로 다시 돌리지 않았다.
- 미확인: 실제 휴대폰, 실제 공개 주소와 https, 배포 뒤 되돌리기, 느린 통신, 화면 읽기 프로그램.
- 다음: 대표 휴대폰 확인(LM8) → 공개 승인(LM10).

### 2026-12-31 · 롤 매니저(pmi-launch) · GitHub 자동 시험의 코드 모양 검사 통과 · Claude(운영 세션)
- 대표 승인으로 `dev/launch` 52커밋을 공개 저장소에 올림(`63a1d8c`). 올린 뒤 GitHub CI가 실패해 원인을 확인함.
- 원인: 웹 시험(web-test)은 통과했지만 `ruff check`가 시험 파일의 긴 줄 등 15건에서 멈춰, CI에서는 그 뒤의 형식 검사와 파이썬 시험이 실행되지 않음.
- 해결: 시험 파일 5개의 줄바꿈과 가져오기 문장만 고침(제품 코드 변경 없음). 로컬 `ruff check`·`ruff format --check` 통과, 전체 파이썬 시험 958 통과·10 건너뜀(마지막 줄바꿈 정리 직전 실행).
- 미해결: 이 수정은 아직 올리지 않아 GitHub 표시는 실패로 남아 있음. CI 환경의 파이썬 시험 결과는 미확인.
- 정정: 위 항목을 적을 때 `ruff format --check`는 제품 파일 1개(`publishing/health.py`)가 남아 통과하지 못한 상태였음. 줄바꿈만 고쳐 143개 모두 통과했고, 코드 구조(AST)는 고치기 전과 같음.

# 개발 기록 안내

개발일지 본문은 [`DEVELOPMENT_LOG.md`](DEVELOPMENT_LOG.md)에 있다. 인계 문서(`.handoff/CURRENT.md`)와 기존 LM 작업 기록이 모두 그 파일을 쓴다. 이 파일에는 작업별 짧은 요약과 본문 위치만 적는다.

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

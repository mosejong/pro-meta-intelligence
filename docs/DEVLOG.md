# 개발 기록 안내

개발일지 본문은 [`DEVELOPMENT_LOG.md`](DEVELOPMENT_LOG.md)에 있다. 인계 문서(`.handoff/CURRENT.md`)와 기존 LM 작업 기록이 모두 그 파일을 쓴다. 이 파일에는 작업별 짧은 요약과 본문 위치만 적는다.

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

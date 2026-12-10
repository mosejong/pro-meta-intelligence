# 개발 기록 안내

개발일지 본문은 [`DEVELOPMENT_LOG.md`](DEVELOPMENT_LOG.md)에 있다. 인계 문서(`.handoff/CURRENT.md`)와 기존 LM 작업 기록이 모두 그 파일을 쓴다. 이 파일에는 작업별 짧은 요약과 본문 위치만 적는다.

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

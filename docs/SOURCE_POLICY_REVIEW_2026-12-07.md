# 원천 약관 대조 보고서 — 2026-12-07 (LM15, LM6 준비, 문서만)

- 근거: 운영 세션 원문 조사 기록 `docs/SOURCE_POLICY_EVIDENCE_2026-12-07.md`(이하 '조사 기록'). 조항 번호는 그 문서의 절 번호(예: 조사 2.5)로 적는다.
- 대조 대상: `src/pro_meta_intelligence/config/source_registry.json`, `src/pro_meta_intelligence/ingestion/`, `src/pro_meta_intelligence/cli.py`의 수집 명령, `src/pro_meta_intelligence/sources/registry.py`(`PolicyGate`), `.github/workflows/`의 예약 실행, `web/scripts/check-asset-version.mjs`, `web/app/champion-assets.ts`.
- 이 문서는 법률 자문이 아니다. 조사 기록에 원문이 없는 내용은 추정하지 않고 **미확인**으로 적었다.
- 교차 검수 1회차 반영: 적용 여부가 미확인인 잠재 제한 조항(R6·R8)과 암호화 보관의 재제공(R4)을 '미확인'으로 정정, 판정값을 3가지로 줄이고 '구현된 동작' 칸 분리, 상업 이용을 원천·Riot 제품 정책 두 층으로 분리, 결재 안건 6 추천을 '출시 전 등록 대상 확인'으로 변경, 기존 검토의 출처 표기 의무 언급 반영, 게이트 밖 경로의 응답 크기 제한 미적용 추가.
- 이 작업에서 바꾸지 않은 것: `policy_reviewed_at`, `allowed_operations`, 예약 실행, 코드(LM6 범위).

## 0. 요약

1. **지금 자동 수집은 사실상 멈춰 있다.** ENABLED 원천 3개(OE·Data Dragon·LoL Esports 일정)의 `policy_reviewed_at`은 모두 2026-11-03T14:05Z이고 `review_interval_days`는 30이라 2026-12-03T14:05Z에 만료됐다. `PolicyGate.evaluate`(`sources/registry.py`)는 만료 뒤 네트워크 요청을 `POLICY_REVIEW_EXPIRED`로 거절한다. 따라서 `hosted-oe-sync.yml`(3시간마다)과 `schedule-refresh.yml`(8시간마다)은 계속 실행되지만 원천 요청은 보내지 않는다(코드 경로 기준 판단, 실제 실행 기록은 이 작업에서 확인하지 않음).
2. **정책 게이트를 거치지 않는 Data Dragon 접근이 두 경로 있다.** ① 주 1회 예약 실행 `asset-version-check.yml` → `web/scripts/check-asset-version.mjs`가 `versions.json`·`champion.json`을 직접 받는다. ② 웹 화면은 이용자 브라우저에서 Data Dragon 초상화·스플래시 이미지와 `champion.json`을 직접 불러온다(`web/app/champion-assets.ts`). 레지스트리의 `riot-data-dragon` 항목(허용 동작 2개, 간격 1초, 응답 10 MiB 제한)과 만료 판정이 이 두 경로에는 적용되지 않는다. 버전 점검 스크립트는 `fetch()` 뒤 바로 `r.json()`을 불러 응답 크기 제한·간격·프로젝트 User-Agent를 쓰지 않는다.
3. **로컬 OE 가져오기(`IMPORT_LOCAL_CSV`)는 만료 뒤에도 통과할 수 있다.** 게이트 판정 시각이 현재 시각이 아니라 호출자가 넘긴 `retrieved_at`이라서(`oracles_elixir.py` 166행), 만료 전에 받은 보관본은 지금도 가공·피드 생성에 쓸 수 있다. 의도된 설계(시점 기준 판정)로 보이나, 약관 재검토 전 공개 피드 재생성이 가능하다는 뜻이므로 결재 안건 3에 올린다. 코드는 바꾸지 않았다.
4. **위험 등급이 가장 높은 것은 LoL Esports 일정 HTML 자동 수집과 OE 다운로드다.** 일정은 Riot 서비스 약관 7.1조 11항(자동화 프로그램)과 겹칠 수 있지만 lolesports.com이 'Riot Services'에 포함되는지는 미확인이라 판정은 '미확인'으로 두고 위험 등급만 높음으로 매겼다. OE는 이용 조건 원문이 전부 미확인인데 모든 실제 자료 화면이 OE 하나에 의존한다(LM14).
5. **수익화 허용 근거가 확보된 원천은 없다.** 조건이 두 층이다. ① 원천별 조건: OE·lolesports.com의 상업 이용 조건은 미확인, Data Dragon도 상업 이용 조항을 조사 기록에서 찾지 못했다(미확인). ② 제품 전체 Riot 정책: 팬 콘텐츠 정책 2절은 상업 프로젝트를 금지하되 예외(적절한 광고 수동 수익, 방송 후원, API 약관을 지키고 유효한 API 키를 가진 상업 프로젝트)를 두고, 개발자 공통 정책은 수익화 전 제품 상태 Approved/Acknowledged를 요구한다(조사 2.3). 이 프로젝트에 어느 예외가 적용되는지, 개발자 정책 적용 대상인지는 미확인이다. 개발자 포털 등록은 하지 않은 상태다.

## 1. 판정 표기

- 권리 판정 칸 값은 세 가지만 쓴다: **허용 근거 있음** / **금지 근거 있음** / **미확인**. '금지 근거 있음'은 조사 기록에서 해당 구현에 적용된다고 확인된 금지 조항이 있을 때만 쓴다. 적용 여부가 미확인인 잠재 제한 조항은 '미확인'으로 두고 괄호에 조항을 적는다.
- 그 동작을 지금 하는지는 2.2 표의 별도 칸 **구현된 동작**(수=수집, 저=저장, 가=가공, 재=제3자 재제공, 자=자동 수집, 상=상업 이용)에 적는다. 하지 않는 동작도 권리 판정은 '미확인'이며, 동작이 없어 당장 영향이 없다는 뜻이다.
- `*` 상업 이용 공통 각주: 상업 이용 칸은 두 층으로 나눠 적는다. **원천**: 그 원천 자체의 상업 이용 조건(조사 기록에 없으면 미확인). **Riot 제품 정책**: 팬 콘텐츠 정책 2절 "You may not create commercial Projects…"는 상업 프로젝트를 금지하는 원문이므로 '금지 근거 있음'으로 적되, 예외(적절한 광고 수동 수익, 방송 후원, API 약관을 지키고 유효한 API 키를 가진 상업 프로젝트)가 있고 이 프로젝트에 어느 예외가 적용되는지는 미확인이다. 개발자 공통 정책의 수익화 전 "Approved or Acknowledged" 요건, LoL 문서 "free tier" 필수·베팅 금지도 있으나 개발자 정책 적용 대상인지(등록 대상인지)는 미확인이다(조사 2.1·2.3).
- 위험 등급 기준(이 문서에서 정함):
  - **높음**: 금지 조항과 겹칠 수 있거나(적용 여부 미확인 포함), 핵심 조건이 미확인인데 자동 반복·공개 동작이 있다.
  - **중간**: 허용 근거가 일부 있으나 등록·고지·재배포 조건이 미확인이다.
  - **낮음**: 네트워크·공개 동작이 없거나, 공식 허용 근거가 있고 공개 영향이 작다.
  - **없음**: 구현된 동작이 없다.

## 2. 원천별 대조 표

### 2.1 레지스트리 설정과 실제 구현

| 원천·동작 | 레지스트리(허용 동작·간격·크기) | 현재 구현 동작(파일·함수) | 예약 실행 | 설정과 구현 일치 |
|---|---|---|---|---|
| R1 OE 다운로드 | `oracles-elixir-match-data` ENABLED, `FETCH_PUBLISHED_CSV`, 86400초, 200 MiB, Drive 파일 ID 고정 | `ingestion/oe_download.py` `OracleElixirPublishedDownloadAdapter.fetch_year` → `drive.usercontent.google.com/download?id=<oe_published_files.json의 ID>`. CLI `fetch-oe`(`_fetch_oe`), `sync-oe-feed`(`_sync_oe_feed`). 수동: `ops/hosted_history_acquisition.py` → `ops/player_career_archive.py --fetch-next` | `hosted-oe-sync.yml` cron `13 */3 * * *`(실행은 3시간마다, 원천 요청은 시도 기록 기준 24시간 1회) | 일치. 간격은 마지막 보관 시각·시도 기록(`SourceAttemptLedger`) 중 늦은 값 기준, 요청 전에 시도 기록 |
| R2 OE 로컬 가져오기 | 같은 원천, `IMPORT_LOCAL_CSV` | `ingestion/oracles_elixir.py` `OracleElixirCSVAdapter.import_file`(네트워크 없음). CLI `import-oe`, `_load_oe_import`를 쓰는 `audit-oe-coverage`·`scout-opponent-draft`·`backtest-draft-scout`·`benchmark-oe`·`build-radar`·`refresh-feed`·`sync-oe-feed`. 그 밖에 `backtest/draft_dataset.py`·`walk_forward_dataset.py`·`oe_blind_spot.py`, `quality/oe_history.py` | 위 OE 예약 실행 안에서, 그리고 `draft-holdout`·`draft-walk-forward`·`refresh-draft-scout`·`cached-history-audit` 작업 흐름의 비공개 보관본 복원 뒤(이 4개는 cron 없음, 실행 조건은 이번에 확인하지 않음) | 일치. 다만 게이트 판정 시각 = 호출자 `retrieved_at`(0장 3번) |
| R3 OE 가공 결과 공개 | `redistribution_policy`: 원본 데이터셋 재게시 금지 | `sync-oe-feed`가 `web/public/feed/`에 Meta Radar·크리에이터 브리프 등 가공 피드를 쓰고, 예약 실행이 GitHub Pages에 배포 | `hosted-oe-sync.yml` | 원본 행은 공개하지 않음(`raw_redistribution_allowed: false`). 가공 결과 공개는 레지스트리에 명시 허용·금지가 없음 |
| R4 OE 원본 비공개 보관 | `retention_policy`: 해시·가져오기 보고서, 원본 파일은 사용자 관리 | `pack-private-oe-archive`로 암호화(`OE_ARCHIVE_KEY`) 후 GitHub Actions 아티팩트 `oe-private-history-state-*`(보관 90일, 최신 2개 유지) | `hosted-oe-sync.yml` | 레지스트리 문구("사용자 관리")와 달리 원본이 GitHub 서버에 암호화 상태로 보관된다 |
| R5 Data Dragon 게이트 경로 | `riot-data-dragon` ENABLED, `FETCH_VERSION_INDEX`·`FETCH_CHAMPION_CATALOG`, 1초, 10 MiB | `ingestion/ddragon.py` `DataDragonAdapter.fetch_versions`·`fetch_champion_catalog`. CLI `fetch-ddragon`(`_fetch_ddragon`), 원본 JSON을 `outputs/ddragon`에 보관 | 없음(이 명령을 부르는 작업 흐름을 찾지 못함, 수동 실행만) | 일치 |
| R6 Data Dragon 게이트 밖 경로 | 해당 항목 없음 | ① `web/scripts/check-asset-version.mjs`가 `versions.json`과 고정·최신 버전 `champion.json`을 직접 요청. ② 웹 화면 `web/app/champion-assets.ts`가 초상화(`/cdn/<버전>/img/champion/*.png`), 스플래시(`/cdn/img/champion/splash/*_0.jpg`), `champion.json`을 이용자 브라우저에서 직접 불러옴(`asset-fallback.ts`에 같은 호스트) | ① `asset-version-check.yml` cron `27 2 * * 1`(주 1회). ② 화면 열 때마다 | **불일치**: 레지스트리 허용 동작에 이미지 표시가 없고, 만료 판정·간격·응답 크기 제한(10 MiB)·User-Agent 규칙이 적용되지 않음(버전 점검은 `fetch()` 후 `r.json()`) |
| R7 Riot Web API | `riot-web-api` REVIEW_REQUIRED, 허용 동작 없음 | 어댑터·API 키 읽기 코드 없음(`ingestion/`에 해당 파일 없음) | 없음 | 일치(동작 없음) |
| R8 LoL Esports 일정 | `lol-esports-schedule` ENABLED, `FETCH_SCHEDULE_HTML`, 21600초, 5 MiB, robots 검토 기록 | `ingestion/lolesports_schedule.py` `LoLEsportsScheduleAdapter.fetch` → `https://lolesports.com/<locale>/leagues/<최대 12개 리그>` HTML 1회 요청, `parse_schedule_page`로 시작 시각·팀·리그·단계·다전제만 추출. CLI `fetch-schedule`(`_fetch_schedule`): 원본 HTML 보관, `web/public/feed/schedule.json`·`schedule-changes.json` 작성 | `schedule-refresh.yml` cron `17 */8 * * *`(8시간마다, 기본 6개 리그 1회 요청) → main에 커밋·푸시, Pages 배포. 실패 시 원본 페이지를 진단 아티팩트(7일)와 상태 아티팩트(30일)에 포함 | 일치(간격 6시간 < 예약 8시간). 레지스트리 메모 "링크 탐색·로그인·비공개 API 없음"과 코드가 맞음 |

### 2.2 약관 대조

| 원천·동작 | 구현된 동작 | 관련 원문 조항(조사 기록) | 수집 | 저장 | 가공 | 제3자 재제공 | 자동 수집 | 상업 이용* | 위험 등급 | 무료 출시 영향 | 수익화 영향 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| R1 OE 다운로드 | 수·저·자 | OE 이용 조건 원문 **미확인**(조사 1장: 스크립트 화면이라 본문 미열람). Riot 공통 정책 "Products should use supported services from Riot Games for data ingestion."(조사 2.5). ToS 7.1조 11항은 'Riot Services' 대상이며 Google Drive가 해당하는지 미확인 | 미확인 | 미확인 | 미확인 | 미확인 | 미확인(잠재 제한: Riot 'supported services' 권고, 적용 여부 미확인) | 원천: 미확인 / Riot 제품 정책: 금지 근거 있음(예외 적용 미확인) | **높음** | OE 조건을 확인하기 전에는 OE 기반 화면 공개를 판단할 근거가 없다. 지금은 정책 만료로 요청이 이미 막혀 있다 | 허용 근거 없음. OE 상업 조건 미확인, Riot 예외·승인 요건 적용 여부 미확인 |
| R2 OE 로컬 가져오기 | 저·가 | 위와 같음 | 미확인(이 경로는 네트워크 없음) | 미확인 | 미확인 | 미확인(이 경로는 보고서만 출력) | 미확인(이 경로는 자동 수집 없음) | 원천: 미확인 / Riot 제품 정책: 금지 근거 있음(예외 적용 미확인) | **중간** | 만료 전 보관본으로 가공은 지금도 가능하다(0장 3번). 공개 여부는 R3에서 결정 | R1과 같음 |
| R3 OE 가공 결과 공개 | 가·재 | OE 조건 미확인. ToS 3.2조 "Any reproduction, redistribution, or modification of the Riot Services ... is expressly prohibited"(조사 2.6) — OE 경기 통계가 'Riot Services'에 포함되는지 미확인. LoL 문서 "Your content must be transformative if you are charging players for it."(유료일 때만) | 미확인(이 경로는 수집 없음) | 미확인 | 미확인 | 미확인(잠재 제한: ToS 3.2조, 적용 여부 미확인) | 미확인(이 경로는 자동 수집 없음) | 원천: 미확인 / Riot 제품 정책: 금지 근거 있음(예외 적용 미확인) | **높음** | 무료 출시의 실제 자료 화면 전부(시즌 선수 카드·상대 브리프·패치 메타 등, LM14)가 여기에 달려 있다. 빼면 데모 팀 밴픽 판만 남는다(LM14) | 허용 근거 없음. 유료라면 '변형적(transformative)' 요건도 추가 |
| R4 OE 원본 비공개 보관 | 저(GitHub 서버에 암호화 보관) | OE 조건 미확인 | 미확인 | 미확인 | 미확인 | 미확인(암호화돼 있어도 클라우드 사업자에게 맡기는 것을 약관이 어떻게 보는지는 원문 없음) | 미확인 | 원천: 미확인 / Riot 제품 정책: 금지 근거 있음(예외 적용 미확인) | **중간** | 직접 영향 없음. 레지스트리 `retention_policy` 문구와 실제 보관 위치가 달라 문구 정리 필요(LM6) | 직접 영향 없음 |
| R5 Data Dragon 게이트 경로 | 수·저(수동 실행만) | LoL 문서: Data Dragon은 "can be used by third-party developers"(조사 2.5). 공통 정책 등록 의무(조사 2.1) | 허용 근거 있음 | 미확인 | 미확인 | 미확인 | 미확인(공식 정적 자료이나 자동 반복 요청 조건은 원문에 없음) | 원천: 미확인 / Riot 제품 정책: 금지 근거 있음(예외 적용 미확인) | **낮음** | 예약 실행이 없어 영향 작음 | 허용 근거 없음(제품 전체 조건) |
| R6 Data Dragon 게이트 밖(이미지 표시·버전 점검) | 수·자(주 1회 버전 점검)·재(스플래시가 들어간 PNG 내려받기, 크리에이터 화면) | 위 + ToS 3.2조(재배포 금지, 조사 2.6), 팬 콘텐츠 정책 5절(로고·상표, 조사 2.6), 고지문(조사 2.4) | 허용 근거 있음(정적 자료 이용) | 미확인(서버 저장 없음, 브라우저 캐시 동작 미확인) | 미확인 | 미확인(잠재 제한: ToS 3.2조. 스플래시 PNG 내려받기가 재배포·변형에 해당할 수 있다는 것은 조사 2.6의 '판단'이며 적용은 미확인. LM14 B·E안) | 미확인(주 1회 버전 점검) | 원천: 미확인 / Riot 제품 정책: 금지 근거 있음(예외 적용 미확인) | 이미지 표시: **중간**, 스플래시 PNG 내려받기: **높음** | 초상화 표시는 고지문(조사 2.4)을 넣는 조건으로 유지 가능성. 스플래시 PNG 내려받기는 LM14 B(내려받기에서 제외) 또는 E(크리에이터 끄기)로 정리 필요 | 허용 근거 없음 |
| R7 Riot Web API | 없음 | 공통 정책 등록·감사(조사 2.1), 레지스트리 메모 "공개 제품은 production key 필요" | 미확인 | 미확인 | 미확인 | 미확인 | 미확인 | 원천: 미확인 / Riot 제품 정책: 금지 근거 있음(예외 적용 미확인) | **없음** | 영향 없음 | 팬 콘텐츠 정책 2절 예외("유효한 API 키를 가진 상업 프로젝트")를 쓰려면 이 경로와 포털 등록이 필요할 수 있음(적용 조건 미확인) |
| R8 LoL Esports 일정 | 수·저·가·재(정규화한 일정 공개)·자 | ToS 7.1조 11항 "…scripts, bots, trainers and automation programs that interact with the Riot Services in any way, for any purpose", 7.1조 17항 "…any business purpose without our express written consent", 공통 정책 "supported services" 권고(조사 2.5). lolesports.com 약관·자동 접근 규정 **미확인**(조사 1장: 본문·약관 링크 추출 실패) | 미확인 | 미확인 | 미확인 | 미확인 | 미확인(잠재 제한: ToS 7.1조 11항. lolesports.com이 'Riot Services'인지 미확인이라 적용을 확정하지 않음) | 원천: 미확인(잠재 제한: 7.1조 17항) / Riot 제품 정책: 금지 근거 있음(예외 적용 미확인) | **높음** | 일정은 핵심 피드 성공 뒤에만 표시된다(LM14). 일정 수집을 끄면 경기 일정·T1 일정 변경 표시만 빠지고 다른 화면은 남는다 | 허용 근거 없음. 7.1조 17항(서면 동의) 적용 여부도 미확인 |

## 3. 2026-11-03 기존 검토와 달라진 점

| 항목 | 2026-11-03 기존 검토(`SOURCE_REGISTRY.md` 11-03 갱신, `PHASE0_DATA_SOURCE_AUDIT.md`) | 2026-12-07 조사·대조 | 영향 |
|---|---|---|---|
| 검토 유효 기간 | 3개 원천 갱신, 30일 유효 | 2026-12-03T14:05Z 만료, 현재 `POLICY_REVIEW_EXPIRED`로 요청 차단 | 갱신 전까지 자동 수집 없음(LM6 범위) |
| OE 이용 조건 | 다운로드 페이지 번들에서 "free of charge … analysts, commentators, and fans", "updated ONCE PER DAY", Riot 약관 준수 문구 확인(`SOURCE_REGISTRY.md` 11-03 절). `PHASE0`는 "AVAILABLE*(사용 조건/라이선스 재확인)" | 자동 열람으로 본문을 못 봐 **전부 미확인**. 출처 표기·상업 이용·가공 자료 재배포·자동 내려받기 조항은 11-03에도 인용된 원문이 없음 | 11-03 근거는 '무료 이용 대상'과 '하루 1회 갱신'까지다. 공개 재제공·상업 이용 근거는 처음부터 없었다 |
| Riot 등록 의무 | "Product registration/audit and attribution obligations remain applicable"(10-22), 승인 아님 명시 | "If your product serves players, you must register it…"(사용 여부 무관) 원문 확인 | 등록 대상일 가능성이 높아짐. 비영리 팬 사이트가 'product'인지는 미확인 |
| 게임·앱 제한 | 언급 없음 | "Do not create or develop games utilizing Riot's IP", "We prohibit the use of our IP in games and apps", 앱 스토어 제한 | 게임 기능은 대표 결정으로 제외됨. 밴픽 도구는 게임 요소 없이 설계(LM17) |
| 수익화 | 언급 없음 | 상업 프로젝트 금지(예외), free tier 필수, 수익화 전 Approved/Acknowledged, 베팅 금지 | 수익화 전 포털 등록·승인이 선결 |
| 고지문·출처 표기 | 의무가 있다는 것만 언급: "Product registration/audit and attribution obligations remain applicable"(`SOURCE_REGISTRY.md` 10-22 절). 구체 문구는 없음 | 등록 제품용·팬 프로젝트용 고지 문구 원문 확보 | 무료 출시 조건에 고지문 추가 필요 |
| 일정 자동 수집 | robots.txt에 disallow 없음, "no explicit ban on reading the public schedule page was found" | ToS 7.1조 11항·17항 원문 인용, lolesports.com 약관 미확인, robots.txt는 이번에 확인하지 않음 | robots.txt 허용은 약관 허용과 다르다. 위험 등급 높음으로 올림 |
| 이미지·재배포 | Data Dragon은 정적 자료로만 검토(이미지 표시는 검토 대상 아님) | ToS 3.2조 재배포 금지, 팬 콘텐츠 정책 5절 | 스플래시 PNG 내려받기 위험 높음(LM14와 같은 결론) |
| 지시형 기능 | 언급 없음 | "Apps that dictate player decisions." 금지 사례 | 밴픽 결과를 '하라' 대신 '가정별 결과 분포와 근거'로 표현 |
| 게이트 밖 경로 | 기록 없음 | Data Dragon 이미지·버전 점검이 레지스트리 게이트 밖(0장 2번) | 레지스트리에 표시용 이미지 동작을 적을지 LM6에서 결정 |
| 로컬 가져오기 판정 시각 | 기록 없음 | 호출자 `retrieved_at` 기준이라 만료 뒤에도 과거 보관본 가공 가능(0장 3번) | 결재 안건 3 |
| 원본 보관 위치 | "RAW_FILE_REMAINS_USER_CONTROLLED" | 암호화 원본이 GitHub Actions 아티팩트에 90일 보관 | 레지스트리 문구 정리(LM6) |
| Riot Web API | REVIEW_REQUIRED, 동작 없음 | 같음 | 변화 없음 |

## 4. 대표가 직접 확인할 조항

브라우저로 직접 열어 원문을 확인해야 한다(자동 열람 실패 또는 해석 필요).

1. **Oracle's Elixir 이용 조건**(https://oracleselixir.com/ 하단, /tools/downloads, /about, /terms, /faq): ① 출처 표기 문구 ② 상업 이용 ③ 가공 자료(통계·순위·브리프) 공개 ④ 원본 재배포 ⑤ 정기 자동 내려받기(하루 1회) ⑥ 원본 비공개 보관(클라우드 암호화 보관 포함).
2. **lolesports.com 이용 약관·자동 접근 규정**(사이트 하단 약관 링크): 공개 일정 페이지를 프로그램으로 읽는 것이 허용되는지, lolesports.com이 Riot 서비스 약관의 'Riot Services'에 포함되는지.
3. **Riot 서비스 약관 12~19조**(조사 기록 미확인 구간)와 **3.2조·7.1조 11항·17항** 원문 앞뒤 문맥.
4. **Riot 개발자 포털 '제품' 정의**: 비영리 팬 사이트가 등록 대상인지(LoL 문서 Registration, 공통 정책 Product Registration).
5. **Riot 팬 콘텐츠 정책 2·5·6절**: 광고 수동 수익의 범위, 고지 문구를 어디에 둘지.
6. **Data Dragon 이미지 사용 조건**: 스플래시 아트를 이용자가 내려받는 PNG에 넣는 것이 허용되는지(LoL 문서 Data Dragon 절, 조사 기록에 직접 조항 없음).

## 5. 결재 안건

| 번호 | 안건 | 선택지 | 추천 | 근거 |
|---|---|---|---|---|
| 1 | LoL Esports 일정 자동 수집(R8) | A. 4장 2·3번 확인 전까지 갱신하지 않고 일정 화면 없이 출시 / B. 현행 범위(8시간마다 6개 리그 1회)로 `policy_reviewed_at` 갱신 / C. 수동으로 일정을 옮겨 적는 방식으로 대체 | **A** | ToS 7.1조 11항과 겹칠 수 있고 lolesports.com 약관은 미확인이다. 일정은 다른 화면의 전제가 아니어서(LM14) 빼도 출시 범위가 크게 줄지 않는다 |
| 2 | OE 자료 사용(R1·R3) | A. 4장 1번을 대표가 확인한 뒤 결과에 따라 갱신 / B. 확인 없이 11-03 범위로 갱신 / C. OE 없이 데모 밴픽 판만 출시 | **A** | 모든 실제 자료 화면이 OE에 의존한다. 11-03 근거는 '무료 이용 대상·하루 1회'뿐이고 공개 재제공·상업 이용 근거는 없었다. 확인 결과가 부정적이면 C |
| 3 | 만료 중 로컬 가공·공개(R2·R3) | A. LM6 결정 전에는 OE 가공 피드를 새로 공개하지 않는다(운영 규칙) / B. 과거 보관본 가공 공개는 계속 허용 | **A** | 약관 재검토 전에 공개 범위를 늘리지 않는 것이 보수적이다. 코드 변경이 필요한지는 LM6에서 판단 |
| 4 | Data Dragon 이미지(R6) | A. 초상화 표시 유지 + 고지문 추가, 스플래시 PNG는 LM14 B 또는 E / B. 현행 유지 / C. 이미지 전부 제거 | **A** | Data Dragon은 제3자 개발자 사용이 명시돼 있으나(조사 2.5) 재배포 금지 조항(조사 2.6)이 PNG 내려받기와 겹칠 수 있다(적용 여부 미확인) |
| 5 | 레지스트리 문구 정리(R4·R6) | A. LM6에서 표시용 이미지 동작·버전 점검 경로·원본 보관 위치를 레지스트리 문구에 반영 / B. 그대로 둠 | **A** | 레지스트리가 실제 동작을 모두 담지 못하면 다음 검토에서 빠진다 |
| 6 | Riot 개발자 포털 등록 | A. 무료 출시 전에 등록 대상인지 확인하고(4장 4번), 대상이면 등록·감사 조건을 채운 뒤 출시 / B. 등록 대상 여부와 관계없이 무료 출시 뒤로 미룸 / C. 등록하지 않음 | **A** | 조사 기록 2.1에 "If your product serves players, you must register it…"가 있고, 무료라서 면제된다는 원문은 없다. 대상 여부가 미확인인 채로 출시하면 등록 의무를 어길 수 있다. 수익화에는 별도로 Approved/Acknowledged가 필요하다(조사 2.3) |
| 7 | 수익화 | A. 첫 출시는 무료(광고 없음) / B. 광고만 / C. 구독·후원 | **A** | 수익화 허용 근거가 있는 원천이 없다. OE·lolesports.com 상업 조건 미확인, 팬 콘텐츠 정책 2절 예외(광고 등)의 적용 여부 미확인, 개발자 정책 승인 요건 적용 여부 미확인 |

## 6. 확인한 범위와 미확인

- 확인함: 레지스트리 4개 원천의 설정값, 어댑터 4개 파일의 요청 주소·게이트 호출·간격 계산, `PolicyGate` 만료 판정, CLI 수집 명령(`fetch-oe`·`sync-oe-feed`·`fetch-ddragon`·`fetch-schedule`·`import-oe`와 `_load_oe_import` 호출처), 작업 흐름 파일의 cron·호출 명령·아티팩트 보관 기간, `check-asset-version.mjs`·`champion-assets.ts`의 Data Dragon 주소.
- 미확인: 실제 예약 실행 기록(만료 뒤 실제로 요청이 없었는지), 저장소 공개 여부에 따른 아티팩트 열람 범위, 브라우저 캐시 동작, `ops/player_career_archive.py` 내부(문서 주석만 읽음), OE·lolesports.com 약관 원문 전체, Riot ToS 12~19조.

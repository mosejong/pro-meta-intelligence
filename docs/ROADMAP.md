# Roadmap

Current consolidated task status: [Release backlog](RELEASE_BACKLOG.md). This roadmap includes
long-term research scope; the backlog separates completed work from missing external evidence.

## Phase 0 — Evidence Feasibility

Goal: prove what data can be obtained legally, reproducibly, and with enough historical depth.

Deliverables:

- source inventory
- terms/access notes
- patch coverage map
- sample raw snapshots
- `AVAILABLE / LIMITED / RESEARCH / REJECTED` classification

Exit gate: no core feature depends on an unverified source.

## Phase 1 — Historical Data Spine

Build normalized schemas for:

- patches
- tournaments / games
- teams / players
- champions / roles
- picks / bans / draft positions
- derived region/team metrics

Add immutable historical cutoff support.

Exit gate: recreate selected historical tournament snapshots without future leakage.

## Phase 2 — Baseline Meta Radar

Implement transparent baseline features:

- presence
- pick / ban deltas
- regional divergence
- team concentration
- demand / demand velocity

Build first patch-level analyst page.

Exit gate: metrics are reproducible and explainable from raw records.

Current implementation status: the machine-readable patch snapshot, formulas, sample guards,
provenance, deterministic multi-region fixture, and interactive analyst page are implemented.
The annual coverage audit and fail-closed unattended publication gate are implemented. A
provider-published 62.9 MB annual file has been benchmarked end to end without committing raw rows,
closing the Phase 2 runtime and output-size gate. The reviewed league-region map and selected-patch
issue policy now permit a real 16.16 publication with explicit exclusion disclosure. Phase 2's
current-data publication path is operational; predictive usefulness still belongs to Phase 3.

The first Team Mode action layer is also implemented: the dashboard turns the five highest eligible
signals into deterministic review cards with evidence, counterevidence, a practice question, a stop
condition, and an explicit public/private data boundary. This is an operational brief, not evidence
that the ordering predicts future adoption.

Opponent Prep Pack v1 is implemented on the same point-in-time feed. It preserves team names and
pick/ban order from OE, summarizes up to ten same-patch games per team, separates Blue/Red and
phase-one/phase-two behavior, exposes incomplete-ban and low-sample warnings, and retains exact
match/event evidence. Opponent intent and private readiness remain explicit non-claims.

The own-team Draft Battlecard is implemented above that evidence layer. It compresses observed
protect, exact champion-role contest, deny-review, and exchange-scenario questions into a visual
staff artifact and evidence-bearing JSON. It does not turn public frequency into an automatic pick
or ban recommendation.

The T1 Target Profile is implemented as a bounded enrichment of Opponent Prep. It preserves public
player identity on pick events, separates the latest observed T1 five-player lineup from other
same-patch lineups, shows recent games and previous-patch champion-role deltas, and connects the
own-team Battlecard without inferring a starting roster, series grouping, or private readiness.

The first Match-day Emergency Brief is also implemented as a deterministic Team Brief + Opponent
Prep composition. It cross-checks exact champion-role overlaps, keeps global patch candidates
separate from opponent responses, exports its evidence contract, and prints as a compact staff
artifact. Natural-language generation remains a later Phase 7 capability.

## Phase 3 — Blind Spot Benchmark

Define review-candidate labels and historical evaluation windows.

Run baseline backtests before ML.

Deliver:

- Recall@K
- lead time
- false alerts
- failure-case log

Exit gate: clear benchmark against which future complexity will be judged.

Current foundation: immutable OE retrieval history can now be integrity-checked, deeply imported,
and audited for continuity, distinct normalized states, and matured future-outcome cutoffs. The
walk-forward Blind Spot Benchmark now pins separate candidate/outcome hashes and reports Recall@K,
Precision@K, lead time, false alerts, evidence coverage, and first-class miss logs. Real daily
snapshots still need to accumulate before the first non-fixture result is valid. Daily feed syncs now
run that audit and benchmark maintenance automatically and publish a compact four-gate readiness
status for the dashboard without exposing the private raw archive.

The Team Decision Journal is now connected to that benchmark through a separate public-safe outcome
head. It keeps local human decisions private, resolves only exact cutoff or immutable source-state
matches, and will surface hit, false-alert, and missed-adoption reviews after real history matures.
Until then it explicitly remains `HISTORY_NOT_READY`. The remaining Phase 3 exit gate is therefore
real observation time and subsequent analyst review, not missing application plumbing.

Hosted operations now have an authenticated rolling-history path: GitHub Actions restores the
private OE archive, respects the same source interval and publication gates, uploads two encrypted
recovery generations, publishes only normalized feed heads, and deploys the validated Pages
artifact. The workstation remains a bootstrap/emergency fallback rather than the intended primary
collector once migration succeeds.

## Phase 4 — Expert / OTP Evidence + User-defined Intelligence Sources

Validate high-Elo / OTP / expert sources and ingestion policy.

Add:

- original source retention
- Korean translation
- opinion vs fact labeling
- quantitative support / contradiction

In parallel, add an allowlisted source-registry track for user-defined interests:

- official or supported API first,
- source-specific terms, robots, retention, and rate-limit policy metadata,
- permitted public-web adapters only,
- raw immutable snapshots separated from AI-derived translation, summary, and tags,
- optional bring-your-own AI API credentials stored through a secrets boundary and never logged,
- no login bypass, private-data collection, hidden-account identification, or silent scraping around restrictions.

Exit gate: demonstrate whether expert signals improve historical candidate ranking, and prove that
each enabled source has an explicit, current collection policy and provenance trail.

## Phase 5 — Player Familiarity / Test-cost Proxy

Research public-history features that can estimate relative familiarity without overstating stage readiness.

Exit gate: useful ranking or documented rejection if no robust signal exists.

## Phase 6 — Analysis Harness

Implement independent specialist passes, skeptic, judge, evidence board, and human analyst decisions.

Run A/B comparisons against single-agent and non-LLM baselines.

Exit gate: multi-agent path must justify added cost/latency or be simplified.

Current foundation: a provider-neutral human-vs-AI release evaluator now grades the same sealed
holdout with deterministic claim, evidence, boundary, critical-error, edit-burden, and completion-
time metrics. The public status is fail-closed and the UI keeps AI drafting locked until all gates
pass. Real paired analyst cases and the first provider-backed candidate run are still required.

## Phase 7 — Strategy Agent + Emergency Brief + Creator Mode

Natural-language querying over verified structured data.

Core examples:

- regional divergence this patch
- non-obvious jungle test candidates
- evidence for/against a candidate
- historical analogues
- 3-minute match-day brief

Creator Mode reuses the same evidence and evaluation core to produce analyst-reviewed content
packages: topic candidates, claims and counterclaims, data-card specifications, source lists,
long-form scripts, chapters, and short-form summaries. It is an Analyst Studio, not an unattended
content farm; publication remains a human decision and later misses become first-class
post-evaluation material.

Current foundation: deterministic, claim-locked topic briefs, an immutable Radar/Creator snapshot
feed, a deterministic three-minute Match-day Emergency Brief, and evidence-locked 16:9/9:16 visual
scene exports are implemented. Player Lens also includes a deterministic natural-language tendency
bot that answers from public match IDs, may cross-check only the selected own team's tab-local
practice rows, refuses personality/mental-state/hidden-account inference, and never uses private
practice for an opponent answer. It reports that its output is rule-based rather than AI-generated.
Its human-first evaluation track now produces a role-balanced 30-task deck from the current public
snapshot and exports only device-local, ungraded human selections. The blinded assembler supports
this player-specific task contract and rejects mixed task types or private fields.
The visual exporter uses experimental HTML-in-Canvas only as an optional enhancement and retains a
production fallback. Provider-backed drafting remains locked behind the 30-case paired-human release
gate and a server-side secrets boundary; multi-scene storyboards, long-form script review, and
post-outcome miss tracking remain future gates.

The T1-first product path also includes a normalized official-schedule Match-Day Control. It keeps
TBD participants unresolved, verifies whether the selected own team is actually in the same event,
and maintains separate readiness gates for the fixture, opponent identity, public draft sample,
player profile, and historical series linkage.

Exit gate: generated answers remain grounded and traceable.

## Phase 8 — Synthetic Private Team Demo

Create a clearly synthetic team dataset for:

- scrim results
- internal test notes
- player feedback
- candidate state transitions

Show how the same public engine becomes team-specific when an authorized private adapter is connected.

Exit gate: private data boundary and no-external-LLM mode demonstrated.

## Phase 9 — Professional Prototype

Required presentation package:

- deployed service
- clean GitHub repository
- benchmark report
- case studies
- strategy brief PDF
- 3–5 minute demo
- separate esports data/strategy resume entry

Current foundation: `/proof/` is a live submission surface that explains the staff problem, walks
through the reproducible T1 case flow, exposes production/source/benchmark/AI readiness separately,
and supplies a printable three-minute demonstration script. It deliberately calls the current
system a working real-data prototype until the Phase 3 benchmark matures. The remaining package is
the measured case-study result and final resume-specific wording, not another disconnected mockup.

Draft Lab now supplies the interactive submission demo: a T1-first standard 20-turn pick/ban board,
human-confirmed champion locks, three evidence-bounded options per turn, replay controls, and
snapshot-scoped JSON export. Hard Fearless series memory and staged opponent pick previews are now
implemented. Team/global evidence is separated, and device-local save/restore plus validated JSON
import preserves the fixed analysis inputs. Composition/counter knowledge and generative agent
output remain separate validation gates rather than being implied by the interface.

### Draft Lab execution priority (2026-09-12)

1. **Evidence correctness — implemented:** unique target-team evidence, separate global evidence,
   action-relevant roles, deterministic duplicate-row tie breaks, and fixed analysis snapshots.
2. **Reproducible sessions — implemented:** automatic local persistence, staged-choice restoration,
   validated file import, exact model-version checks, legal-turn replay and recalculated Fearless locks.
3. **Release — completed:** [PR #74](https://github.com/mosejong/pro-meta-intelligence/pull/74) merged;
   frontend and Python CI passed on the merged revision. [Pages deployment](https://github.com/mosejong/pro-meta-intelligence/actions/runs/34680850766)
   succeeded. The public `/draft/` page and its script returned HTTP 200, with the v2 model and session
   storage code present. Frontend validation covered 35 tests plus 2 Pages tests and lint.
4. **Prediction evaluation — pilot completed:** the production preview was evaluated against
   strictly earlier archived sources on 4 real first-set drafts / 28 immediate opponent-pick states.
   Top-3 recall was 10.7%, equal to the same-report team-frequency baseline; no superiority claim.
   [Protocol, results and reproduction](DRAFT_PREDICTION_BENCHMARK.md). Expand independent held-out
   matches before assessing improvements; multi-set Fearless remains unevaluated.
5. **Observed role/flex experiment — evaluated offline:**
   [PR #76](https://github.com/mosejong/pro-meta-intelligence/pull/76) adds role-assignment feasibility
   while retaining flex alternatives and unknown roles. On a new, non-overlapping 28-match /
   196-state holdout, top-three recall was 15.31% versus production's 11.73% and frequency's 9.18%.
   [Full results](DRAFT_ROLE_EXPERIMENT.md). All matches are patch 16.16; none are LCK, LPL or LEC.
   Keep production v2 as default while expanding cross-patch and target-league validation.
6. **Season-end audit — completed (2026-09-14):** the user reports this year's LCK season is
   finished. Do not make new LCK fixtures a prerequisite for progress. Auditing existing
   2026 LCK/T1 matches exposed the unsupported Red-first order. Corrected replay expands the
   previous 28-match cohort to 39 matches / 273 states, including five LCK matches; it overlaps
   the prior evaluation. LCK top-three hits tie at 4/35 for production and the role experiment.
   The separate all-season eligibility audit finds seven LCK matches and two exact-T1 matches;
   these are coverage counts, not the scored denominators. [Results](WORLDS_PREPARATION.md).
   Evaluate the frozen experiment on previously unscored matches only where genuinely earlier
   source captures exist. Then improve observed role/flex coverage and validate it on a separate
   historical partition. Matches without historical availability evidence can support role-data
   checks or an explicitly reconstructed retrospective study, not the existing point-in-time
   performance claim. Additional patches and future available competitions are supplementary;
   do not wait for another LCK season. Composition, counters and later-set Fearless evaluation
   still require maintained supporting evidence.
7. **Worlds preparation — implemented:** a dated official participant panel links confirmed
   opponents to T1 practice drafts while disclosing the source patch separately from the Worlds patch.
   The LCK eligibility audit exposed the old Blue-first restriction. First Selection now supports
   Red-first order throughout replay, previews, sessions and historical evaluation. Original pilot
   aggregates remain preserved; expanded results must disclose the changed order coverage.
   [Preparation scope and sources](WORLDS_PREPARATION.md). September 15 review confirms patch
   26.20 and First Selection from event ruleset v1.01. Opponent cards now distinguish role-specific
   observed champion coverage from top-five priorities without changing prediction scores.
   September 15 restriction audit: event rules promise a team-distributed restriction list, but
   no public champion list was verified. The panel explicitly identifies the unapplied list;
   common-rule verification remains pending because the official library returned 404.
   Synthetic five-set replay covers 100 actions, changing first pick/map side, cumulative locks,
   ordinary-ban reuse and staged restoration; this is behavior validation, not accuracy evidence.
   Role details now show observed champions, deduplicated evidence counts and source sections,
   with prior-set Fearless locks and remaining observed counts. Alias merging and input-order
   stability are verified; prediction ranking is unchanged. Qualifiers remain seven named teams;
   source backoff currently prevents new-patch evidence, so existing observations stay labeled.
   Next, recheck common Fearless rules and event restrictions when accessible, refresh confirmed qualifiers, and
   improve opponent evidence on the confirmed patch when available.

Validation note: full frontend type checking is now a release check alongside lint, application
tests and Pages tests. Runtime guards remain in place; no error suppression or broad type casts
were added to clear the previously deferred errors.

## Submission Rule

Do not submit because the UI looks finished.

Submit only when the repository can answer:

1. What problem does this reduce for a professional staff?
2. What evidence proves the ranking is useful?
3. Where does the system fail?
4. Why is each AI component necessary?
5. How is private team data protected?

## 자동 개발 작업 목록

2026-12-04 재활성화(사용자 지시: 롤 매니저 = 사업 우선순위 1, 실서비스 출시 목표, 기존 구현 최대 재사용).
전수 분석: Business-HQ `projects/lol-manager/ANALYSIS_2026-12-04.md`. 첫 출시 범위는 기존 결정 D1~D9(혼자 연습, GitHub Pages, 서버·추가 지출 0원) 그대로다.

운영 규칙
- 작업 브랜치 `dev/launch`(`pmi-launch` 클론). 로컬 커밋만 한다. 이 저장소는 외부에서 보이므로 Push·PR 갱신·main 반영·사이트 반영은 매번 사용자 승인 대상이다. 원본 폴더 `pro-meta-intelligence`는 수정하지 않는다.
- 새 의존성을 추가하지 않는다. 원천 수집 정책(24시간 요청 제한, 정책 만료 시 수집 차단)을 완화하지 않는다.
- 자동 검수 테스트는 `.venv/Scripts/python.exe -m pytest -q`. 웹(`web/`)을 바꾼 작업은 `npm --prefix web test`도 통과해야 하고, 그 결과를 기록한다.
- 기록은 `docs/DEVELOPMENT_LOG.md`에 새 항목으로 추가한다(파일의 기존 최신순 배치를 따르고, 기존 항목 덮어쓰기 금지). 측정하지 않은 값은 '미측정'으로 쓴다.

- [x] LM1 선택 의존성이 없는 로컬 환경의 테스트 정리: `zstandard`(선택 묶음 `hosted-ops`)가 없으면 `test_private_archive`(8)·`test_hosted_history_review`(1)·`test_private_snapshot_manifest`(1)가 ModuleNotFoundError로 실패한다(2026-12-04 실측 918 통과·10 실패). 해당 테스트만 `pytest.importorskip("zstandard")` 등으로 건너뛰게 하고, CI는 `.[dev,hosted-ops]`로 그대로 실행됨을 확인한다. 제품 코드는 바꾸지 않는다. (완료 2026-12-04, AIWS 자동 검수 통과)
- [x] LM2 원천 정책 재검토 만료 사전 경고: `config/source_registry.json`의 `policy_reviewed_at + review_interval_days`가 7일 안에 끝나면 운영 감시(`health.py` 검사 묶음)가 경고 항목과 만료 예정일을 남기게 한다. 만료 뒤 수집 차단(POLICY_BLOCKED)은 그대로 둔다. 실제 사례: 2026-12-03 만료로 일정 갱신 exit 5, OE 수집이 네트워크 요청 없이 실패. 테스트 포함. (의존: LM1) (완료 2026-12-04, AIWS 자동 검수 통과)
- [x] LM3 예약 실행 누락 구분 표시: 예약(OE 3시간·일정 8시간·감시 6시간)보다 실제 실행이 크게 적다(12-02~12-04 OE 2회, 감시 하루 1회). 운영 감시가 `collection-status.json`의 마지막 시도 시각으로 '예약 누락'을 원천 장애·정책 차단과 다른 사유 코드로 구분해 보여 주게 한다. 원천 요청 제한은 그대로. 테스트 포함. (의존: LM2) (완료 2026-12-04, AIWS 자동 검수 통과)
- [x] LM4 출시 점검 항목 자동 확인: 친구 방 진입이 '준비 중'으로 숨겨짐, Riot 고지문·출처 안내, 의견 링크 미설정 시 안내 문구, 자료 '오래됨' 정직 표시를 기존 `web/tests/rendered-html.test.mjs` 방식으로 확인한다. 이미 있는 단언은 재사용하고 중복하지 않는다. `npm --prefix web test` 통과. (완료 2026-12-04, AIWS 자동 검수 통과)
- [x] LM5 출시 전 전체 회귀 1회 기록: pytest 전체와 `npm --prefix web test` 결과(통과·실패·건너뜀 수, 소요 시간)를 DEVELOPMENT_LOG에 실측값으로 남긴다. 실패는 원인만 분류하고 고치지 않는다. (의존: LM1, LM4) (완료 2026-12-04, AIWS 자동 검수 통과)
- [x] LM25 새 브랜드 적용(서비스 이름·로고·파비콘·소개 문구) (2026-12-11 대표 적용 승인 — KIPRIS 문자 상표 확인 후. 범위: Business-HQ `projects/lol-manager/BANPIX_BRAND_PREP_2026-12-10.md`의 확정안 — A안 슬롯 마크(`brand/banpix_logo_v2`)·파비콘·브랜드 색(3장 표)·슬로건 '밴픽, 결과까지 미리 본다 / Draft it. See it play out.'. 검증: 라이트·다크 모드 가독성 확인, 화면·메타·manifest에 구 이름 'Pro Meta Intelligence' 잔존 검사(데이터 출처 고지·OE·Riot 고지문은 그대로). 작업 범위는 저장소 안 코드·자산 변경과 로컬 검증까지) — Pro Meta Intelligence 명칭 반려(2026-12-10) (2026-12-10 대표 결정: 브랜드명 Banpix(밴픽스) 확정, 상표 출원·도메인 구매 보류. 로고·색·슬로건·소개 문구 준비안 Business-HQ `projects/lol-manager/BANPIX_BRAND_PREP_2026-12-10.md` 최종 승인 후 적용) (완료 2026-12-11, AIWS 자동 검수 통과, 테스트 951 passed, 10 skipped in 285.63s 0:04:45)
  - LM25 범위 밖(대표 별도 승인 대상, 이 작업에서 하지 않음): 상표 출원, 도메인 구매, 공개 사이트 반영(배포), 외부 공개.
- [x] LM6 원천 정책 30일 재검토 갱신 (승인 필요: 사람이 원천 이용약관·정책을 직접 확인한 뒤 `policy_reviewed_at` 갱신 — 자동 갱신 금지) (2026-12-04 사용자 결정: Oracle's Elixir 약관 원문 확인 전까지 보류) (2026-12-07 대표 지시: 직접 확인할 원문 링크·조항 목록을 운영 세션이 제출) (2026-12-11 운영 세션: OE 공개 페이지 원문 수집 완료 — 별도 약관 페이지 없음, "intended for use by analysts, commentators, and fans"·6시간 주기·Riot 정책 준수·"불명확하면 운영자에게 문의"가 전부. 근거 `docs/SOURCE_POLICY_EVIDENCE_2026-12-07.md` 추가 수집 절. 남은 사람 단계는 OE 문의 메일 발송 승인 1건뿐) (완료 2026-12-12: OE 운영자가 무료·비상업 이용을 허락하는 회신을 보냄(근거: Business-HQ projects/lol-manager/OE_INQUIRY_DRAFT_2026-12-04.md '회신 수신' 절), 대표가 확인·완료 승인 → `source_registry.json` OE 항목 `policy_reviewed_at` 2026-12-12 갱신(다른 원천은 그대로), 대표 승인으로 OE 수집 일정(`hosted-oe-sync.yml` cron) 복구·관련 테스트 수정. 전체 테스트 951 passed, 10 skipped. 허락 범위는 무료·비상업 이용 — 유료화·광고 시 재확인 필요. 실제 재개는 이 변경이 main에 반영되고 GitHub 워크플로를 다시 켤 때(LM10 또는 별도 승인))
- [x] LM7 의견 폼 연결 (승인 필요: 사용자 Google Forms 생성·저장소 변수 `FEEDBACK_FORM_URL` 설정) (2026-12-04 사용자 승인, 질문안·연결 준비는 LM12) (2026-12-07 대표 승인: Google Forms 생성, 이메일·전화번호 등 불필요한 개인정보 문항 없음. 폼 만들기는 대표 계정 작업) (2026-12-10: 대표가 폼 생성·게시 완료, 비로그인 접근 확인(운영 세션 실측), 저장소 변수 `FEEDBACK_FORM_URL` 등록 완료 — 다음 Pages 배포 때 의견 버튼에 반영, 배포는 LM10 승인) (완료 2026-12-11 운영 세션 재검토: 폼·저장소 변수 등록 실측 확인(변수 2026-12-10 등록), `pages.yml`이 `VITE_FEEDBACK_FORM_URL`로 주입 — 남은 화면 반영은 LM10 배포 승인에 포함, 별도 승인 요청 없음)
- [x] LM27 밴된 챔피언 회색 표시를 기본으로(2026-12-17 대표 PC 시험 의견·승인 "ㅇㅇ"): 모의 밴픽 챔피언 목록의 '선택 가능한 챔피언만' 체크를 기본 꺼짐으로 바꿔, 밴·픽된 챔피언이 사라지지 않고 제자리에서 회색 'LOCK'으로 보이게 한다(목록이 당겨져 잘못 누르는 문제). 사용자가 켜면 지금처럼 숨긴다. 웹 테스트 추가. — 완료(1105168)
- [x] LM28 픽 즉시 AI 추천 라인 자동 배정(2026-12-17 대표 승인 "ㅇㅇ"): 픽이 확정되면 기존 포지션 추정 규칙으로 팀 5개 라인을 모두 채운다(겹치면 팀 전체로 가장 자연스러운 조합). 자동 배정 라인에는 작은 'AI 추천' 표시, 사용자가 바꾸면 표시를 없앤다. '미배정'·'픽 대기' 표시가 길게 남지 않게 하고, 시뮬레이션 준비 탭의 역할 10개에도 같은 배정이 이어져 다시 고르지 않아도 되게 한다. 웹 테스트 추가. (완료 2026-12-18, AIWS 자동 검수 통과, 테스트 951 passed, 10 skipped in 377.64s 0:06:17)
- [x] LM29 첫 화면 팀 선택 기본값을 커스텀으로(2026-12-17 대표 승인 "ㅇㅇ", 친구끼리 쓰기 편하게): 처음 열면 '블루 팀'·'레드 팀' 커스텀 팀으로 시작하고, 프로팀은 '프로팀 불러오기'로 고른다. 커스텀 팀일 때는 선수 기록이 없어 분석이 챔피언 위주라는 안내를 한 줄로 둔다. 웹 테스트 추가. — 완료(08d472e)
- [x] LM37 AIWS 자동 테스트에서 웹 묶음 300초 제한 초과 원인 조사(2026-12-18 운영 세션 등록, 반복 오류 근본 원인): LM27·LM29가 AIWS 테스트에서만 `test_web_suite_passes`가 300초 제한에 걸려 멈췄다(운영 세션 단독 실행은 175~196초). 파일별 실행 시간을 남기는 진단 출력을 러너에 추가하고, 느린 파일·종료되지 않는 프로세스·동시 부하 중 무엇인지 구분한다. 원인 확인 전에는 시간 제한(300초·900초)과 테스트 기준을 바꾸지 않는다. — 진단 도구 완료(운영 세션 수동 커밋, 원인 판정은 다음 AIWS 실행 로그로)
- [x] LM30 '연구 자료 · 검증 상태' 화면을 일반 사용자 메뉴에서 숨김(2026-12-17 대표 승인 "ㅇㅇ"): 위쪽 메뉴 링크와 `/proof` 진입을 일반 화면에서 빼고, 자료·문서 파일은 저장소에 그대로 둔다(제출·검토용). 웹 테스트 갱신. — 완료(운영 세션 수동 커밋)
- [x] LM38 웹 단위 테스트 묶음 실행 시간 단축(2026-12-18 운영 세션 등록, 반복 오류 근본 원인): LM30 단독 실행에서도 웹 묶음이 273.5초로 300초 제한까지 여유가 약 26초뿐이다. 가장 느린 `tests/rendered-html.test.mjs`(126.8초, 52개)를 중심으로 같은 빌드·서버 준비를 테스트마다 반복하는지 확인하고, 공용 준비 재사용이나 파일 분할로 시간을 줄인다. 단언 수·검증 내용은 줄이지 않고, 시간 제한(300초)은 바꾸지 않는다. 완료 기준: 운영 세션 단독 실행 기준 웹 묶음 200초 이하, 변경 전후 테스트 개수 동일. (완료 2026-12-18, AIWS 자동 검수 통과, 테스트 951 passed, 10 skipped in 323.31s 0:05:23)
- [x] LM31 쉬운 말 정리(2026-12-17 대표 승인 "ㅇㅇ"): 'JSON 내보내기', '모델 자원', '추상 오브젝트', '가정 실험', '시드' 같은 개발자 용어를 롤 사용자가 바로 아는 말로 바꾸거나 '고급' 접기 안으로 옮긴다. 지나치게 길고 조심스러운 안내문은 뜻(실제 경기 예측 아님)은 지키면서 한두 줄로 줄인다. 바꾼 문구 표를 DEVELOPMENT_LOG에 남긴다. 시즌 선택 목록에서 자료가 없는 연도(NOT_LOADED)는 '자료 미확보'로 보이지 말고 목록에서 뺀다(자료가 들어오면 자동 표시). (완료 2026-12-18, AIWS 자동 검수 통과, 테스트 951 passed, 10 skipped in 340.06s 0:05:40)
- [x] LM35 선수 로스터 검색(2026-12-17 대표 PC 시험 의견 "팀과 선수를 직접 찾기 힘들다"): 선수 로스터 화면에 팀·선수 이름 검색칸을 둔다(한글·영문, 대소문자 무시, 부분 일치, 결과 없을 때 안내). 기존 데이터만 쓰고 새 의존성 없음. 웹 테스트 추가. (완료 2026-12-19, Codex 교차 검수 4/4 통과. AIWS 테스트는 웹 묶음 300초 제한 초과로 미통과 — 2026-12-19 대표 결정 "예외 커밋 후 재개"로 운영 세션 수동 커밋. 근거: 운영 세션 단독 실행 3회 207·218·216초, 921개 중 919 통과·실패 0·건너뜀 2)
- [x] ~~LM39 AIWS 자동 테스트에서만 웹 묶음이 느려지는 원인 확인(2026-12-19 운영 세션 등록, 반복 오류 근본 원인): LM35가 AIWS 테스트 2/3·4/4에서 웹 묶음 300초 제한을 넘겨 멈췄다(pytest 전체 344~346초). 같은 코드의 운영 세션 단독 실행은 207초(보통 우선순위)·218초(Hub와 같은 BelowNormal 우선순위)·216초로 모두 실패 0이었다. 실행 우선순위와 pytest 병렬 설정은 원인이 아님을 확인했다. 확인할 것: ① AIWS 작업 결과에는 출력 끝 3000자만 남아 LM37 진단 출력(파일별 시간·동시 실행 수·CPU 사용률)이 보이지 않으므로, 요약 줄을 출력 맨 끝에 다시 찍는다. ② 단독 실행에서도 보이는 "could not create a temp directory (EACCES)" 때문에 파일별 진단이 꺼지는 원인. ③ AIWS 실행과 단독 실행의 차이(환경 변수·작업 폴더·같은 시간에 도는 다른 프로세스). 원인 확인 전에는 시간 제한(300초·900초)과 테스트 기준을 바꾸지 않는다. 완료 기준: 원인 판정 근거를 DEVELOPMENT_LOG에 남기고, 확인된 원인을 고친 뒤 AIWS 테스트에서 웹 묶음이 제한 안에 통과.~~ → (2026-12-19 진단 변경만 운영 세션 예외 커밋 — 대표 결정 "ㅇㅇ 커밋". Codex 교차 검수 3/3 통과, AIWS 테스트 3/3은 웹 묶음 300초 제한으로 미통과: 1 failed·957 passed·10 skipped in 358.41s. 원인은 미확인이라 LM39b로 이어감)
- [x] ~~LM39b AIWS 실행에서 테스트 파일별 CPU 사용량이 단독 실행보다 높은 원인 확인(LM39 이어서, 2026-12-19 운영 세션 등록, 반복 오류 근본 원인): LM39 진단 결과 AIWS 실행(작업 2071)은 300.6초에 제한으로 끝났고 파일 CPU 합계 1193.0초(117개 중 102개 완료, CPU 평균 60%)였다. 같은 날 운영 세션 단독 실행(BelowNormal 우선순위)은 207.8초·파일 CPU 합계 836.7초(115개 프로세스, 927개 중 925 통과·실패 0)였다. 같은 테스트 파일이 AIWS 아래에서 CPU를 약 1.6배 더 쓴다(대기 시간이 아니라 계산량 증가). 같은 시간에 다른 Hub 작업은 없었다. 확인할 것: ① AIWS 실행과 단독 실행에서 쓰이는 node·npm 실행 파일 경로와 버전, `NODE_OPTIONS` 등 node 관련 환경 변수 차이(값 중 비밀정보는 기록하지 않고 이름·있음/없음만) ② 작업 폴더·임시 폴더 위치 차이 ③ 같은 파일 하나를 두 환경에서 따로 돌린 CPU 시간 비교. 시간 제한(300초·900초)·테스트 기준·보안 검사 설정은 바꾸지 않는다. 완료 기준: 원인 판정 근거를 DEVELOPMENT_LOG에 남기고, 확인된 원인을 고친 뒤 AIWS 테스트에서 웹 묶음이 제한 안에 통과~~ → 2026-12-19 검수 FAIL 3회(대화 284, 남은 지적: 기준 실행 취소와 자식 종료 실패가 겹치면 종료 코드가 1이 아니라 130)로 분할 → LM39c·LM39d. 부분 작업은 git stash "LM39b 검수 FAIL 3회 부분 작업(대화 284 …)"과 Git이 무시하는 참고 폴더 `build/ref/lm39b-p1/`에 보존
- [x] ~~LM39c LM39b 진단 도구 마무리(LM39b 분할 1/2, 2026-12-19 운영 세션 등록): 부분 작업이 `build/ref/lm39b-p1/`에 있다(`web/scripts/run-unit-tests.mjs`, `web/scripts/test-timing.mjs`, `web/tests/test-timing.test.mjs`, 전체 변경 `lm39b-partial.diff`). git 없이 파일 읽기로 열어 제자리로 옮겨 쓰고, 참고 폴더는 고치지 않는다. 남은 수정: 기준 파일 단독 실행이 신호로 취소됐는데 자식 종료도 실패하면 종료 코드를 1로(지금은 130), 취소와 종료 실패를 함께 넣는 테스트 추가(종료 코드 1·종료 실패 요약·묶음 미시작 확인), 답변·문서의 종료 코드 설명 대조. 벤치 CPU는 원인 확정이 아니라 보조 지표로 둔다(검수 지적 반영 상태 유지). 시간 제한(300초·900초)·테스트 기준·보안 검사 설정은 바꾸지 않는다. 완료 기준: 진단 도구와 테스트가 검수 통과~~ → 2026-12-19 운영 세션 예외 커밋(대표 "알아서 ㄱㄱ"): Codex 교차 검수 PASS(대화 285), AIWS 테스트 1/3은 웹 묶음 300초 제한 초과로 1 failed·957 passed(356.8초), 같은 변경 운영 세션 단독 실행 958 passed·10 skipped(241.6초). 시간 제한·테스트 기준 변경 없음
- [x] ~~LM39d LM39c 진단 결과로 AIWS 실행 CPU 증가 원인 판정·수정(LM39b 분할 2/2, LM39c 이후, 2026-12-19 운영 세션 등록): LM39b 본문의 확인 항목 ①~③을 LM39c 진단 출력으로 확인한다. 시간 제한·테스트 기준·보안 검사 설정은 바꾸지 않는다. 완료 기준: 원인 판정 근거를 DEVELOPMENT_LOG에 남기고, 확인된 원인을 고친 뒤 AIWS 테스트에서 웹 묶음이 제한 안에 통과~~ → 2026-12-19 검수 FAIL 3회(대화 287, 2회차 PASS 뒤 3회차 문서 표현 FAIL: '완료 파일 100/117'은 관측된 프로세스 수, 벤치 결과만으로 원인을 양분하는 규칙은 근거 부족)로 분할 → LM39e. 부분 작업은 git stash "LM39d 검수 FAIL 3회 부분 작업(대화 287 …)"과 `build/ref/lm39d-p1/`에 보존. 원인 후보는 운영 세션이 직접 측정(DEVELOPMENT_LOG 2026-12-19 '전력 제한' 항목)
- [x] LM39e LM39d 부분 작업 마무리 — node 관련 변수 이름을 summary-hints 맨 앞에 출력(LM39d 분할, 2026-12-19 운영 세션 등록): 부분 작업이 `build/ref/lm39d-p1/`에 있다(`web/scripts/run-unit-tests.mjs`, `web/scripts/test-timing.mjs`, `web/tests/test-timing.test.mjs`, `docs/DEVELOPMENT_LOG.md`, 전체 변경 `lm39d-partial.diff`). git 없이 파일 읽기로 열어 코드·테스트만 제자리로 옮겨 쓰고(DEVELOPMENT_LOG는 지금 파일 끝에 새 항목으로 추가), 참고 폴더는 고치지 않는다. 남은 수정: 문서의 '완료 파일'을 '관측된 프로세스'로 정정하고 종료 마커 수와 구분, 벤치는 후보를 좁히는 보조 자료이며 원인 확정은 별도 확인이 필요하다고 기록, 변수 영향은 미검증이므로 배제하지 않음. CPU 증가 원인 판정·수정은 이 작업 범위가 아니다(운영 세션 측정 결과는 DEVELOPMENT_LOG 참고). 시간 제한·테스트 기준·보안 검사 설정은 바꾸지 않는다. 완료 기준: 이름 출력 코드·테스트가 검수 통과 (완료 2026-12-20, AIWS 자동 검수 통과, 테스트 958 passed, 10 skipped in 278.60s 0:04:38)
- [x] LM40 hosted-oe-sync 워크플로 실패 원인 조사(2026-12-19 운영 세션 등록, 읽기 조사): `.github/workflows/hosted-oe-sync.yml`이 2026-12-05~12-07에 실패했고 그 뒤로는 실행 기록이 없다(같은 시기 `schedule:` 줄을 주석 처리해 수동 실행만 남긴 기록이 `.handoff/CURRENT.md`에 있음). 확인할 것: ① 12-05~12-07 실행 로그의 실패 단계·오류 원문(인증정보·토큰 값은 기록하지 않음) ② 실패가 Google Drive 사용량 초과(2026-12-18·19 로컬 `fetch-oe --year 2025`가 'Quota exceeded' HTML을 받음)와 같은 원인인지 ③ 예약 실행이 멈춘 것이 의도된 주석 처리 때문인지. 워크플로를 다시 실행하거나 예약을 되살리지 않는다(데이터 수집 재개는 대표 승인 사항). 완료 기준: 원인 판정과 근거를 DEVELOPMENT_LOG에 남기고, 고칠 것이 있으면 별도 작업으로 등록 (완료 2026-12-20, AIWS 자동 검수 통과, 테스트 958 passed, 10 skipped in 274.35s 0:04:34)
- [x] LM40a hosted-oe-sync 실행 로그·워크플로 상태 확인(2026-12-20 LM40 후속 등록, 운영 세션, 읽기만): LM40은 실행 도구가 없어 로그를 보지 못하고 저장소 기록·코드로 판정했다(`docs/DEVELOPMENT_LOG.md` 2026-12-20 LM40 항목). `gh run list --workflow hosted-oe-sync.yml`·`gh run view <id> --log-failed`로 12-04~12-07 실행의 실패 단계·오류 줄(인증정보·토큰 값은 가림), `gh workflow list --all`로 현재 워크플로 상태를 읽는다. 이것으로 LM40 판정 ①(미확인)을 채우고, ②(quota 동일 여부 미확인, 정책 검토 만료 가설은 현재 코드와 부합)와 ③(12-10 `disabled_manually` 기록 있음, 최초 정지 시점·현재 상태 미확인)을 확정한다. 재실행·워크플로 켜기·예약 변경은 하지 않는다(수집 재개는 대표 승인). 완료 기준: 확인 결과와 LM40 판정과의 일치·불일치를 DEVELOPMENT_LOG에 기록 → 2026-12-20 완료(운영 세션 예외 처리: 개발 AI에 실행 도구가 없어 '지금 결정'으로 멈춤 → 추천안 A대로 운영 세션이 읽기 전용 `gh` 조회 후 DEVELOPMENT_LOG에 기록. ①실패 단계 확정·②미확인(진단 산출물 내려받기는 대표 승인 대상)·③disabled_manually 확정)
- [x] LM32 롤만 하는 사람 기준 화면 쉽게(2026-12-17 대표 지시 "컴퓨터 전원 버튼 누르고 롤만 하는 사람도 쉽게", 승인 "ㅇㅇ"): 주요 흐름(팀 고르기 → 밴픽 → 결과 보기)이 첫눈에 보이게 단계 표시와 큰 다음 버튼을 두고, 자주 안 쓰는 기능(가정값 공유·입력 원본·A/B 세부)은 '고급'으로 접는다. 먼저 화면별 문제 목록(눈에 안 띄는 기능·헷갈리는 말)을 `docs/EASY_UX_AUDIT_2026-12-17.md`에 쓰고 상위 항목부터 고친다. 웹 테스트 추가. (의존: LM27, LM28, LM29, LM30, LM31, LM35) (완료 2026-12-20, AIWS 자동 검수 통과, 테스트 958 passed, 10 skipped in 346.45s 0:05:46)
- [x] LM33 미니맵 시뮬레이션 V1 [1/2: 엔진] (2026-12-17 대표 승인 "ㅇㅇ", "어느 챔피언이 어디서 어떻게 교전했는지"): 지금 팀 단위 계산을 챔피언별 위치(탑·미드·바텀·정글·드래곤·바론 구역)와 사건(교전 참가 챔피언·결과·시각) 기록으로 확장한다. 같은 입력·같은 시드면 같은 기록(재현성 테스트). 실제 경기 예측이 아니라는 원칙 유지. 새 의존성 없음. (완료 2026-12-20, AIWS 자동 검수 통과, 테스트 958 passed, 10 skipped in 281.72s 0:04:41)
- [x] LM34 미니맵 시뮬레이션 V1 [2/2: 화면] (2026-12-17 대표 승인 "ㅇㅇ"): LM33 기록을 소환사의 협곡 미니맵 위에 재생한다(챔피언 아이콘 위치, 교전 지점 표시, 시간 막대와 연동, 사건 클릭 시 참가 챔피언). 미니맵 그림은 챔피언 아이콘과 같은 Data Dragon 주소에서 불러오고 저장소에 넣지 않는다(근거: 운영 세션이 착수 전 Riot 정책·Data Dragon 파일 확인 후 DECISIONS 기록). Canvas 2D만 사용. 웹 테스트 추가. (의존: LM33) (완료 2026-12-20, AIWS 자동 검수 통과, 테스트 958 passed, 10 skipped in 273.34s 0:04:33)
- [x] ~~LM36 다크모드 색 통일(2026-12-17 대표 PC 시험 의견 "다크모드인데 하얀색으로 잘 안 보여"): 어두운 화면에서 흰 배경·흰 버튼이 튀는 곳을 모두 찾아 어두운 색으로 맞춘다(상세 분석 상단 버튼 막대, '검증 경계' 옆 흰 버튼, 홈 소개 아래 흰 영역, 첫 로딩 밝은 배경 포함). 글자·배경 대비 WCAG AA(4.5:1) 검사와 PC·모바일 캡처 비교 E2E를 추가한다. 기능·문구는 바꾸지 않는다.~~ → 2026-12-20 검수 FAIL 3회(대화 294: CSS 수정은 반영, 남은 지적은 대비 검사 도구 — 문자열 아닌 입력 처리 단언 불일치, 캡처 비교가 양쪽을 각자 검사만 함, 그림 위 글자를 영역 중앙값으로 계산·제외)로 분할 → LM36a·LM36b. 부분 작업은 git stash "LM36 검수 FAIL 3회 부분 작업(대화 294 …)"과 `build/ref/lm36-p1/`에 보존
- [x] LM36a 다크모드 색 수정 + 색 대비 단위 검사(LM36 분할 1/2, 2026-12-20 운영 세션 등록): 부분 작업이 `build/ref/lm36-p1/`에 있다(전체 변경 `lm36-partial.diff`). git 없이 파일 읽기로 열어 필요한 것만 제자리로 옮겨 쓰고(DEVELOPMENT_LOG는 지금 파일 끝에 새 항목으로 추가), 참고 폴더는 고치지 않는다. 범위: `web/app/draft-studio.css`·`web/app/globals.css`의 어두운 색 수정(상세 분석 상단 버튼 막대, '검증 경계' 옆 버튼, 홈 소개 아래 영역, 첫 로딩 배경)과 `web/tests/color-contrast.mjs`·`web/tests/dark-contrast.test.mjs`(CSS에 선언된 글자·배경 색 쌍의 WCAG AA 4.5:1 검사, `web/package.json` test 목록에 추가). 검수 지적 반영: 도우미 함수가 문자열이 아닌 입력에 실제로 무엇을 돌려주는지와 테스트 단언을 일치시킨다. 캡처·E2E는 LM36b. 기능·문구·대비 기준(4.5:1)은 바꾸지 않는다. 완료 기준: 색 수정과 단위 검사가 검수 통과
- [x] ~~LM36b 다크모드 PC·모바일 화면 대비 E2E(LM36 분할 2/2, 2026-12-20 운영 세션 등록) (의존: LM36a): 부분 작업이 `build/ref/lm36-p1/`에 있다(전체 변경 `lm36-partial.diff`). git 없이 파일 읽기로 열어 필요한 것만 제자리로 옮겨 쓰고(DEVELOPMENT_LOG는 지금 파일 끝에 새 항목으로 추가), 참고 폴더는 고치지 않는다. (`web/tests/e2e/dark-mode-contrast.spec.mjs` 참고). PC·모바일 화면에서 LM36의 네 영역을 브라우저가 계산한 글자색·배경색(`getComputedStyle`)으로 4.5:1 검사하고, 같은 영역이 PC·모바일에서 같은 판정인지 비교한다. 그림 위 글자처럼 배경색을 계산할 수 없는 곳은 통과로 세지 않고 '측정 불가'로 따로 표시하며 해당 캡처를 대표 확인 목록에 남긴다. 대비 기준은 바꾸지 않는다. 완료 기준: E2E와 측정 불가 목록이 검수 통과~~ → 2026-12-20 검수 FAIL 3회(대화 296: 회차마다 지적 범위가 좁아짐 — 한 점 검사→세 점 검사→1px 이하 겹침 제외·의사 요소 범위)로 분할 → LM36c. 부분 작업은 git stash "LM36b 검수 FAIL 3회 부분 작업(대화 296 …)"과 `build/ref/lm36b-p1/`에 보존
- [x] ~~LM36c LM36b 부분 작업 마무리 — 다크모드 PC·모바일 대비 E2E(LM36b 분할, 2026-12-20 운영 세션 등록): 부분 작업이 `build/ref/lm36b-p1/`에 있다(`web/tests/e2e/dark-contrast-sampler.mjs`, `web/tests/e2e/dark-mode-contrast-sampler.spec.mjs`, `web/tests/e2e/dark-mode-contrast.spec.mjs`, `web/tests/color-contrast.mjs`, `web/tests/dark-contrast.test.mjs`, 전체 변경 `lm36b-partial.diff`). git 없이 파일 읽기로 열어 제자리로 옮겨 쓰고(DEVELOPMENT_LOG는 지금 파일 끝에 새 항목으로 추가), 참고 폴더는 고치지 않는다. 남은 수정(3회차 검수 지적): ① 글자 줄 사각형과 그림·겹침 요소 사각형의 교차는 너비·높이가 모두 0보다 크면 측정 불가로 분류(1px 허용 오차 제거), ② 의사 요소(`::before`·`::after`)의 그려지는 범위를 확정할 수 없으면 측정 불가로 분류, ③ 정확히 1px·1px 미만 교차와 담는 상자 밖으로 나온 의사 요소 그림의 회귀 테스트 추가, ④ 문서의 '일부라도 겹치면 측정 불가' 설명과 구현 일치. 대비 기준 4.5:1과 '측정 불가는 통과로 세지 않음'은 바꾸지 않는다. 완료 기준: E2E와 회귀 테스트가 검수 통과~~ → 2026-12-20 검수 FAIL 3회(대화 297: 의사 요소 범위를 기하 계산으로 입증하는 방식이 회차마다 새 반례 — 명시 크기·최소 크기 넘침 → 반올림·조상 확대 → 의사 요소 자체 zoom·float 왼쪽 넘침)로 분할 → LM36d(방식 변경). 부분 작업은 git stash "LM36c 검수 FAIL 3회 부분 작업(대화 297 …)"과 `build/ref/lm36c-p1/`에 보존
- [x] LM36d 다크모드 대비 E2E 마무리 — 배경 균일성 화면 검사로 방식 변경(LM36c 분할, 2026-12-20 운영 세션 등록): 부분 작업이 `build/ref/lm36c-p1/`에 있다(`web/tests/e2e/dark-contrast-sampler.mjs`, `web/tests/e2e/dark-mode-contrast-sampler.spec.mjs`, `web/tests/e2e/dark-mode-contrast.spec.mjs`, `web/tests/color-contrast.mjs`, `web/tests/dark-contrast.test.mjs`, 전체 변경 `lm36c-partial.diff`). git 없이 파일 읽기로 열어 제자리로 옮겨 쓰고(DEVELOPMENT_LOG는 지금 파일 끝에 새 항목으로 추가), 참고 폴더는 고치지 않는다. 원인: 의사 요소(`::before`·`::after`)·겹침 그림의 그려지는 범위를 크기·inset·반올림·transform·zoom·float로 계산해 입증하는 방식은 CSS 경우의 수가 끝이 없어 검수마다 새 반례가 나온다. 변경: ① 계산된 배경 색으로 대비를 판정한 각 글자 요소마다, 그 요소의 글자만 숨긴 상태(글자색 transparent·text-shadow 없음)에서 글자 줄 사각형 영역을 화면 캡처하고, 캡처한 모든 픽셀이 계산한 실제 배경 색과 같을 때만 대비 판정을 쓴다. 한 픽셀이라도 다르면 `background-not-uniform` 측정 불가로 분류한다(허용 오차를 두지 않는다; 다만 색 공간 변환 반올림 때문에 채널당 1 이하 차이만 같다고 본다면 그 근거를 테스트로 보인다). ② 의사 요소 범위를 기하 계산으로 입증하는 코드(inset·크기·반올림·zoom·float 분기)는 지우고 ①로 대신한다. 기존 그림·겹침 요소 교차 검사는 그대로 둬도 된다. ③ 대화 297 검수 반례(명시 크기·최소 크기로 넘친 의사 요소, 소수 크기 반올림, 조상 scale, 의사 요소 자체 zoom, float 왼쪽 넘침, 0.5px 겹침)를 회귀 테스트로 넣고 모두 측정 불가가 되는지 확인한다. ④ 문서 설명을 구현과 일치시킨다. 대비 기준 4.5:1과 '측정 불가는 통과로 세지 않음'은 바꾸지 않는다. 완료 기준: E2E와 회귀 테스트가 검수 통과 (완료 2026-12-20, AIWS 자동 검수 통과, 테스트 958 passed, 10 skipped in 275.24s 0:04:35)
- [x] ~~LM41a 다크모드 대비 E2E 실제 실행 실패 수정(2026-12-20 운영 세션 등록, LM36d 후속): `dark-mode-contrast-sampler.spec.mjs` 5건(111·123·329·402·507행: "pass" 기대에 "unmeasurable", 값 null, scaled 결과 차이, CHANNEL_TOLERANCE 결과 차이, 실패 캡처 예외 문구 불일치)과 `dark-mode-contrast.spec.mjs:32`("route.continue: Route is already handled!")이 실제 브라우저에서 실패(데스크톱 프로젝트). 실측 근거: 2026-12-20 운영 세션 전체 E2E 실제 실행(`npm run test:e2e`, PC 1440·모바일 폭 390, 108분) 결과 389 통과·35 실패·20 건너뜀. 로그 `build/e2e-20261220/run.log`, 실패별 `build/e2e-20261220/test-results/<이름>/error-context.md`(화면 구조)·PNG. 개발 AI는 명령 실행이 없으므로 로그·error-context·코드를 읽고 원인을 **앱 결함 / 테스트가 낡음** 중 하나로 근거와 함께 판정한 뒤 고친다(기대값을 현재 화면에 맞춰 바꾸는 것은 낡음 판정 근거가 있을 때만, 근거 없이 통과용으로 바꾸지 않는다). 운영 세션이 커밋 뒤 해당 E2E 파일을 실제로 다시 돌려 확인한다(완료 기준에 포함). 측정 불가 목록과 캡처를 `docs/captures/` 아래 새 폴더로 남겨 대표가 직접 확인할 수 있게 한다(2026-12-20 대표 결정 8)~~ → 2026-12-20 검수 FAIL 3회(대화 302: 1회차 기존 파일 교체·여러 파일 기록 일관성·scaled 원인 단정, 2회차 기록 경로 링크·정션·완료 표시 원자성, 3회차는 루트 **상위** 경로 정션 검사 누락만 남음)로 분할 → LM41a2. 부분 작업은 git stash "LM41a 검수 FAIL 3회 부분 작업(대화 302 …)"과 `build/ref/lm41a-p1/`에 보존
- [x] ~~LM41a2 LM41a 부분 작업 마무리 — 캡처 기록 경로 상위 정션 검사(LM41a 분할, 2026-12-20 운영 세션 등록): 부분 작업이 `build/ref/lm41a-p1/`에 있다(`web/tests/e2e/capture-record.mjs`, `dark-mode-contrast-sampler.spec.mjs`, `dark-mode-contrast.spec.mjs`, `docs/captures/2026-12-20-dark-mode-contrast/README.md`, 문서, `.handoff/CURRENT.md`, 전체 변경 `lm41a-partial.diff`). git 없이 파일 읽기로 열어 제자리로 옮기고, 참고 폴더는 고치지 않는다. 남은 수정(3회차 검수 지적)만 한다: `capture-record.mjs`가 기록 루트 자체만 `lstat`하고 `realpath(root)`를 받아들이는 문제 — 프로젝트 안 신뢰 기준점부터 `docs/captures`까지 각 경로 구성 요소를 검사해 링크·정션이면 `realpath`로 따라가기 전에 거부, 테스트 출력 폴더 안 `정션/일반폴더` 구조에서 일반폴더를 루트로 줘도 `RecordPathError`가 나고 대상에 파일이 생기지 않는 회귀 테스트 추가, DEVLOG·인계 문서의 보장 범위를 코드와 맞춤. 범위를 넓히지 않는다. 실측 근거·판정 원칙은 LM41a와 같다(운영 세션이 커밋 뒤 다크모드 E2E 2개 파일을 실제로 다시 돌려 확인, 대표 결정 8 캡처 생성 확인 포함)~~ → 2026-12-21 검수 FAIL 4회(대화 308: 1~3회차 상위 경로 정션 검사·기록 일관성, 4회차는 코드가 아니라 문서·결정 요청 근거 부족만 남음 — 부분 CPU 누계를 완료 시간처럼 해석, 중단 파일 상태 구분 부정확, B안 해결 보장 단정, 기존 설정 재실행을 필수 결정으로 묶음)로 분할 → LM41a3. 부분 작업은 git stash "LM41a2 검수 FAIL 4회 부분 작업(대화 308, 2026-12-21)"과 `build/ref/lm41a2-p1/`에 보존
- [x] LM41a3 LM41a2 부분 작업 마무리 — 시간 초과 분석 문서 정정(LM41a2 분할, 2026-12-21 운영 세션 등록): 부분 작업이 `build/ref/lm41a2-p1/`에 있다(`web/tests/e2e/capture-record.mjs`, `dark-mode-contrast-sampler.spec.mjs`, `dark-mode-contrast.spec.mjs`, `docs/captures/2026-12-20-dark-mode-contrast/README.md`, `docs/DEVLOG.md`, `docs/DEVELOPMENT_LOG.md`, `.handoff/CURRENT.md`, 추적 파일 변경 `lm41a2-partial.diff`). git 없이 파일 읽기로 열어 제자리로 옮기고, 참고 폴더는 고치지 않는다. 코드(`recordRun` 상위 경로 검사·회귀 테스트)는 4회차 검수에서 맞는 점으로 확인됐으니 바꾸지 않는다. 남은 수정(4회차 검수 지적)만 한다: ① 세 문서의 웹 묶음 CPU 계산 해석을 "부분 CPU 누계(file-cpu-coverage=partial)이며 완료 시간 추정 불가"로 정정 ② 중단 상태를 test-running·unknown·관측 안 됨으로 구분하고 특정 테스트 원인을 배제하는 표현 철회 ③ 제한 시간·동시 실행 수 변경이 근본 해결이라는 단정 삭제, 기존 설정 재실행을 필수 결정으로 묶지 않음(설정 변경·실패 상태 커밋은 실행하지 않은 별도 제안으로만). 참고 사실(운영 세션 실측): 2026-12-17부터 남아 있던 개발 서버(vinext dev, node)가 2026-12-21 대표 승인으로 종료됐고, 종료 뒤 웹 묶음 단독 실행 250.1초 통과(1회 측정, 원인 확정 아님). 범위를 넓히지 않는다. 실측 근거·판정 원칙은 LM41a와 같다(운영 세션이 커밋 뒤 다크모드 E2E 2개 파일을 실제로 다시 돌려 확인, 대표 결정 8 캡처 생성 확인 포함) (완료 2026-12-21, AIWS 자동 검수 통과, 테스트 958 passed, 10 skipped in 316.86s 0:05:16)
- [x] LM41b 역할 배정 기대값 불일치 E2E 수정(2026-12-20 운영 세션 등록): 기준 A 고정 직후 `data-baseline-roles`가 "none" 대신 "recorded"(`ab-player-evidence.spec.mjs:87`), 시뮬레이션 준비 역할 선택이 "" 대신 챔피언 이름(`draft-result-simulation-link-review.spec.mjs:36` 2건), 빠진 역할로 초점 이동 실패(`observation-continue.spec.mjs:57·127`), 로스터 역할 기록이 null이 아님(`roster-workshop.spec.mjs:148`), 기준선 입력 차이(`experiment-baseline-inputs-review.spec.mjs:44`) — PC·모바일 폭 모두 실패. 공통 원인 후보(미확인): 역할 자동 배정이 생기면서 "역할 없음" 전제가 바뀜. 실측 근거: 2026-12-20 운영 세션 전체 E2E 실제 실행(`npm run test:e2e`, PC 1440·모바일 폭 390, 108분) 결과 389 통과·35 실패·20 건너뜀. 로그 `build/e2e-20261220/run.log`, 실패별 `build/e2e-20261220/test-results/<이름>/error-context.md`(화면 구조)·PNG. 개발 AI는 명령 실행이 없으므로 로그·error-context·코드를 읽고 원인을 **앱 결함 / 테스트가 낡음** 중 하나로 근거와 함께 판정한 뒤 고친다(기대값을 현재 화면에 맞춰 바꾸는 것은 낡음 판정 근거가 있을 때만, 근거 없이 통과용으로 바꾸지 않는다). 운영 세션이 커밋 뒤 해당 E2E 파일을 실제로 다시 돌려 확인한다(완료 기준에 포함) (완료 2026-12-21, AIWS 자동 검수 통과, 테스트 958 passed, 10 skipped in 307.86s 0:05:07)
- [x] LM41c 드래프트 방 E2E 실패 수정(2026-12-20 운영 세션 등록): `draft-room.spec.mjs` 45·149·184·195·207·231행이 PC·모바일 폭 모두 시간 초과 — "현재 밴픽으로 방 만들기" 버튼을 찾지 못함(Pages 빌드 미리보기 4190 기준). 방 기능이 이 빌드에서 꺼진 것이 의도인지(그러면 테스트 대상·설정 정리), 화면 결함인지 판정. 외부 방 서버를 새로 띄우거나 외부 서비스에 연결하지 않는다. 실측 근거: 2026-12-20 운영 세션 전체 E2E 실제 실행(`npm run test:e2e`, PC 1440·모바일 폭 390, 108분) 결과 389 통과·35 실패·20 건너뜀. 로그 `build/e2e-20261220/run.log`, 실패별 `build/e2e-20261220/test-results/<이름>/error-context.md`(화면 구조)·PNG. 개발 AI는 명령 실행이 없으므로 로그·error-context·코드를 읽고 원인을 **앱 결함 / 테스트가 낡음** 중 하나로 근거와 함께 판정한 뒤 고친다(기대값을 현재 화면에 맞춰 바꾸는 것은 낡음 판정 근거가 있을 때만, 근거 없이 통과용으로 바꾸지 않는다). 운영 세션이 커밋 뒤 해당 E2E 파일을 실제로 다시 돌려 확인한다(완료 기준에 포함) (완료 2026-12-21, AIWS 자동 검수 통과, 테스트 958 passed, 10 skipped in 295.98s 0:04:55)
- [x] ~~LM41d 클럽 동시 저장·공개 자료 안정성 E2E 수정(2026-12-20 운영 세션 등록): `guest-club.spec.mjs:155` 두 탭 동시 저장 뒤 클럽 2개 기대에 1개(데스크톱), `publication-reliability.spec.mjs:34` 느린 부속 파일 상황에서 7 이상 기대에 5(PC·모바일 폭). 데이터 손실 가능성이 있는 앞의 것은 앱 결함 여부를 먼저 본다. 실측 근거: 2026-12-20 운영 세션 전체 E2E 실제 실행(`npm run test:e2e`, PC 1440·모바일 폭 390, 108분) 결과 389 통과·35 실패·20 건너뜀. 로그 `build/e2e-20261220/run.log`, 실패별 `build/e2e-20261220/test-results/<이름>/error-context.md`(화면 구조)·PNG. 개발 AI는 명령 실행이 없으므로 로그·error-context·코드를 읽고 원인을 **앱 결함 / 테스트가 낡음** 중 하나로 근거와 함께 판정한 뒤 고친다(기대값을 현재 화면에 맞춰 바꾸는 것은 낡음 판정 근거가 있을 때만, 근거 없이 통과용으로 바꾸지 않는다). 운영 세션이 커밋 뒤 해당 E2E 파일을 실제로 다시 돌려 확인한다(완료 기준에 포함)~~ — 2026-12-21 검수 FAIL 4회(대화 311)로 분할 → LM41d2
- [x] LM41d2 LM41d 부분 작업 마무리 — 클럽 동시 저장의 남은 의도 처리(LM41d 분할, 2026-12-21 운영 세션 등록): 부분 작업이 `build/ref/lm41d-p1/`(`lm41d-partial.diff`·변경 파일 8개)에 있다. 이것을 출발점으로 다시 적용한다. 검수 1~4회차에서 인정된 부분(공개 자료 테스트의 일정 스위치 반영, 3초 뒤 불일치 시 저장 거부, 손상 기록 내용 검사, 쓰기 직전 재비교, 실제 IndexedDB 중단 주입, 두 탭 진단)은 유지한다. 남은 지적 하나만 고친다: IndexedDB에 남은 의도(`next`)가 있는데 탭에는 `raw`가 보이면, 공유 기록을 확정하거나 후속 저장을 계속하지 말고 저장을 보류한다(편집된 목록과 남은 의도 모두 보존). `web/tests/guest-club.test.mjs`의 `stale tab` 분기는 저장 거부·편집 목록 보존·기록 보존을 단언하도록 바꾼다. 코드·문서의 "어떤 검사로도 막을 수 없다" 표현은 "현재 구현에서 자동 판별 불가하므로 보류"로 정정한다. 운영 세션이 커밋 뒤 `guest-club.spec.mjs`·`publication-reliability.spec.mjs`를 실제로 다시 돌려 확인한다(완료 기준에 포함) (완료 2026-12-21, AIWS 자동 검수 통과, 테스트 958 passed, 10 skipped in 317.23s 0:05:17)
- [x] LM41e E2E 실행이 추적 캡처를 덮어쓰는 문제 정리(2026-12-20 운영 세션 등록): 전체 E2E 실행이 `docs/captures/` 아래 추적 PNG 46개를 다시 써서 작업 트리를 더럽혔다(목록 `build/e2e-20261220/rewritten-captures.txt`, 운영 세션이 새 파일을 `build/e2e-20261220/captures-new/`로 옮기고 원래대로 되돌림). 기본 실행은 Git 무시 폴더에 쓰고, 기록용 캡처 갱신은 명시 옵션일 때만 하도록 바꾼다. 기존 캡처 파일은 지우지 않는다 (완료 2026-12-21, AIWS 자동 검수 통과, 테스트 958 passed, 10 skipped in 295.97s 0:04:55)
- [x] LM41f 다크모드 대비 E2E의 PC·모바일 판정 불일치 정리(2026-12-21 운영 세션 등록): LM41a3·LM41d2 커밋 뒤 운영 세션 실제 실행(`dark-mode-contrast.spec.mjs`·`dark-mode-contrast-sampler.spec.mjs`·`guest-club.spec.mjs`·`publication-reliability.spec.mjs`, 49개 통과·1개 실패·28개 건너뜀, 2.1분, 로그 `build/e2e-20261221b/run.log`)에서 `dark-mode-contrast.spec.mjs:52` [desktop] 하나만 실패했다. 대비 4.5:1 미달 항목은 없고, `compareViewVerdicts` 단언에서 PC는 통과·모바일은 측정 불가로 판정이 갈렸다: `boundary` 영역 안내 문단(p, 첫 줄 '이 에이전트는 …'), `details-nav` 영역 전체와 그 안의 '모의 밴픽으로' 버튼. 모바일 측정 불가 캡처는 `build/e2e-20261221b/test-results/dark-mode-contrast-LM36b-d-8d279-me-verdict-on-PC-and-mobile-desktop/`에 있다(눈으로 본 '모의 밴픽으로' 캡처는 둥근 테두리 안 글자로 보이며, 원인은 미확인). 12-20 실행의 같은 테스트 실패는 route 순서 오류(LM41a에서 고침)라 이 판정 불일치는 이번에 처음 드러났다. 할 일: 모바일에서 측정 불가가 되는 이유(배경 상자 균일성·테두리·줄 사각형 위치 등)를 캡처·샘플러 기록으로 확인하고, 앱 결함이면 앱을, 샘플러·테스트 문제면 그것을 고친다. 기대값을 낮추거나 PC·모바일 비교 단언을 빼지 않는다. 대표 결정 8(측정 불가 캡처는 `PMI_RECORD_CAPTURES=1`일 때만 기록 폴더에 씀)은 유지. 운영 세션이 커밋 뒤 다크모드 E2E 2개 파일을 실제로 다시 돌려 확인한다 (완료 2026-12-21, AIWS 자동 검수 통과, 테스트 958 passed, 10 skipped in 312.25s 0:05:12)
- [x] LM41g LM41f 새 시험의 시간 의존 실패 정리(2026-12-21 운영 세션 등록): LM41f 커밋(19ff3cb) 뒤 운영 세션이 다크모드 E2E 2개 파일을 실제로 돌렸다(30개 통과·1개 실패·31개 건너뜀, 35.6초, 로그 `build/e2e-20261221c/run.log`). 원래 실패하던 `dark-mode-contrast.spec.mjs:52`(PC·모바일 판정 비교)는 이번에 통과했다. 대신 새 시험 `dark-mode-contrast-sampler.spec.mjs:853` [desktop]의 사전 확인 `smoothGuard`가 실패했다: 부드러운 스크롤이 도는 중에 `scrollTo({top: 0, behavior: "instant"})` 뒤 두 프레임을 기다린 `scrollY`가 0이 아니라 28이었다(850행). 같은 LM41f 시험 3개만 desktop에서 3번씩 다시 돌리면 9개 모두 통과(8.6초)해서, 여러 시험이 함께 돌 때만 나는 시간 의존 실패로 본다(추정). 할 일: 진행 중인 부드러운 스크롤을 멈추고 맨 위로 돌아왔는지를 프레임 수에 기대지 않고 확인하도록 사전 확인을 고친다(예: 끝날 때까지 기다린 뒤 순간 이동하고 위치가 0으로 유지되는지 확인). 샘플러 쪽 판정(순간 스크롤·캡처 뒤 위치 재확인)과 시험의 기대 판정은 바꾸지 않는다. 그리고 실제 샘플러가 부드러운 스크롤 도중에 측정을 시작하는 경우가 없는지(샘플러의 스크롤은 모두 순간 이동인지) 코드로 다시 확인해 기록한다. 운영 세션이 커밋 뒤 다크모드 E2E 2개 파일을 실제로 다시 돌려 확인한다 (완료 2026-12-21, AIWS 자동 검수 통과, 테스트 958 passed, 10 skipped in 318.90s 0:05:18)
- [ ] LM8 사람·실기기 수용검사 (승인 필요: 사용자 — 참가자 1~2명, 실제 휴대폰 1대 이상, `SOLO_RELEASE_JOURNEY_ACCEPTANCE_2026-12-01.md` 절차) (2026-12-04 사용자 승인, 체크리스트는 LM13) (2026-12-07 대표 지시: 자동 검증 실패 12건 환경 원인 재현, 실기기 확인 항목 분리 — 운영 세션) (2026-12-16 대표 진행 방식 결정: ① 운영 세션이 최신 빌드로 PC 과제 1~6을 먼저 직접 시험·기록(AI 시험 — 사람 평가로 세지 않음) ② 2026-12-17 대표가 운영 세션의 PC 시험을 지켜본 뒤 직접 PC 수행 ③ 대표 휴대폰으로 과제 1·3 확인(같은 와이파이, 임시 로컬 서버). 막힌 곳·헷갈린 말·걸린 시간은 운영 세션이 기록)
- [ ] LM9 PR #179 친구 방 PID 경로 충돌 마무리 (승인 필요: 외부에 보이는 PR 갱신. 출시 비차단)
- [x] LM34a 미니맵 지도 그림 켜기(2026-12-20 대표 승인 "ㅇㅇ", 결정 ⑥ 후속): Riot 개발자 포털 제품 등록 Approved(2026-12-20, Personal, Banpix)로 Legal Jibber Jabber의 '유효 API 키' 조건이 충족됐다고 보고(운영 세션 판단, 법률 자문 아님) `web/app/champion-assets.ts`의 `MINIMAP_MAP_PICTURE_APPROVED`를 true로 바꾼다. 그림은 지금처럼 Data Dragon 주소에서만 불러오고 저장소에 넣지 않는다. 불러오기 실패 시 단순 지도 대체는 유지한다. '사용 확인 전이라 단순 지도로 표시' 안내는 그림이 있을 때 나오지 않게 한다. 테스트: `experiment-event-log.test.mjs:284` 기대값을 true로, 그림 주소가 Data Dragon 같은 버전 `img/map/map11.png`인지, 실패 시 대체 지도가 그려지는지. API 키는 쓰지 않는다. (의존: LM34) (완료 2026-12-21, AIWS 자동 검수 통과, 테스트 958 passed, 10 skipped in 300.27s 0:05:00)
- [ ] LM10 첫 출시 반영 (승인 필요: `dev/launch` Push·main 반영·Pages 반영) (의존: LM5, LM6, LM7, LM8, LM19, LM20a, LM20b, LM22, LM23, LM24, LM26, LM27, LM28, LM29, LM30, LM31, LM32, LM33, LM34, LM35, LM36, LM41a3, LM41b, LM41c, LM41d2, LM41f, LM41g, LM34a)
- [x] LM11 웹 테스트를 자동 검수 테스트에 포함(2026-12-04 사용자 결정): 자동 검수 명령은 셸 연결을 쓸 수 없으므로 `tests/test_web_suite.py`가 `npm --prefix web test`를 하위 프로세스로 실행하고 실패하면 출력 끝부분을 보여 주며 실패하게 한다. `web/node_modules`가 없거나 환경 변수 `CI`가 있으면 건너뛴다(CI는 웹 테스트를 따로 실행하므로 중복 방지). 새 의존성 없음. 테스트 포함(건너뛰기 조건). 실제 실행 시간을 DEVELOPMENT_LOG에 기록. (완료 2026-12-04, AIWS 자동 검수 통과, 테스트 951 passed, 10 skipped in 113.43s 0:01:53)
- [x] LM12 의견 폼 질문안·연결 준비(LM7 준비, 문서만): `docs/FEEDBACK_FORM_DRAFT_2026-12-04.md`에 질문 3~5개(좋았던 점·불편한 점·오류·사용 기기, 이메일·이름 등 개인정보 문항 없음), Google Forms 설정값(로그인 요구 끔·이메일 수집 끔), 저장소 변수 `FEEDBACK_FORM_URL` 등록 절차와 등록 후 화면 확인 방법을 쓴다. 기존 의견 링크 코드와 `TESTER_FEEDBACK_2026-11-23.md`를 근거로 하고 코드는 바꾸지 않는다. (완료 2026-12-04, AIWS 자동 검수 통과, 테스트 951 passed, 10 skipped in 123.09s 0:02:03)
- [x] LM13 실기기 수용검사 체크리스트(LM8 준비, 문서만): `SOLO_RELEASE_JOURNEY_ACCEPTANCE_2026-12-01.md` 절차를 휴대폰 1대·참가자 1~2명용 체크리스트 `docs/DEVICE_ACCEPTANCE_CHECKLIST_2026-12-04.md`로 정리한다(단계별 확인 항목, 통과 기준, 기록 칸, 예상 소요 시간, 문제 발견 시 기록 방법). 측정하지 않은 결과는 비워 둔다. (완료 2026-12-04, AIWS 자동 검수 통과, 테스트 951 passed, 10 skipped in 112.42s 0:01:52)
- [x] LM14 자료 출처 의존 지도와 권리 안전 출시 대안(문서만): 화면·기능별로 쓰는 자료 출처(Oracle's Elixir 경기 자료, Riot Data Dragon 챔피언 이미지·스플래시, LoL Esports 일정, 외부 기사 링크)와 선수 이름·팀 이름 표시 위치를 표로 정리한다. Oracle's Elixir 자료 없이 출시할 경우 남는 기능과 빠지는 기능, 스플래시 아트를 쓰지 않는 선택지, 팀 로고·선수 사진을 쓰지 않는 현재 상태 확인을 `docs/SOURCE_DEPENDENCY_MAP_2026-12-04.md`에 쓴다. 코드는 바꾸지 않는다. (완료 2026-12-05, AIWS 자동 검수 통과, 테스트 951 passed, 10 skipped in 134.63s 0:02:14)
- [x] LM15 원천 약관 대조 보고서(LM6 준비, 문서만): 운영 세션이 공식 페이지에서 모은 원문 인용 `docs/SOURCE_POLICY_EVIDENCE_2026-12-07.md`를 근거로, `src/pro_meta_intelligence/config/source_registry.json`의 각 원천(허용 동작·주기·요청 제한)과 실제 수집 코드(`ingestion/`, `cli.py`의 수집 명령, 예약 실행 설정)를 한 줄씩 대조해 `docs/SOURCE_POLICY_REVIEW_2026-12-07.md`에 쓴다. 칸: 원천 / 현재 구현 동작(파일·함수) / 관련 원문 조항 / 수집·저장·가공·제3자 재제공·자동 수집·상업 이용 각각 '허용 근거 있음·금지 근거 있음·미확인' / 위험 등급 / 무료 출시 영향 / 수익화 영향. 2026-11-03 기존 검토(`SOURCE_REGISTRY.md`, `PHASE0_DATA_SOURCE_AUDIT.md`)와 달라진 점을 따로 표로 적는다. 대표가 직접 확인할 조항 목록과 결재 안건(선택지·추천·근거)을 끝에 둔다. 원문에 없는 내용을 추정하지 않고 '미확인'으로 적는다. `policy_reviewed_at`·`allowed_operations`·예약 실행은 바꾸지 않는다(LM6). 코드는 바꾸지 않는다. (2026-12-07 대표 승인: 문서 작성·체인 진행) (완료 2026-12-07, AIWS 자동 검수 통과, 테스트 951 passed, 10 skipped in 135.54s 0:02:15)
- [x] LM16 사용자 의견 수집 방안 비교(LM7 준비, 문서만): LM12 질문안(`docs/FEEDBACK_FORM_DRAFT_2026-12-04.md`)을 그대로 쓰는 전제로 Google Forms, GitHub Issues(이 저장소는 외부에 보임 — 작성자 계정이 외부에 보임), 사이트 안 정적 링크(mailto), 기존 화면 내 의견 기록(`tester-feedback` 관련 코드)의 재사용 가능성을 비교해 `docs/FEEDBACK_CHANNEL_OPTIONS_2026-12-07.md`에 쓴다. 칸: 수집되는 개인정보 / 요금(무료 여부) / 보안·스팸 / 운영 부담 / 구현량(기존 `FEEDBACK_FORM_URL` 연결 재사용 여부) / 출시 차단 여부. 추천 1안과 대표가 할 일(외부 서비스 계정 작업)을 끝에 둔다. 가격·한도는 저장소 근거가 없으면 '미확인'. 코드는 바꾸지 않는다. (2026-12-07 대표 승인: 문서 작성·체인 진행) (완료 2026-12-07, AIWS 자동 검수 통과, 테스트 951 passed, 10 skipped in 135.81s 0:02:15)
- [x] LM17 경기 시뮬레이션 현황 전수 조사와 밴픽 전략 검증 도구 출시 경로(문서만, 2026-12-07 대표 지시: 게임 기능 제외, 밴픽 전략 검증 분석 도구): 기존 구현(`web/app/simulation-core.ts`(assumption-manager-v1, 작성 규칙 계수), `simulation-scenario.ts`, `simulation-player-evidence.ts`, `mixed-simulation-input.ts`, `experiment-*.ts`(A/B·다중 시드 배치), `draft-comparison.ts`, `draft-agent.ts`, Python `backtest/`·`baselines/`·`opponent/draft_scout*.py`, `docs/benchmarks/DRAFT_RULE_WALK_FORWARD_*`, 관련 `docs/CLAUDE_*SIMULATION*`)를 읽고 `docs/DRAFT_SIMULATION_STATUS_2026-12-07.md`에 쓴다. 내용: (1) 대표 요구 7가지(선수 능력치·챔피언 숙련도·라인 상성·팀 조합·메타 반영 / 반복 시뮬레이션 승률·결과 분포 / 경기 단계별 유불리와 근거 / 밴픽 전략 간 비교 / 과거 경기로 예측 정확도 검증 / 데이터 부족·불확실성 표시 / 기존 구현 재사용)별 현재 상태(구현됨·일부·없음, 파일 근거)와 남은 작업량(작업 단위 수); (2) 쓸 수 있는 실제 자료(시즌 선수 카드·챔피언 풀 등)와 그 출처 원천(LM15의 위험 등급과 연결); (3) 가장 빠른 출시안 2~3개(예: 현행 가정 기반 실험 화면만 정직 표시로 출시 / 과거 자료 기반 확률 모델 최소판 / 출시 후 추가) — 각 안의 작업 수·위험·Riot 정책 적합성(`SOURCE_POLICY_EVIDENCE_2026-12-07.md` 2.2·2.7: 게임이 아닌 분석 도구, 지시형 표현 피하기, 베팅 금지); (4) 검증 계획(walk-forward·HOLDOUT 봉인 규칙 재사용, 기준선 대비). 측정하지 않은 정확도를 쓰지 않는다. 코드는 바꾸지 않는다. (완료 2026-12-07, AIWS 자동 검수 통과, 테스트 951 passed, 10 skipped in 143.06s 0:02:23)
- [x] LM18 첫 출시 결재 안건(문서만): LM5 회귀 결과, LM13 실기기 체크리스트, LM14 출처 지도, LM15 약관 대조, LM16 의견 수집, LM17 시뮬레이션 출시 경로, 운영 세션 자동 실기기 검증 결과(`docs/DEVELOPMENT_LOG.md`의 2026-12-07 e2e 항목)를 모아 `docs/LAUNCH_DECISION_2026-12-07.md`에 쓴다. 내용: 출시 필수 조건 목록과 충족·미충족(근거 파일), 무료 출시 가능 조건과 수익화 조건 구분, 사람이 확인해야 하는 항목만 남긴 목록, 대표 결재 안건(번호·선택지·추천·위험). 새 기능을 제안하지 않는다. 코드는 바꾸지 않는다. (의존: LM15, LM16, LM17) (완료 2026-12-07, AIWS 자동 검수 통과, 테스트 951 passed, 10 skipped in 120.95s 0:02:00)
- [x] LM19 시뮬레이션 화면을 '밴픽 전략 검증 분석 도구 — 사용자 가정 기반 실험'으로 정리(2026-12-07 대표 승인 LM17 안 A, 모델 계산 변경 없음): `docs/DRAFT_SIMULATION_STATUS_2026-12-07.md` 3장 안 A 작업 ①②. ① 시뮬레이션 관련 화면 문구 전수 점검 — 지시형 표현('이 픽을 하라'), 확정 승률·실제 예측으로 읽히는 표현, 내기·배당처럼 보이는 표현, 점수·보상·진행 같은 게임 요소 표현을 '이 가정에서의 결과 분포와 근거'로 바꾼다. 데모 자료(`fixture_only`)일 때 시뮬레이션 화면에 그 상태를 알린다. ② 결과 수치 옆에 '사용자 가정 기반 실험, 실제 경기 예측 아님'과 반복 횟수(분모)를 표시하고, Riot 비보증 고지가 시뮬레이션 화면에서도 보이는지 확인한다. 기존 결과 링크(`experiment-*` 링크 기능)가 공유 용도로 그대로 동작하는지 확인만 하고 새 공유 기능은 만들지 않는다. 기존 `web/tests/rendered-html.test.mjs` 방식으로 문구 단언을 추가하고 기존 단언은 재사용한다. 계산 규칙·계수·이벤트 생성은 바꾸지 않는다. `npm --prefix web test` 통과. (의존: LM17) (완료 2026-12-07, AIWS 자동 검수 통과, 테스트 951 passed, 10 skipped in 128.70s 0:02:08)
- [x] LM20a [1/2: 규칙 모듈·테스트만] 밴픽 → 가정값 기본 제안(2026-12-07 운영 판단: 현재 모델은 밴픽을 읽지 않아 밴픽 전략 비교가 성립하지 않음, LM17 1장 4번): 기존 챔피언 역할·분류 자료(`web/app/champion-roles.ts` 등 이미 있는 자료만)로 두 팀 밴픽 조합에서 `ManagerAssumptions`(lane·tempo·teamfight) **기본 제안값**과 그 이유 문장(예: '근접 돌진 2명 → 교전 가정 +')을 만드는 작성 규칙 함수를 추가한다. 화면에서 제안값과 이유를 보여 주고 사용자가 고칠 수 있게 한다(기존 입력 재사용). 계수는 '작성 규칙, 실제 경기에서 측정하지 않음'으로 표시한다. 그 결과 서로 다른 밴픽 A/B 비교를 가정 모델 안에서 허용하되(`experiment-comparison.ts` 같은 밴픽 제한을 이 경로에 한해 풀기), 결과 문구는 LM19 기준을 따른다. 재현 파일 형식이 바뀌면 버전을 올리고 이전 파일 읽기를 유지한다. 단위 테스트(조합별 제안값·이유·결정성) 포함, `npm --prefix web test` 통과. **첫 출시 필수**(2026-12-07 대표 결정: 밴픽을 바꿔도 결과가 같으면 밴픽 전략 검증 도구 목적 미충족). 화면에서 '실제 경기에서 검증된 예측값'(현재 없음 — 검증 전이면 '검증된 예측 없음'으로 표시)과 '사용자 가정 기반 결과'를 명확히 구분하고, 밴픽 변경에 따른 결과 차이와 그 근거(어떤 챔피언·역할이 어떤 가정값을 얼마나 바꿨는지)를 보여 준다. LM19의 '밴픽만 바꿔서는 결과가 달라지지 않습니다' 문구는 이 경로에 맞게 고친다. 새 기능 확장 없이 기존 실험·비교·링크 부품을 재사용한다. (의존: LM19) (2026-12-07 1차 600초 시간 초과로 분할: 미완성 작업 docs/wip/lm20_20261207/ — 규칙 모듈 draft-assumption-suggestion.ts 201줄·테스트 232줄·패널 34줄·기존 파일 변경 tracked.diff(9파일 +218/-23). 이 PC에만 보존, Git 미추적. 검토·재사용해 옮긴 뒤 wip 폴더를 지운다) (완료 2026-12-07, AIWS 자동 검수 통과, 테스트 951 passed, 10 skipped in 131.83s 0:02:11)
- [x] LM20b [2/2] LM20a 규칙 모듈을 시뮬레이션 화면에 연결(의존: LM20a) — 첫 출시 필수: 제안 패널(사용자 수정 가능), '실제 경기에서 검증된 예측값'(현재 없음 → '검증된 예측 없음')과 '사용자 가정 기반 결과' 구분 표시, 다른 밴픽끼리 A/B 비교 허용(experiment-comparison.ts 같은 밴픽 제한 완화), 결과 차이와 근거(챔피언·역할 → 가정값 변화) 표시, LM19 '밴픽만 바꿔서는 결과가 달라지지 않습니다' 문구 정리, 시나리오 버전 올림·구버전 읽기 유지, rendered-html 단언. docs/wip/lm20_20261207/tracked.diff의 화면 연결 부분을 검토·재사용한다. (완료 2026-12-10, AIWS 자동 검수 통과, 테스트 951 passed, 10 skipped in 195.47s 0:03:15)
- [x] LM22 출시 최소 계측 어댑터(2026-12-08 대표 지시·GoatCounter 채택, 외부 연결 없음 — 개발·테스트만): `docs/ANALYTICS_AND_MONETIZATION.md`의 이벤트 계약·'지문 채취 금지·PII 금지' 원칙을 재사용해 계측 어댑터 1개를 만든다. 사이트 코드가 비어 있으면(기본값) 아무것도 보내지 않는다(네트워크 요청 0, 스크립트 삽입 없음). 보내는 것: path는 `location.pathname`만(검색 문자열 `team`·`opponent`·`view` 제외, hash `#draft=`·`#room=` 미전송 확인), referrer는 진입 주소 `ref` 값을 허용 목록(yt·ig·tt·inven·etc)에서만 고르고 밖의 값은 `etc`, 이벤트 4개만(`draft_completed`·`scenario_compared`·`share_link_created`·`return_7d`, 다른 속성 없음). 재방문은 localStorage에 마지막 방문 날짜(YYYY-MM-DD) 하나만 두고 1~7일 사이 재방문 때 `return_7d` 1회. 설정에 '이용 통계 보내지 않기'(끄면 이벤트 0, 밴픽 기능 그대로). 개인정보 처리방침 화면이 있는지 확인해 없으면 문구 자리만 만들고 문구 확정은 대표 몫으로 남긴다. 테스트: 사이트 코드 없음 = 전송 0, 끄기 = 전송 0, 보드·방·팀 정보·자유 문자열 미전송, ref 허용 목록, return_7d 1회. 근거: Business-HQ `projects/lol-manager/LAUNCH_ACQUISITION_2026-12-08.md` 8·9절. 계정 생성·사이트 코드 입력·연결 켜기는 대표 승인(U-LM-8, LM10과 함께) (의존: LM20b) (완료 2026-12-10 — 교차 검수 통과·테스트 통과, 비밀정보 검사가 테스트 입력값 me@example.com(예약 도메인)만 걸어 운영 세션 재검사 후 수동 커밋)
- [x] LM23 크리에이터 기능을 첫 출시에서 끔(2026-12-10 대표 승인 ③, LAUNCH_DECISION D4 A+E — Data Dragon 스플래시 PNG 내려받기 차단): `docs/SOURCE_DEPENDENCY_MAP_2026-12-04.md` 4장 대안 E대로 세 곳을 모두 막는다 — ① 메뉴·홈의 크리에이터 링크 숨김 ② `/creator/` 직접 경로 접근 시 크리에이터 화면 대신 안내 문구(준비 중) ③ `CreatorExportLab` 렌더링 경로. 빌드 변수 하나(기본값 꺼짐)로 묶어 나중에 다시 켤 수 있게 한다. 챔피언 초상화 표시와 고지문은 그대로 둔다. 테스트: 기본 빌드에서 세 경로 모두 스플래시 이미지 요청·PNG 생성이 없음을 단언, 기존 크리에이터 테스트는 변수를 켠 조건으로 유지. 새 기능 추가 금지 (완료 2026-12-10, AIWS 자동 검수 통과, 테스트 951 passed, 10 skipped in 211.70s 0:03:31)
- [x] LM24 경기 일정 화면을 첫 출시에서 숨김(2026-12-10 대표 승인 ②, LAUNCH_DECISION D2-A): GitHub의 일정 수집(`schedule-refresh.yml`)과 OE 수집 워크플로는 이미 수동 정지 상태다(2026-12-10 `gh workflow list --all` 확인: disabled_manually). 앱이 `schedule.json`·`schedule-changes.json`을 읽어 보여 주는 화면·문구를 찾아, 출시 빌드에서는 일정 영역을 표시하지 않게 한다(오래된 일정이 최신처럼 보이지 않게). 빌드 변수 하나(기본값 꺼짐)로 묶는다. 워크플로 파일의 예약 실행(cron) 줄은 주석 처리해 main 반영 뒤에도 다시 돌지 않게 한다. 테스트: 기본 빌드에서 일정 영역 없음 단언. 수집 코드·레지스트리는 바꾸지 않는다 (완료 2026-12-10, AIWS 자동 검수 통과, 테스트 951 passed, 10 skipped in 229.19s 0:03:49)
- [x] LM26 Riot 비제휴 고지문 원문 일치 정정(Business-HQ `projects/lol-manager/IP_TERMS_REVIEW_2026-12-10.md` 3장): 홈 `product-home.tsx`의 고지문 'League of Legends properties'를 Riot 개발자 공통 정책 원문대로 'Riot Games properties'로 고치고, 밴픽 화면(`draft-lab.tsx`·`radar-dashboard.tsx`)과 같은 문구 한 곳(상수)에서 가져오도록 묶는다. 제품명 자리는 현재 이름을 유지하고 새 브랜드 교체는 LM25에서. 테스트: 세 화면 고지문이 상수와 같은지, 원문 문자열 일치. 2026-12-10 대표 결정('필요한 Riot 비제휴 및 팬 콘텐츠 정책 고지문을 반영')에 따라 같은 하단 고지 영역에 팬 콘텐츠 정책 6절 고지(한국어 화면은 Riot 공식 한국어 번역, IP_TERMS_REVIEW 3-1)와 경기 자료 출처 표기 `경기 자료: Oracle's Elixir`도 추가한다. 제품명 자리는 상수 하나로 두어 LM25에서 한 번에 바꾼다. 테스트에 팬 콘텐츠 고지·출처 표기 존재 단언 추가 (완료 2026-12-11, AIWS 자동 검수 통과, 테스트 951 passed, 10 skipped in 245.95s 0:04:05)
- [ ] LM21 과거 경기 기반 확률 모델 최소판(LM17 안 B, 2026-12-07 대표 결정: 첫 출시 뒤 후속 개발): 선수·챔피언 숙련도·상성·조합·메타 특성을 사전 고정 검증 규칙(DEV/VALIDATION/새 HOLDOUT, `DRAFT_RULE_WALK_FORWARD_PROTOCOL` 재사용)으로 평가한다. 팀 Elo 기준선을 넘는 실제 예측 성능이 검증되기 전까지 화면에 확정 승률을 보여 주지 않는다. 시작 전에 작업을 3~5개로 나눠 다시 등록한다. (의존: LM10)
- [x] LM45 웹 단위 테스트 묶음이 300초 제한을 넘는 원인 고치기(2026-12-31 LM42 실제 실행에서 원인 확인, LM37·LM39의 남은 원인): 오늘 다른 작업 없이 단독으로 돌려도 `npm test`와 `test_web_suite_passes`가 둘 다 300초 제한에 걸려 실패한다(단언 실패는 없음). 원인: 단위 테스트 파일 약 100개가 각각 Vite 개발 서버를 `server: { middlewareMode: true }`로 띄우는데, 이 설정은 `web` 폴더 전체의 파일 변경 감시를 함께 켠다. 운영 세션 실측(같은 PC, 같은 모듈 7개 불러오기): 지금 설정은 불러오기 4.1~4.9초·CPU 5.3~6.4초, 감시를 끈 설정(`server: { middlewareMode: true, watch: null, hmr: false, ws: false }`)은 0.3초·CPU 0.6초. 할 일: `web/tests`에서 Vite 서버를 띄우는 곳(공용 `tests/shared-vite.mjs` 포함)이 한 곳에 둔 공용 서버 설정을 쓰게 해 감시를 끈다. 단언·테스트 개수·동시 실행 수·시간 제한(300초·900초)은 바꾸지 않는다. 실제로 변경 감시나 HMR을 시험하는 테스트가 있으면 그 파일만 예외로 두고 이유를 적는다. 새 테스트 파일이 감시를 다시 켜면 걸러 내는 단위 테스트 1개를 둔다. `web/package.json`의 의존성과 앱 화면 코드는 바꾸지 않는다. 완료 조건: 변경 전후 테스트 개수 비교(새 테스트만 증가), 전체 통과, 실행 시간은 AIWS 실측값으로 기록 (완료 2026-12-31, AIWS 자동 검수 통과, 테스트 958 passed, 10 skipped in 202.56s 0:03:22)
- [x] LM44 (의존: LM45) 출시를 막는 lint 오류 14건 고치기(2026-12-31 LM42 실제 실행에서 발견): `web`에서 `npm run lint`가 종료 코드 1이다(오류 14, 경고 1). 배포 워크플로 `pages.yml`은 lint가 실패하면 빌드 전에 멈추므로 지금 상태로는 LM10을 승인받아도 화면이 올라가지 않는다. 고칠 곳: `web/app/draft-position-stack.tsx` 57행과 `web/app/simulation-readiness-panel.tsx` 264행의 따옴표(`react/no-unescaped-entities`, 화면에 보이는 글자는 그대로), `web/app/minimap-simulation.ts` 61행의 제어 문자 정규식(`no-control-regex`, 판정 결과가 달라지지 않게 문자 코드 비교로 바꾸고 U+0000·U+001F·U+0020·U+007F 경계 단위 테스트를 둔다), `web/tests/e2e/dark-mode-contrast.spec.mjs`의 빈 구조 분해 9곳(`no-empty-pattern`; Playwright는 첫 인자가 구조 분해가 아니면 거부하므로 `test.info()`를 쓰는 등 실행되는 방식으로). lint 규칙을 끄거나 무시 주석·무시 폴더를 늘려 통과시키지 않는다. 재발 방지: 연속 개발이 돌리는 `npm test`가 lint도 함께 돌려 실패하면 멈추게 `web/package.json`의 test 명령을 고친다(새 의존성 없음). 완료 조건: `npm run lint` 오류 0, `npm run typecheck`·`npm test` 통과. 경고 1건(`workspace-header.tsx`의 img)은 그대로 둔다 (완료 2026-12-31, AIWS 자동 검수 통과, 테스트 958 passed, 10 skipped in 207.61s 0:03:27)
- [x] ~~LM43 첫 무료 출시 후보 묶음 도구 (의존: LM44) (2026-12-31 대표 지시 "개발·검수·출시 절차를 자동화해 줘", 로컬 전용): 출시 때 사람이 눈으로 맞추던 일을 일반 프로그램으로 바꾼다. AI 호출 없음, 새 의존성 없음(Node 기본 모듈만), 저장소 상태를 바꾸는 git 명령 없음. `web/scripts/release-candidate.mjs` 하나와 순수 함수 모듈 하나에 명령 4개를 만든다. ① `manifest <dist 폴더> <결과 JSON>`: 파일별 상대 경로·크기·SHA-256, 전체 묶음 해시, 커밋 SHA·작업 트리 깨끗함 여부, 빌드에 쓴 공개 환경 변수의 이름과 값 있음·없음(값 자체는 적지 않는다). ② `compare <JSON> <JSON 또는 폴더>`: 같음·추가·빠짐·바뀜 목록, 다르면 종료 코드 1(같은 커밋을 두 번 빌드했을 때 재현되는지, 되돌린 결과가 이전 후보와 같은지 확인용). ③ `verify-url <JSON> <기준 주소>`: 후보의 파일을 GET으로만 읽어 상태 코드·해시를 맞춰 보고 불일치·404·시간 초과를 구분해 보고한다. 동시 요청 4개 이하, 전체 시간 상한, 다른 호스트로 넘어가면 실패, 쿠키·인증 헤더 없음. ④ `rehearse-rollback <이전 후보 폴더> <새 후보 폴더> <빈 작업 폴더>`: 작업 폴더 안에서만 이전 → 새 → 이전 순서로 바꿔 놓고 매 단계 해시를 확인한다. 작업 폴더가 비어 있지 않거나 두 후보 폴더와 겹치거나 저장소 추적 경로이면 거부한다. 심볼릭 링크·폴더 밖 경로는 거부한다. 결과는 사람이 읽는 한국어 요약과 JSON 둘 다. 실제 Pages 반영·Push·워크플로 실행 기능은 넣지 않는다. 테스트: 임시 폴더와 로컬 HTTP 서버(127.0.0.1)만 써서 정상·변조·빠짐·추가·404·시간 초과·다른 호스트 이동·비어 있지 않은 작업 폴더 거부를 단언하고 `npm test` 목록에 넣는다. 사용법과 되돌리는 순서를 `docs/RELEASE_CANDIDATE.md`에 한 쪽으로 쓴다(실행하지 않은 결과는 '미확인'). `.github/workflows/`와 앱 화면 코드는 바꾸지 않는다~~ → 분할 종료(2026-12-31, 대화 373 Codex FAIL 3회): 도구가 파일을 만들고 옮기고 이름을 바꾸는 구조라, 확인과 실행 사이의 틈을 막을 때마다 새 틈이 나왔다. 조건을 낮추지 않고 구조를 바꿔 LM46(기록·비교)과 LM47(주소 대조·되돌리기 연습)로 나눈다. 두 도구는 파일을 하나도 쓰지 않는다
- [x] LM46 출시 후보 기록·비교 도구 — 파일을 쓰지 않는 구조(LM43 분할 1/2, 2026-12-31 운영 세션 등록) (의존: LM44): 부분 작업이 `build/ref/lm43-p1/`에 있다(전체 변경 `lm43-partial.diff`, 검수 미통과). git 없이 파일 읽기로 열어 필요한 것만 제자리로 옮겨 쓰고, 참고 폴더는 고치지 않는다. `web/scripts/release-candidate.mjs`와 순수 함수 모듈 `release-candidate-core.mjs`에 명령 3개를 만든다. 핵심 규칙: **이 도구의 코드는 파일·폴더를 만들거나 고치거나 옮기거나 지우지 않는다.** `node:fs`에서는 읽기 함수만 가져오고, 쓰기·이름 변경·삭제 함수나 쓰기용 열기 플래그를 쓰면 실패하는 단위 테스트를 둔다. 결과 JSON은 표준 출력, 한국어 요약은 표준 오류로만 내보내고 저장은 사용자가 `>`로 한다. ① `candidate`: 커밋 SHA와 작업 트리 깨끗함 확인(깨끗하지 않으면 거부) → 기존 `build:pages` 명령을 자식 프로세스로 한 번 실행 → `dist-pages`를 두 번 읽어 해시가 같은지 확인(다르면 거부) → 커밋·작업 트리를 다시 확인(바뀌었으면 거부) → 파일별 상대 경로·크기·SHA-256, 전체 묶음 해시, 커밋 SHA, 공개 환경 변수 7개의 이름과 값 있음·없음을 출력한다. 환경 변수는 도구가 빌드 전에 한 번 정하고(`.env` 파일 포함, 이미 있는 Vite의 `loadEnv` 사용 가능) 그 값을 자식 빌드에 그대로 넘긴다. 그래서 `vite.pages.config.ts`를 바꾸지 않고 기록 파일도 만들지 않는다. 값 자체는 어디에도 출력하지 않는다(자식 빌드 출력 포함). ② `manifest <폴더>`: 빌드 없이 같은 형식으로 출력하고 환경 변수는 '미확인'으로 적는다. ③ `compare <JSON> <JSON 또는 폴더>`: 같음·추가·빠짐·바뀜, 다르면 종료 코드 1. 링크·정션과 폴더 밖 경로는 거부한다. 자식 빌드 자체가 `dist-pages` 등에 쓰는 것은 기존 빌드의 동작이며, 같은 `dist-pages`에 빌드 두 개를 동시에 돌리는 것은 지원하지 않는다고 문서에 적는다(보장한다고 쓰지 않는다). 새 의존성 없음, 저장소 상태를 바꾸는 git 명령 없음, AI 호출 없음. 설명은 `docs/RELEASE_CANDIDATE.md` 한 곳에 60줄 이하로 쓰고 확인하지 않은 것은 미확인으로 적는다. 테스트는 임시 폴더와 가짜 빌드 명령으로 하고 `npm test` 목록에 넣는다. 하지 않는 것: `verify-url`·`rehearse-rollback`(LM47), 실제 Pages 반영·Push·워크플로 실행 (완료 2026-12-31, AIWS 자동 검수 통과, 테스트 958 passed, 10 skipped in 134.17s 0:02:14)
- [x] LM47 출시 후보 주소 대조·되돌리기 연습 — 파일을 쓰지 않는 구조(LM43 분할 2/2, 2026-12-31 운영 세션 등록) (의존: LM46): 부분 작업이 `build/ref/lm43-p1/`에 있다(전체 변경 `lm43-partial.diff`, 검수 미통과). git 없이 파일 읽기로 열어 필요한 것만 제자리로 옮겨 쓰고, 참고 폴더는 고치지 않는다. LM46의 도구에 명령 2개를 더한다. LM46의 '파일을 쓰지 않는다' 규칙과 그 단위 테스트를 그대로 지킨다. ① `verify-url <JSON> <기준 주소>`: 후보의 파일을 GET으로만 읽어 상태 코드·해시를 맞춰 보고 불일치·404·시간 초과를 구분해 보고한다. 동시 요청 4개 이하, 요청·전체 시간 상한, 프로토콜·호스트·포트가 다른 곳으로 넘어가면 따라가지 않고 실패, 쿠키·인증 헤더 없음. ② `rehearse-rollback <이전 후보 폴더> <새 후보 폴더>`: 폴더를 복사하거나 이름을 바꾸지 않는다. 127.0.0.1의 임시 포트에 읽기 전용 서버를 띄우고, 서버가 가리키는 후보를 이전 → 새 → 이전으로 바꾸면서 매 단계 ①과 같은 방식으로 모든 파일을 대조한다. 새 후보에만 있는 파일이 되돌린 뒤 404인지도 확인한다. 서버는 성공·실패·중단 모두에서 닫는다. 두 폴더가 같거나 겹치면 거부하고, 두 묶음의 내용이 같으면 연습의 의미가 없다고 알린다. 실제 Pages 전환을 재현한 것이 아니라 두 후보가 온전한지와 대조 방법을 확인하는 연습이라고 문서에 적는다. 테스트: 임시 폴더와 로컬 HTTP 서버(127.0.0.1). 하지 않는 것: 실제 Pages 반영·Push·워크플로 실행
- [x] LM48 새로 고침 뒤 "이 픽 바꾸기"에서 자동 상대를 이어갈 수 있게 하기(2026-12-31 운영 세션 등록, PC 사전 시험 `docs/PC_SELF_TEST_2026-12-31.md`에서 발견): 자동 상대 연습을 20/20까지 끝내고 새로 고침하면 결과는 복원되지만 자동 상대는 꺼진다. 이때 결과에서 내 픽 하나를 바꾸면 상대 차례에서 멈추고(실측 11/20) "자동 상대 연습 이어가기" 안내도 나오지 않는다. 새로 고침 전에는 같은 조작으로 상대가 끝까지 이어 둔다. 원인 두 곳: `web/app/draft-lab.tsx`의 저장 복원은 선택이 20개 미만일 때만 이어가기 안내를 만들고, `web/app/solo-resume.ts`의 `nextSoloResume`은 선택이 20개 이상이면 안내를 버린다. 할 일: 이 기기의 자동 저장에서 복원한 끝난 자동 상대 연습에서 내 진영의 픽 바꾸기에 들어가면 지금 있는 이어가기 안내를 보여 준다. 누르기 전에는 상대가 움직이지 않는다(기존 규칙 유지). 누르면 상대가 이어 두고 20/20 뒤 "원안과 수정안 비교"가 나온다. 되감긴 판에 맞는 자동 선택 기록만 넘긴다. 끝난 결과 화면에는 안내를 띄우지 않는다. 상대 진영 픽을 바꿀 때, "원래 밴픽으로 돌아가기"를 눌렀을 때, 링크·파일·보관함·친구 방으로 연 밴픽, 끝나지 않은 세트의 기존 동작은 그대로다. 테스트: `nextSoloResume` 단위 테스트(20/20, 되감김, 기록 없음, 친구 방, 상대 진영 픽)와 E2E 1개(완주 → 새로 고침 → 내 픽 바꾸기 → 누르기 전 자동 진행 없음 → 누름 → 20/20 → 비교 표시 → 원래 밴픽 복원). 기존 `solo-resume`·`change-pick` 시험의 단언은 바꾸지 않는다. 새 의존성 없음. (완료 2026-12-31, AIWS 자동 검수 통과, 테스트 958 passed, 10 skipped in 137.81s 0:02:17)
- [x] LM49 첫 차례 확정 버튼이 화면에 보이게 하고 `/creator/` 하단 색 고치기(2026-12-31 운영 세션 등록, 같은 사전 시험에서 발견) (의존: LM48): ① 1366×768과 1440×900에서 첫 차례에 챔피언 목록의 카드를 누르면 "밴 확정"이 화면 아래로 잘리거나 보이지 않는다. 챔피언을 올려놓은 동안에는 취소·확정 버튼이 스크롤 없이 모두 보여야 한다. 누른 카드와 목록이 포인터 아래에서 움직이지 않아야 하고(LM27 취지), 확정 줄이 하단 고지나 모바일 하단 메뉴에 가리지 않아야 한다. 초점 이동과 자동 확정은 없다. 관측 목록에서 고를 때의 기존 동작은 그대로 둔다. ② 크리에이터 기능이 꺼진 `/creator/` 안내 화면의 하단 고지가 `web/app/globals.css`의 전역 `footer` 규칙 때문에 밝은 보라색으로 칠해진다. 이 화면(`radar-dashboard.tsx`의 준비 중 안내)과 같은 구조의 `/proof/` 안내에서만 어두운 바탕과 읽히는 글자색으로 고치고, 전역 규칙과 다른 화면은 바꾸지 않는다. 테스트: E2E로 1366×768·1440×900·390×844에서 첫 카드를 누른 뒤 두 버튼이 화면 안에 있는지와 누른 카드의 위치가 그대로인지, `/creator/` 하단 글자 대비 4.5 이상인지 확인한다. 기존 시험의 단언은 바꾸지 않는다. 새 의존성 없음. (완료 2026-12-31, AIWS 자동 검수 통과, 테스트 958 passed, 10 skipped in 132.39s 0:02:12)

2026-12-10 대표 결정(출시 종합 점검): ① 첫 출시 무료·광고 없음(D7-A) ② 일정 자동 수집 중단(D2-A → LM24) ③ 스플래시 내려받기 끔(D4 A+E → LM23) ④ 약관 확인 전 OE 가공 피드 신규 공개 금지(D3-A, 운영 규칙 — 수집 워크플로 정지 유지) ⑤ Pro Meta Intelligence 명칭 반려·신규 브랜드(LM25). 근거: Business-HQ projects/lol-manager/LAUNCH_STATUS_REVIEW_2026-12-10.md

출시 후 후보(지금은 자동 실행하지 않음): 백업 커밋 `1834e5e7`(포지션 확인 재사용) 대조, 공유 링크 e2e 간헐 시간 초과(#164) 재현, 친구 방 P2·P4(서버 지출 U1~U4 결정 후), 12/2 전진 평가.

## 운영 세션이 직접 실행하는 작업

연속 개발은 이 절을 읽지 않는다. 명령 실행이 필요한 확인은 여기 적고 결과는 `docs/DEVLOG.md`에 남긴다.

- [x] LM42 첫 무료 출시 후보 전체 확인(2026-12-31 대표 지시): 후보 커밋 하나를 정해 `npm run lint`·`npm run typecheck`·`npm test`·`npm run test:pages`·`pytest`·전체 E2E(`npm run test:e2e`, PC·모바일 폭)를 실제로 돌린다. 완료 조건: 모두 통과하거나, 남은 실패마다 앱 결함·낡은 시험·환경 중 무엇인지 근거와 출시 차단 여부가 적혀 있다. 중단 조건: 여유 메모리 부족으로 브라우저가 죽거나 같은 원인으로 3번 실패하면 멈추고 원인을 적는다. 로그는 Git 무시 폴더 `build/e2e-20261231/`. LM42가 끝나도 LM8(사람·실제 휴대폰)과 LM10(외부 반영 승인)은 그대로 남는다

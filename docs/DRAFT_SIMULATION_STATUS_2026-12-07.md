# 경기 시뮬레이션 현황 전수 조사와 밴픽 전략 검증 도구 출시 경로 (2026-12-07, LM17)

- 배경: 2026-12-07 대표 지시. 게임 기능(구단 경영·육성·대결)은 제외하고, **밴픽 전략 검증 분석 도구**로 출시하는 경로를 정리한다.
- 범위: 문서만 작성했다. 코드·피드·레지스트리·워크플로는 바꾸지 않았다. 테스트·벤치마크는 새로 실행하지 않았다.
- 원칙: 측정하지 않은 정확도는 쓰지 않는다. 아래 숫자는 모두 저장소에 이미 기록된 결과 문서에서 인용했다(출처를 같이 적음). 작업 단위 수는 **추정**이다.
- 작업 단위 정의: AIWS 자동 작업 1건(ROADMAP 항목 1개, 구현 + 테스트 + 교차 검수 1회 이상) ≈ 1단위.
- 상태: **조사 초안 작성, LM15 연결 대기.** 2장 위험 등급 칸은 LM15(`docs/SOURCE_POLICY_REVIEW_2026-12-07.md`)가 나온 뒤 채운다. 그 전에는 LM17 완료 조건 (2)가 미충족이다.

## 0. 한 줄 요약

- 지금 웹에 있는 "시뮬레이션"은 **사용자가 직접 넣은 가정값 3개(라인·운영·한타)와 작성 규칙 계수로 움직이는 추상 모델**(`assumption-manager-v1`)이다. 선수·챔피언·밴픽은 계산에 들어가지 않는다. 그래서 "이 밴픽이 저 밴픽보다 유리한가"는 현재 모델로 답할 수 없다.
- 과거 경기로 잰 결과는 두 종류만 있다. (a) 혼자 하기 AI 상대 규칙이 **프로 선택과 얼마나 겹치는지**(top-3 일치율), (b) 오프라인 **승패 기준선**(0.5·블루 비율·팀 Elo)과 Elo+챔피언 가중치. (b)에서 밴픽 정보를 더한 모델이 팀 Elo보다 낫다는 결과는 **없었다**(미입증).
- 예측 성능과 전략 효과는 다르다. 과거 경기 예측 모델이 기준선을 이겨도 "밴픽을 바꾸면 승률이 오른다"는 인과 효과가 검증된 것은 아니다(`DRAFT_OUTCOME_BASELINE_RESULT.md` 13행, 109행 "인과 효과 식별 불가"). 이 문서의 검증 계획은 모두 **예측 성능 검증**이다.
- 출시 경로 추천: **안 A(현행 가정 실험을 '분석 도구·가정 기반'으로 정직 표시해 출시)** → 출시 후 안 B(과거 자료 확률 모델)를 사전 고정 프로토콜로 검증. 안 B를 첫 출시에 넣는 것은 권하지 않는다(4장 근거).

## 1. 대표 요구 7가지별 현재 상태

상태 기준: **구현됨**(요구를 그대로 충족) · **일부**(비슷한 기능이 있으나 요구의 핵심이 빠짐) · **없음**.

| # | 요구 | 상태 | 현재 있는 것(파일 근거) | 빠진 것 | 남은 작업(추정) |
|---|---|---|---|---|---|
| 1 | 선수 능력치·챔피언 숙련도·라인 상성·팀 조합·메타를 결과에 반영 | **일부(표시만, 모델 미반영)** | 모델 입력은 팀별 가정값 3개뿐(`web/app/simulation-core.ts` 9행 `ManagerAssumptions`, 1~5행 주석 "Coefficients below are authored rules, not fitted LoL effects"). 선수의 역할별 챔피언 사용 횟수는 **참고 표시**만 한다(`simulation-player-evidence.ts`, 시즌/최근 20경기/기준 패치 범위의 games·picks, 미확인 선수는 `UNCONFIRMED`로 0과 구분). 시즌 선수 카드는 혼합 입력의 고정 문맥으로만 들어가고 모델은 읽지 않는다(`mixed-simulation-input.ts` 24행 "The model never reads any of it"). 메타(같은 패치 픽·밴 빈도)는 혼자 하기 AI 상대 후보에만 쓰인다(LM14 1장 표, `solo-draft.ts`). 오프라인 연구로 선수별 경기 전 지표(golddiffat15 위치값) 계산은 있으나 승패와의 관계는 보지 않았다(`docs/PLAYER_SIGNAL_PREFLIGHT_2026-11-20.md` 1장). 경기 전 입력으로 쓸 수 있는 관측 자료의 수용 감사 도구가 있다(`ops/audit_simulation_features.py`, `docs/CLAUDE_PARALLEL_SIMULATION_RESULT_2026-11-19.md`): 선수-역할-챔피언 사용량, 리그·패치·팀 표본을 집계하고, 경기 결과·KDA·골드 등 같은 경기 통계는 `forbidden_pre_game_fields`로 막으며, `prior_usage`는 대상 경기보다 앞서고 결정 시각까지 가용한 경기만 센다 | 선수 능력치 정의·추정, 챔피언 숙련도→효과 변환, 라인 상성, 조합 시너지, 메타를 결과에 넣는 규칙 또는 학습 모델 전부. 감사 도구 결과 문서 기준으로 사용량은 "선수 강함·숙련도·효과가 아니다"(한계 52행) | 6~8 (요소별 특성 정의·오프라인 검증 각 1~2단위. 자료 가용성 확인은 감사 도구 재사용으로 새 작업 없이 실행만 하면 된다. 검증 통과 전 화면 반영 금지) |
| 2 | 반복 시뮬레이션으로 승률·결과 분포 | **일부(가정 모델 안에서만)** | 같은 밴픽·로스터·역할에서 A·B 가정을 미리 정한 재현 번호 1~30으로 짝지어 실행하고, 모델 내부 승리 횟수(분모 표시)와 골드·킬·종료 분의 B−A 최소/중앙값/최대를 보여 준다(`experiment-batch.ts` 6~15행, 17~21행 `BATCH_MAX_PAIRS = 30`, `BATCH_SEEDS`). 화면 문구도 "표본 통계·실제 승률·실전 예측이 아닙니다"라고 적는다(`experiment-batch-panel.tsx` 89행). 요약 문장 생성(`experiment-batch-summary.ts`) | 실제 근거에 기반한 확률, 많은 반복(현재 최대 30쌍), 분포 그림, 신뢰 구간. 가정 모델에서 "승률"이라는 말을 쓰면 오해를 부르므로 일부러 막아 둠 | 근거 모델(요구 1) 없이는 1(반복 수·분포 표시 정도). 근거 모델이 생기면 +2 |
| 3 | 경기 단계별 유불리와 근거 | **일부(추상 규칙의 분 단위 기록)** | 1~45분 동안 성장·교전·오브젝트·기지 피해 이벤트를 만들고(`simulation-core.ts` 80~104행), 분 단위 재생·이벤트 이동·자원 그래프·A/B 분 단위 차이를 보여 준다(`experiment-replay.ts`, `experiment-event-navigation.ts`, `experiment-resource-history.ts`, `experiment-comparison-history.ts`) | 단계(초반·중반·후반)별 유불리가 **실제 근거**(예: 15분 골드 차 같은 과거 기록)에서 나오지 않는다. 이벤트 수치는 작성 규칙 + 난수다. 근거 문장 없음. 또 감사 도구는 골드·KDA·CS 등 경기 내 통계를 현재 수용 경로가 검증하지 않으므로 `UNSUPPORTED`(헤더에 없으면 `MISSING`)로 표시하고 값을 내보내지 않는다(결과 문서 33~35행). golddiffat15는 산술 일관성만 확인됐고 단위는 `RAW_UNITS_NOT_VERIFIED`다 | 4~5 (경기 내 통계 수용 검증 1, 단계 정의, 과거 지표 연결, 오프라인 검증, 표시) |
| 4 | 밴픽 전략 간 비교 | **일부** | 두 밴픽 입력의 차이 비교·파일 재현(`draft-comparison.ts` `compareDraftSnapshots`, 역할 비교 `compareRoles`, 스키마 v3). 가정 실험 A/B 비교는 **밴픽이 같을 때만** 허용되고 가정값 차이만 본다(`experiment-comparison.ts` 15~24행) | 서로 다른 밴픽 두 개의 **결과 차이**. 현재 모델은 밴픽을 읽지 않으므로, 밴픽만 다른 A/B를 돌려도 결과 차이가 생길 수 없다(그래서 막혀 있음) | 요구 1의 근거 모델 이후 2 (밴픽 차이 비교 경로 + 표시) |
| 5 | 과거 경기로 예측 정확도 검증 | **일부(오프라인, 화면 미연결)** | ① 혼자 하기 AI 상대 규칙의 프로 선택 일치율 walk-forward(사전 고정 프로토콜, DEV/VALIDATION/HOLDOUT, 경기 단위 bootstrap) — `docs/benchmarks/DRAFT_RULE_WALK_FORWARD_PROTOCOL_2026-11-23.md`, `..._RESULT_...`, `DRAFT_RULE_HOLDOUT_RESULT_2026-11-23.md`, 코드 `src/pro_meta_intelligence/backtest/walk_forward_dataset.py`. ② 승패 기준선(0.5·블루 비율·팀 Elo) — `ops/benchmark_match_baselines.py`, `docs/MATCH_BASELINE_RESEARCH_2026-11-19.md`. ③ Elo+챔피언 가중치 — `ops/draft_outcome_baseline.py`, `docs/DRAFT_OUTCOME_BASELINE_RESULT.md`. ④ 상대 스카우트 팩 walk-forward 채점 — `opponent/draft_scout_backtest.py`. ⑤ 메타 신호 기준선 하네스 — `backtest/harness.py`, `baselines/strategies.py` | 가정 모델(`assumption-manager-v1`)은 입력이 사용자 가정이라 과거 경기 정확도를 잴 대상이 아니다(재계산 일치 검사만 있음, `simulation-core.ts` 117행 "This is integrity, not accuracy"). 밴픽 → 승패 예측 모델은 미입증 | 3 (사전 고정 문서 1, 실행·기록 1, 새 봉인 구간 확인 1) |
| 6 | 데이터 부족·불확실성 표시 | **일부** | 모든 시뮬레이션 화면에 "실제 승률 아님" 경계 문구(`experiment-replay-panel.tsx` 123·230행 등). 선수 근거의 `UNCONFIRMED`/`ZERO_IN_ROLE` 구분, 기준 시각·패치·출처 해시 불일치 거부(`simulation-player-evidence.ts` 26~33·64~68행). `fixture_only`(데모) 표시. 벤치마크 문서는 95% 구간을 함께 적음 | 결과 하나하나에 대한 표본 수·구간 표시(근거 모델이 없어 대상이 없음). 데모 상태에서 시뮬레이션 화면 별도 안내(LM14 3-2) | 1 (출시 안 A의 문구 점검에 포함) + 근거 모델 이후 1 |
| 7 | 기존 구현 재사용 | **구현됨(재사용 가능한 부품 많음)** | 입력 고정·재현 파일(`simulation-scenario.ts` manager-scenario v1), 혼합 시즌 입력(`mixed-simulation-input.ts`), 신뢰 실행·A/B·배치·요약·링크(`experiment-*.ts` 12개), 밴픽 규칙·피어리스(`draft-agent.ts` `fearless-preview-v2`), walk-forward·봉인 규칙·bootstrap(Python `backtest/`), 승패 기준선(`ops/benchmark_match_baselines.py`), 경기 전 입력 수용 감사(`ops/audit_simulation_features.py`, 실제 수집 시각과 모의 공개 시각을 `archived_availability`/`simulated_publication`으로 분리), 선수 시즌 기록(`opponent/player_season.py`, `web/app/player-season-history.ts`) | 근거 모델이 들어갈 자리(현재 엔진은 가정값만 받도록 엄격히 막음: `isManagerInput` 40~53행) | 0 (재사용은 다른 항목 작업량에 포함) |

화면 연결 확인: 시뮬레이션 입력 준비(`SimulationReadinessPanel`)와 가정 실험 재생(`ExperimentReplayPanel`)은 밴픽 작업실에 렌더링된다(`web/app/draft-lab.tsx` 1291·1304행). 배치 비교는 A/B 비교 패널 안에 있다(`experiment-comparison-panel.tsx` 153행). 실제 빌드 화면에서의 표시는 이번에 확인하지 않았다(미확인).

### 1-1. 이미 측정된 숫자 (인용, 새로 재지 않음)

| 무엇을 쟀나 | 결과 | 출처 |
|---|---|---|
| 혼자 하기 AI 상대 최종안의 프로 선택 top-3 일치율, HOLDOUT 278경기 | 27.5%(패치 빈도 기준선 22.8%, 차이 95% 구간 +3.8~+5.8%p) | `DRAFT_RULE_HOLDOUT_RESULT_2026-11-23.md`. **밴픽 품질·승률이 아님** |
| 승패 기준선(2026-07-01~11-10, 평가 878경기) | Brier: 0.5 → 0.2500, 블루 비율 0.2438, 팀 Elo 0.2355. LCK·EWC에서는 팀 Elo가 0.5보다 나쁨 | `MATCH_BASELINE_RESEARCH_2026-11-19.md` |
| Elo+챔피언 가중치 vs 팀 Elo(평가 2,695경기) | logloss +0.0045, Brier +0.0018(더 나쁨, 일자 bootstrap 구간이 0 포함) → 밴픽 정보의 추가 효과 **미입증** | `DRAFT_OUTCOME_BASELINE_RESULT.md` |
| 가정 모델(`assumption-manager-v1`)의 실제 경기 예측 정확도 | **미측정**(측정 대상 아님: 입력이 사용자 가정) | `simulation-core.ts` 1~5·112행 |

## 2. 쓸 수 있는 실제 자료와 출처 원천

| 자료 | 위치 | 출처 원천(`source_id`) | 지금 쓰는 곳 | 시뮬레이션에 쓸 수 있는 형태 | 위험 등급(LM15) |
|---|---|---|---|---|---|
| 시즌 선수 카드(선수·시즌·팀·역할·경기 수·챔피언별 경기 수·패치) | `web/public/history/season-player-cards.json`(형식 검사 `web/app/season-player-cards.ts`, 출처는 `oracles-elixir-match-data`만 허용 23·30행) | Oracle's Elixir | 시즌 라인업·혼합 입력 고정 문맥 | 챔피언 숙련도(경기 수) 특성 후보 | **LM15 미작성 → 미확정.** 원문 조사 기록상 OE 이용 조건은 전부 미확인(`SOURCE_POLICY_EVIDENCE_2026-12-07.md` 1장) |
| 선수 역할별 시즌 기록(시즌/최근 20경기/기준 패치) | `web/public/history/player-season-2026.json`(형식 `player-season-history.ts`, 생성 `opponent/player_season.py`) | Oracle's Elixir | 선수 근거 표시, 혼자 하기 후보 | 챔피언 숙련도·최근 폼 특성 후보 | 위와 같음(미확정) |
| 팀별 상대 브리프(팀 우선 픽, 선수 프로필 챔피언 상위 목록) | `web/public/feed/current.json`의 `opponent_prep`(생성 `opponent/brief.py`) | Oracle's Elixir | 밴픽 작업실 팀 목록·근거 | 팀 성향 특성 후보 | 위와 같음(미확정) |
| 같은 패치 픽·밴 빈도(메타) | `current.json` 레이더 신호, walk-forward의 `presence_table` | Oracle's Elixir | 레이더, 혼자 하기 AI | 메타 특성 후보 | 위와 같음(미확정) |
| 경기 승패·진영·팀 ID | OE 원본 CSV의 `result` 열(`ingestion/oracles_elixir.py` 341~359행). 원본은 `outputs/`(공개 안 함) | Oracle's Elixir | 오프라인 기준선만 | 승패 라벨(검증용) | 위와 같음(미확정). 레지스트리 문구상 원본 재게시 금지(LM14 0장) |
| 경기 내 지표(예: golddiffat15) | OE 원본 CSV(오프라인 연구만, 단위 `RAW_UNITS_NOT_VERIFIED`) | Oracle's Elixir | 없음(연구) | 단계별 유불리 근거 후보 | 위와 같음(미확정) |
| 챔피언 목록·아이콘·이름 | Data Dragon CDN | `riot-data-dragon` | 모든 밴픽 화면 | 챔피언 식별 | 원문상 "can be used by third-party developers" 공식 정적 자료 → 상대적으로 낮음(조사 기록 2.5 판단). LM15 등급으로 대체 예정 |
| 공식 일정 | `web/public/feed/schedule.json` | `lol-esports-schedule` | 팀 분석 다음 경기 | 시뮬레이션에 불필요 | 조사 기록상 가장 위험(자동 수집 조항 미확인, 2.5) |

정리:
- 시뮬레이션 근거로 쓸 만한 실제 자료는 **전부 Oracle's Elixir 하나에 의존**한다. OE 이용 조건(상업 이용·가공 자료 재배포·자동 내려받기)은 미확인이고, 대표가 브라우저로 직접 확인해야 한다(조사 기록 3장 1번).
- OE 자료 없이 출시하면 시뮬레이션은 데모 팀(`fixture_only`)으로만 열린다(LM14 3장). 안 A·B 모두 OE 판단(LM6)에 묶인다.
- "위험 등급" 칸은 LM15(`docs/SOURCE_POLICY_REVIEW_2026-12-07.md`, 아직 없음)가 완료되면 그 등급으로 바꿔 적는다.

## 3. 가장 빠른 출시안

정책 기준(인용은 `SOURCE_POLICY_EVIDENCE_2026-12-07.md`):
- 2.2: "Do not create or develop games utilizing Riot's Intellectual Property", "Products cannot closely resemble Riot's games or products in style or function." → 점수·보상·진행·경쟁 요소 없이 분석 결과·근거·불확실성만.
- 2.7: "Apps that dictate player decisions." → '이 픽을 하라' 대신 '이 가정에서의 결과와 근거'.
- 2.3: "Your product cannot feature betting or gambling functionality." → 실제 경기 승부 확률을 배당·내기처럼 보이게 하지 않는다.

| | 안 A: 현행 가정 실험을 정직 표시로 출시 | 안 B: 과거 자료 기반 확률 모델 최소판 | 안 C: 첫 출시에서 시뮬레이션 제외, 출시 후 추가 |
|---|---|---|---|
| 내용 | 지금의 가정 실험(입력 고정·재생·A/B·배치)을 그대로 두고, "밴픽 전략 검증 분석 도구 — 사용자 가정 기반 실험"으로 이름·안내를 정리한다. 모델 변경 없음 | 팀 Elo 기준선 위에 선수 챔피언 경험·패치 메타 등을 더한 확률 모델을 사전 고정 프로토콜로 검증하고, **기준선을 확실히 이긴 경우에만** 확률과 구간·표본 수를 표시 | 시뮬레이션 패널을 첫 출시 빌드에서 숨기고(코드 변경 1건), 밴픽 판·근거 표시만 출시. 안 A 또는 B를 나중에 추가 |
| 충족하는 대표 요구 | 7(재사용), 6(경계 문구) 충족. 2·3·4는 "가정 모델 안에서만"이라는 단서로 일부. 1·5는 미충족 | 검증 통과 시 1(일부 요소)·2·5·6. 3·4는 추가 작업 필요 | 없음(출시 시점) |
| 작업 수(추정) | 2: ① 화면 문구 전수 점검(지시형·승률 오인·게임처럼 보이는 표현, 데모 상태 안내), ② 출시 안내문·고지문 정리 | 7~9: 프로토콜 고정 1, 특성 정의·오프라인 구현 2~3, VALIDATION 실행·기록 1, 새 봉인 구간 확인 1(자료가 쌓일 때까지 대기), 화면 표시 1, 문구·정책 점검 1 | 1(패널 숨김) |
| 일정 위험 | 낮음 | 높음. 기존 결과상 단순 챔피언 가중치는 팀 Elo를 못 이겼고(1-1장), LCK에서는 팀 Elo도 0.5보다 나빴다. 실패하면 표시할 결과가 없다. 새 봉인 구간은 아직 정해지지 않았다(4장 3번 조건) | 낮음 |
| 오해 위험 | 중간. 경계 문구는 이미 있으나, "시뮬레이션 결과"를 예측으로 읽을 수 있다. 밴픽을 바꿔도 결과가 안 바뀌는 점을 명확히 알려야 한다 | 중간~높음. 실제 팀 승부 확률은 신뢰 구간이 넓어도 숫자 하나로 읽힌다. 또 예측 성능이 기준선을 이겨도 **전략 변경의 인과 효과 검증은 아니다**. 화면에 "이 밴픽으로 바꾸면 승률이 오른다"처럼 읽히는 표현을 쓰면 안 된다 | 시뮬레이션에서 생기는 오해는 없어짐 |
| Riot 정책 적합성 | 2.2: 점수·보상·진행 요소 없음. 단, 분 단위 재생(킬·오브젝트·기지 파괴, `simulation-core.ts` 19행 이벤트 종류)이 "경기처럼 보이는" 연출로 읽힐 수 있어 문구·표현 점검 필요(**판단 필요**). 2.7: 지시형 문구 없음(1장 화면 문구 확인, 대표 검수 필요). 2.3: 실제 경기 확률을 내지 않으므로 베팅 관련 위험 낮음 | 2.2: 분석 도구 형태 유지 가능. 2.7: 확률을 "선택 지시"로 쓰지 않게 표현 필요. 2.3: **실제 예정 경기에 대한 승부 확률 표시는 베팅 보조로 오해될 위험** → 과거·가상 대진에만 표시, 배당 형식 금지, 진행 중·예정 경기 제외가 필요 | 시뮬레이션 관련 위험(재생 연출의 2.2 해석)은 줄어든다. 남는 기능(밴픽 판·팀 분석·레이더·크리에이터 등)의 정책 검토(2.2·2.6 스플래시·2.1 등록 등)는 **그대로 따로 필요**하다 |
| 자료 의존 | OE(실제 팀·선수 표시 시). OE 없이 데모로도 동작 | OE 필수(학습·검증·표시 모두) | 시뮬레이션 부분의 의존만 빠진다. 남는 밴픽 판의 실제 팀 목록·근거는 여전히 OE, 챔피언 목록·아이콘은 Data Dragon에 의존한다(LM14 1장·3장). OE 판단(LM6)은 계속 필요 |

추천: **안 A**. 이유: 작업 2단위로 대표 요구 중 재사용·불확실성 표시를 충족하고, 측정하지 않은 예측을 내놓지 않는다. 안 B는 기존 측정에서 밴픽 정보의 추가 효과가 확인되지 않았으므로, 출시 후 연구 과제로 두고 4장 검증을 통과한 경우에만 화면에 올린다. 안 A의 '재생 연출이 게임처럼 보이는가'는 대표가 판단한다(아래 나중 결정). 그 판단이 '위험'이면 안 C로 바꾼다.

## 4. 검증 계획 (안 B 또는 근거 모델을 추가할 때)

기존 규칙을 그대로 재사용한다. 새 규칙을 만들 때는 새 날짜 문서로 남기고 기존 문서는 고치지 않는다(`DRAFT_RULE_WALK_FORWARD_PROTOCOL` 3행 원칙).

1. **사전 고정**: 실제 자료로 실행하기 전에 특성·하이퍼파라미터·지표·채택 규칙을 문서로 고정하고 커밋한다(`draft_outcome_baseline.py` 16~21행처럼 "hyperparameters are frozen; no search").
2. **시점 규칙**: 각 경기는 경기 전 정보만 사용. 라벨은 `observed_at + 24h`부터 보이는 것으로 모의(`walk_forward_dataset.py` `simulate_availability`, `benchmark_match_baselines.py` 9~11행). 한계 문구 `SIMULATED_AVAILABILITY_NOT_LIVE_HISTORY`를 결과마다 표시.
3. **기간 나누기**: DEV(자유 확인) / VALIDATION(채택 판단) / HOLDOUT(봉인, 최종안으로 한 번만 개봉, 결과가 나빠도 그대로 기록). 2026-09-01 이후 HOLDOUT은 이미 개봉된 자료다. 기존 문서는 2026-11-18 이후 새 원본 경기를 "실제 시점 확인용"으로 따로 쓴다고 적었을 뿐(`DRAFT_RULE_WALK_FORWARD_PROTOCOL` 37행, `DRAFT_RULE_HOLDOUT_RESULT` 32행), 새 HOLDOUT으로 지정하지 않았다. 그 기간이 지금도 아무 연구에서 열람·사용되지 않았는지도 **미확인**이다. 그래서 새 봉인 구간은 날짜만으로 정하지 않고, 다음 순서를 거친 뒤에만 정한다: ① 후보 기간(예: 2026-11-18 이후) 자료가 어떤 실험·진단에서도 쓰이지 않았는지 실행 기록·결과 문서로 확인, ② 대상 원본 해시·기간·리그·개봉 규칙(1회 개봉, 결과 그대로 기록)을 실행 전에 문서로 고정, ③ 확인이 안 되면 그 기간은 VALIDATION으로만 쓰고 독립 검증이라고 하지 않는다. 이미 본 구간을 최종 독립 검증으로 쓰지 않는다(`MATCH_BASELINE_RESEARCH` 125행).
4. **기준선 대비**: 고정 0.5, 블루 비율(Laplace), 팀 ID Elo(`benchmark_match_baselines.py` `MODELS`), Elo+챔피언 가중치(`draft_outcome_baseline.py`). 지표는 logloss·Brier·동률 반점 적중률, 경기(또는 일자) 단위 bootstrap 1,000회 95% 구간.
5. **채택 규칙(제안, 실행 전 고정 필요)**: ① VALIDATION에서 팀 Elo 대비 logloss 차이 구간이 0보다 좋은 쪽으로 벗어날 것, ② 따로 보고되는 리그(30경기 이상) 어느 곳도 0.5 기준선보다 나쁘지 않을 것(현재 LCK·EWC는 팀 Elo조차 실패), ③ 새 봉인 구간에서도 팀 Elo보다 나쁘지 않을 것. 하나라도 못 지키면 화면에 확률을 표시하지 않는다.
6. **표시 규칙**: 화면에는 측정된 숫자만, 측정 기간·표본 수·구간과 함께 쓴다. 표본이 기준(예: 30경기) 미만이면 "자료 부족"으로 표시하고 숫자를 내지 않는다.
7. **검증의 의미 한정**: 위 절차는 과거 경기 결과를 얼마나 잘 맞히는지(예측 성능)만 잰다. 밴픽을 바꿨을 때 승률이 바뀌는지(전략 변경의 인과 효과)는 이 절차로 검증되지 않는다. 픽은 팀 실력과 얽혀 있어 Elo와 겹치는 정보일 수 있다(`DRAFT_OUTCOME_BASELINE_RESULT.md` 109행). 결과 문서와 화면에 "예측 성능 검증이며 전략 변경 효과 검증은 아님"을 함께 적는다.
8. **가정 모델의 검증 범위**: `assumption-manager-v1`은 실제 정확도 검증 대상이 아니다. 계속 재계산 일치(`replayManagerFile`)와 단위 테스트로 재현성만 확인한다.

## 5. 확인 범위

- 읽은 코드: `web/app/simulation-core.ts`, `simulation-scenario.ts`, `simulation-player-evidence.ts`, `mixed-simulation-input.ts`, `experiment-batch.ts`·`experiment-comparison.ts`·`experiment-baseline-inputs.ts`(본문), 나머지 `experiment-*.ts`(머리 주석), `draft-comparison.ts`·`draft-agent.ts`(공개 함수·주석), `season-player-cards.ts`(형식 검사), 시뮬레이션 관련 `*.tsx`의 경계 문구, Python `backtest/`·`baselines/`·`opponent/`(함수 목록·머리 주석), `ops/draft_outcome_baseline.py`·`ops/benchmark_match_baselines.py`(머리 부분).
- 읽은 문서: `docs/benchmarks/DRAFT_RULE_WALK_FORWARD_PROTOCOL/RESULT`, `DRAFT_RULE_HOLDOUT_RESULT`, `DRAFT_OUTCOME_BASELINE_RESULT.md`, `MATCH_BASELINE_RESEARCH_2026-11-19.md`, `PLAYER_SIGNAL_PREFLIGHT_2026-11-20.md`(앞부분), `CLAUDE_NEXT_SIMULATION_SLICE_REVIEW_2026-11-20.md`, `SOURCE_POLICY_EVIDENCE_2026-12-07.md`, `SOURCE_DEPENDENCY_MAP_2026-12-04.md`(0~3장), `CLAUDE_*SIMULATION*` 6개 본문 전부(`CLAUDE_SIMULATION_READINESS_TASK.md`, `CLAUDE_SIMULATION_EXAMPLE_TASK_2026-11-19.md`, `CLAUDE_PARALLEL_SIMULATION_TASK/RESULT_2026-11-19.md`, `CLAUDE_DRAFT_RESULT_SIMULATION_LINK_TASK_2026-11-20.md`, `CLAUDE_NEXT_SIMULATION_SLICE_REVIEW_2026-11-20.md`). 교차 검수 1회차 뒤 추가로 읽었다. `ops/audit_simulation_features.py`·`tests/test_simulation_feature_audit.py`는 파일이 있는 것만 확인했고 코드 본문은 읽지 않았다(동작 설명은 결과 문서 인용).
- 미확인(추가): 감사 도구 테스트의 최신 실행 결과(결과 문서 작성 당시 "테스트 미실행", 이후 전체 테스트에 포함되었는지는 확인하지 않음), 감사 도구의 실제 대용량 원본 실행 결과.
- 미확인: 실제 빌드 화면에서 시뮬레이션 패널이 보이는 모습, `draft_scout_backtest.py`의 실제 실행 결과(기록 문서를 찾지 못함), LM15 위험 등급(문서 미작성), OE 이용 조건 원문.
- 작업 단위 수는 추정이며 실제 소요는 미측정이다.

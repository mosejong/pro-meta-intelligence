# 혼합 CURRENT/SEASON 10명 → 가정 실행·A/B·재생 계약 · 2026-11-29

Codex 요청(#170, 2026-11-29 05:22)에 대한 구현 전 계약·파일 경계. 모델·효과 계수는 바꾸지 않는다. 선수·시즌·챔피언은 **고정 참고 문맥**이고 모델 입력은 기존 team mapping + 직접 가정 + 규칙 + seed뿐이다.

## 1. 정체성(scope)

| scope | 스냅샷 표시 | 입력 키 | 비고 |
|---|---|---|---|
| current-only(기존) | `scope` 필드 **없음** | 기존 `simulationInputKey` 바이트 그대로 | 기존 codec·파일·DB·링크·검사 무변경 |
| `MIXED_SEASON_V1` | `scope: "MIXED_SEASON_V1"`, `mixed: { context, cards }` | 별도 도메인 `"mixed-season-v1"` + 기존 키 항목 + 관측 문맥 canonical 전문(보고서·카탈로그 digest, 두 cutoff, as-of, 10슬롯 참조, context_key) | CURRENT 빈칸(null)만으로 SEASON 정체성을 비교하지 않음 |
| 그 밖의 값 | — | 키 계산이 예외 → `trustedRun` 거절 | unknown scope 거절 |

## 2. 혼합 실행 입력 만들기(한 번의 캡처)

입력: 완료 밴픽 20개·팀·진영·Fearless 이전 세트, 소유자(로스터 작업대) CURRENT 로스터와 SEASON 배정, **준비된 관측 문맥**(`ObservationPreparation`, 소유자 세대 관리), 명시 역할 배정, 그리고 **사용자의 명시 확인 체크**("혼합 명단을 고정 참고 문맥으로 실행"). 관측 기능 사용(opt-in)은 실행 허가가 아니다.

검증(모두 통과해야 스냅샷 생성, 실패 시 이유와 함께 null):
1. 기존 `buildDraftComparisonSnapshot`로 밴픽·팀·Fearless 재검증(현재 보고서).
2. `verifyRosterObservationContext(context, { report: 현재, catalog: 준비 때 카탈로그 })`로 보고서 evidence digest·카탈로그 provenance/무결성·두 cutoff·as-of(나노초 비교)·context_key를 **다시 계산**. as-of는 준비 때 값 그대로(다시 찍지 않음).
3. 문맥 팀 쌍 = 밴픽 두 팀(정렬). 슬롯마다: CURRENT면 소유자 현재 로스터의 같은 (출처 팀, 선수 ID), SEASON이면 현재 로스터 그 자리 비어 있음 + 소유자 SEASON 배정의 같은 카탈로그·카드·선수. 중복·누락·역할 교환·소유자 불일치는 거절.
4. 기존 `validateRoles`로 역할 10개(팀 픽만, 중복 금지).
5. 결과를 deep-freeze. 카드 표시 정보(이름·시즌·역할·카드 ID)는 카탈로그에서 캡처해 함께 동결.

비동기 경계: 패널이 요청 세대를 갖고 입력 변경·체크 해제·관측 준비 철회(opt-out·방·복원·편집 A→B→A)·unmount 때 세대를 올린다. 늦게 끝난 캡처는 공개하지 않는다. 실행·기준 A는 각자 동결된 스냅샷을 가지므로 이후 편집으로 바뀌지 않는다.

## 3. 실행·A/B·재생

- `buildExperimentRun`·`simulateManager` 무변경. 같은 가정·seed면 current-only와 mixed의 모델 결과가 같다(문맥만 바뀌면 결과 동일).
- A/B: 같은 준비 스냅샷(같은 as-of)으로 A와 B를 실행한다. `compareExperimentRuns`에 거절 코드 `SCOPE`(current vs mixed), `CONTEXT`(as-of·digest·카탈로그 차이)를 추가하고 기존 EVIDENCE/TEAMS/DRAFT/ROSTER/ROLES/SEED/RULESET 검사는 그대로. 거절은 delta 계산 전.
- `sameSimulationInput`·`trustedRun`·기준 A 숫자 불러오기·batch는 모두 키를 통해 scope를 구분한다.

## 4. 부가 기능

| 기능 | mixed scope |
|---|---|
| batch(같은 A/B 다중 seed) | 지원(같은 키 게이트) |
| 가정값 링크(`#experiment=`) 만들기 | 비활성 + 이유(문맥을 담지 않음) |
| 실행 결과 문구·A/B 비교 문구 복사 | 비활성 + 이유 |
| 준비 입력 JSON 저장·파일 재현 | 비활성 + 이유(기존 manager-scenario v1은 current-only) |
| 연습 보관함·관측 문맥 v3·DB | 무변경 |

## 5. 표시

실행 전(시뮬레이션 준비)과 동결 결과(실행에 고정한 입력 보기)에: 10명(CURRENT: 이름·ID·관측 출처 팀 / SEASON: 이름·시즌·카드 ID), 보고서 cutoff·카탈로그 cutoff·as-of, 역할, 가정·seed·규칙. 안내: "명단·밴픽은 고정 참고 문맥이며 선수·챔피언·시즌 효과나 실제 승률은 계산하지 않고, 직접 가정·seed·추상 규칙만 사용합니다." 옛 실행을 최신 보고서로 보충하지 않는다.

## 6. 파일 경계

- 신규 `app/mixed-simulation-input.ts`(캡처·검증), 신규 검사.
- 수정 `simulation-scenario.ts`(scope 타입·키 분기), `experiment-comparison.ts`(SCOPE/CONTEXT), `simulation-readiness-panel.tsx`(명시 확인·비동기 세대·표시·export 비활성), `experiment-fixed-input.tsx`(SEASON 행·문맥), 링크/문구 패널 3곳(비활성), `draft-lab.tsx`(연결 1곳·준비 입력 scope 분기).
- 무변경: `simulation-core`, `experiment-replay` 실행·재생, 관측 문맥 artifact·연습 bytes·보관함 DB.

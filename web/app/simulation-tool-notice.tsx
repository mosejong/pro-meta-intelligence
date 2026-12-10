import "./simulation-tool-notice.css";
import { VERIFIED_PREDICTION_NOTE } from "./draft-assumption-suggestion";

/**
 * LM19 (release plan A): the simulation tab is an analysis tool for the user's own assumptions.
 * Display-only wording; nothing here changes the model, its coefficients or its events.
 * LM20b: the draft now reaches the model only through the editable assumption suggestion (authored rules).
 */
export const SIMULATION_TOOL_TITLE = "밴픽 전략 검증 분석 도구 — 사용자 가정 기반 실험";
export const SIMULATION_TOOL_SCOPE =
  "이 탭은 사용자가 정한 가정에서 나온 결과 분포와 그 근거를 보여 줍니다. 실제 경기 예측이 아니며, 어떤 픽이나 밴을 하라고 권하지 않습니다."
  + " 밴픽·선수는 모델 계산(assumption-manager-v1)에 직접 들어가지 않습니다. 밴픽을 바꾸면 작성 규칙(실제 경기에서 측정하지 않음)으로 만든 가정값 제안이 바뀌고, 그 가정값을 통해서만 결과가 달라집니다."
  + ` 제안값은 고칠 수 있습니다. ${VERIFIED_PREDICTION_NOTE}.`;
export const SIMULATION_TOOL_FIXTURE =
  "지금은 데모 자료(가상 팀·선수)로 열려 있습니다. 실제 팀·선수의 공개 기록이 아니며, 실험 조건 확인용으로만 보세요.";
export const SIMULATION_RESULT_BOUNDARY = "사용자 가정 기반 실험, 실제 경기 예측 아님";

/** "반복 N회" for a positive safe integer; anything else is shown as unknown, never as a guessed count. */
export function repetitionLabel(repetitions: unknown): string {
  return typeof repetitions === "number" && Number.isSafeInteger(repetitions) && repetitions >= 1
    ? `반복 ${repetitions}회` : "반복 횟수 미확인";
}

/** Tab-level notice: tool name, scope, and the demo-data state when the report is fixture-only. */
export function SimulationToolNotice({ fixtureOnly }: { fixtureOnly: boolean }) {
  return <section className="simulation-tool-notice" lang="ko" aria-labelledby="simulation-tool-title">
    <h2 id="simulation-tool-title">{SIMULATION_TOOL_TITLE}</h2>
    <p role="note">{SIMULATION_TOOL_SCOPE}</p>
    {fixtureOnly === true && <p className="simulation-tool-fixture" role="status">{SIMULATION_TOOL_FIXTURE}</p>}
  </section>;
}

/**
 * Shown next to result numbers: the boundary and how many runs the numbers come from (the denominator).
 * No ARIA role on purpose: the panels' existing single role="note" boundaries stay unique.
 */
export function SimulationResultBoundary({ repetitions, detail }: { repetitions: unknown; detail?: string }) {
  return <p className="simulation-result-boundary">
    {SIMULATION_RESULT_BOUNDARY} · {repetitionLabel(repetitions)}{detail ? ` (${detail})` : ""}
  </p>;
}

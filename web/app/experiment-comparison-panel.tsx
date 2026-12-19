"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MIXED_SEASON_SCOPE, sameSimulationInput, type SimulationInputSnapshot } from "./simulation-scenario";
import { ASSUMPTION_FIELDS, CORE_TEAM_IDS, type AssumptionDraft, type AssumptionField, type ExperimentRun } from "./experiment-replay";
import { planBaselineInputs } from "./experiment-baseline-inputs";
import { compareExperimentRuns, freezeBaseline, OUTCOME_STATS, type DraftChange, type OutcomeComparison, type OutcomeStat } from "./experiment-comparison";
import { matchesSuggestion, suggestAssumptions, suggestionValuesText, type AssumptionSuggestion, type TeamSuggestion } from "./draft-assumption-suggestion";
import { RESULT_KIND_NOTE, SuggestionReasons } from "./draft-assumption-suggestion-panel";
import { roleLabel } from "./champion-roles";
import type { RadarReport } from "./radar-types";
import { SimulationResultBoundary } from "./simulation-tool-notice";
import { ExperimentBatchPanel } from "./experiment-batch-panel";
import { ExperimentComparisonSharePanel } from "./experiment-comparison-share-panel";
import { ExperimentComparisonHistoryPanel } from "./experiment-comparison-history-panel";
import { usageAnalytics } from "./usage-analytics";
import "./experiment-comparison-panel.css";

type ExperimentComparisonPanelProps = {
  /** The replay panel's current frozen run (B candidate). */
  run: ExperimentRun;
  /** Minute of `run` currently on screen. */
  shownMinute: number;
  readyInput: SimulationInputSnapshot | null;
  /** Parent's current block (room/restore/loading). Missing → treated as blocked. */
  blocked?: boolean;
  /** Fills only the seed text and the two teams' assumption texts. Missing → load button disabled. */
  onLoadBaselineInputs?: (plan: { seedText: string; drafts: Record<string, AssumptionDraft> }) => void;
  /** LM20b: report for the draft suggestion basis of A and B (display only). Missing → basis not shown. */
  report?: RadarReport | null;
  nameOf?: (championId: string) => string;
};

const sideText = (side: "BLUE" | "RED") => side === "BLUE" ? "블루" : "레드";

/**
 * LM20b: what differs between the A and B drafts, and how the draft suggestion (authored rules) moved
 * each team's assumptions. The suggestion is recomputed from each run's own fixed input; it never
 * re-runs the model. Whether the run used the suggestion or an edited value is stated per team.
 */
export function DraftChangeBasis({ change, baseline, run, report, nameOf, label }: {
  change: DraftChange; baseline: ExperimentRun; run: ExperimentRun; report: RadarReport | null; nameOf: (id: string) => string; label: (sourceId: string) => string;
}) {
  const names = (ids: string[]) => ids.length ? ids.map(nameOf).join(", ") : "없음";
  const sa: AssumptionSuggestion | null = report ? suggestAssumptions(report, baseline.snapshot, nameOf) : null;
  const sb: AssumptionSuggestion | null = report ? suggestAssumptions(report, run.snapshot, nameOf) : null;
  const usedOf = (r: ExperimentRun, sourceId: string) => CORE_TEAM_IDS.map((core) => r.teams[core]).find((team) => team.sourceId === sourceId)?.assumptions ?? null;
  const followed = (used: Record<AssumptionField, number> | null, s: TeamSuggestion) =>
    used ? matchesSuggestion({ lane: String(used.lane), tempo: String(used.tempo), teamfight: String(used.teamfight) }, s) : false;
  return <section className="experiment-comparison-draft" aria-label="밴픽 차이와 가정값 제안 근거">
    <h5>밴픽 차이 (A → B)</h5>
    <p className="experiment-comparison-hint">밴픽은 모델에 직접 들어가지 않습니다. 밴픽이 바뀌면 작성 규칙의 가정값 제안이 바뀌고, 실행에 쓴 가정값을 통해서만 결과가 달라집니다.{change.firstPickChanged ? " 선픽 진영도 다릅니다." : ""}{change.previousGamesChanged ? " 이전 세트 기록도 다릅니다." : ""}</p>
    <ul>{change.teams.map((team) => <li key={team.sourceId} data-source-id={team.sourceId}>
      <b>{label(team.sourceId)}</b>{team.sideA !== team.sideB ? ` (진영 ${sideText(team.sideA)} → ${sideText(team.sideB)})` : ""}
      {" · "}픽 추가 {names(team.picksAdded)} · 픽 제외 {names(team.picksRemoved)} · 밴 추가 {names(team.bansAdded)} · 밴 제외 {names(team.bansRemoved)}
      {team.roles.length > 0 && <> · 역할 변경 {team.roles.map(([role, a, b]) => `${roleLabel[role]} ${nameOf(a)} → ${nameOf(b)}`).join(", ")}</>}
    </li>)}</ul>
    {sa?.ok && sb?.ok ? <div className="experiment-comparison-basis">
      <h5>밴픽에서 나온 가정값 제안 (작성 규칙, 실제 경기에서 측정하지 않음)</h5>
      {change.teams.map((team) => {
        const ta = sa.teams[team.sourceId], tb = sb.teams[team.sourceId];
        if (!ta || !tb) return null;
        const usedA = usedOf(baseline, team.sourceId), usedB = usedOf(run, team.sourceId);
        return <div key={team.sourceId} data-source-id={team.sourceId}>
          <p><b>{label(team.sourceId)}</b> 제안 A {suggestionValuesText(ta)} → B {suggestionValuesText(tb)}
            {" "}<small>(실행 A {followed(usedA, ta) ? "제안값 그대로" : "사용자가 고친 값"} · 실행 B {followed(usedB, tb) ? "제안값 그대로" : "사용자가 고친 값"})</small></p>
          <details><summary>B 제안 이유</summary><SuggestionReasons team={tb} /></details>
          <details><summary>A 제안 이유</summary><SuggestionReasons team={ta} /></details>
        </div>;
      })}
    </div> : <p className="experiment-comparison-hint">현재 분석 자료로 두 실행의 가정값 제안 근거를 다시 만들 수 없어 근거를 표시하지 않습니다.</p>}
  </section>;
}

const fieldLabels: Record<AssumptionField, string> = { lane: "라인", tempo: "운영", teamfight: "한타" };
const statLabels: Record<OutcomeStat, string> = { gold: "가상 골드", kills: "모델 킬", objectives: "가상 오브젝트", base: "기지 내구도" };
const reasonLabel = { BASE_DESTROYED: "기지 내구도 0", TIME_LIMIT: "시간 제한" } as const;
const signed = (value: number) => value > 0 ? `+${value.toLocaleString("ko-KR")}` : value.toLocaleString("ko-KR");

/** Team label by source ID; the ID is added when two teams share a display name. */
function labeler(names: { sourceId: string; name: string }[]) {
  return (sourceId: string) => {
    const name = names.find((team) => team.sourceId === sourceId)?.name ?? sourceId;
    return names.filter((team) => team.name === name).length > 1 ? `${name} (${sourceId})` : name;
  };
}

/**
 * Result numbers of a finished A/B (display only). A and B are one run each on the same seed, so the
 * boundary label states one repetition per side next to the numbers.
 */
export function ExperimentComparisonOutcome({ outcome, seed, label }: { outcome: OutcomeComparison; seed: number; label: (sourceId: string) => string }) {
  return <div className="experiment-comparison-scroll">
    <SimulationResultBoundary repetitions={1} detail={`A·B 가정 각각, 같은 재현 번호 ${seed}`} />
    <table data-testid="experiment-comparison-outcome">
      <caption>가정에 따른 모델 내부 차이 (B − A)</caption>
      <thead><tr><th scope="col">팀</th>{OUTCOME_STATS.map((stat) => <th key={stat} scope="col">{statLabels[stat]}</th>)}</tr></thead>
      <tbody>{outcome.teams.map((team) => <tr key={team.sourceId} data-source-id={team.sourceId}>
        <th scope="row">{label(team.sourceId)}</th>
        {OUTCOME_STATS.map((stat) => <td key={stat} data-stat={stat}>{team.a[stat].toLocaleString("ko-KR")} → {team.b[stat].toLocaleString("ko-KR")} <small>({signed(team.delta[stat])})</small></td>)}
      </tr>)}</tbody>
    </table>
    <p>모델 종료: A {outcome.end.a.minute}분 {reasonLabel[outcome.end.a.reason]} → B {outcome.end.b.minute}분 {reasonLabel[outcome.end.b.reason]} ({signed(outcome.end.minuteDelta)}분). 가상 골드는 실제 골드가 아닙니다.</p>
  </div>;
}

/**
 * Optional A/B of two explicit assumption runs, collapsed by default. A lives only in this
 * component's memory; keeping, replacing or clearing it never changes the draft, run or playback.
 */
export function ExperimentComparisonPanel({ run, shownMinute, readyInput, blocked = true, onLoadBaselineInputs, report = null, nameOf = (id) => id }: ExperimentComparisonPanelProps) {
  const [baseline, setBaseline] = useState<ExperimentRun | null>(null);
  const [message, setMessage] = useState("");
  const [focusRequest, setFocusRequest] = useState(0);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const loadReasonId = `${useId()}-load-reason`;
  const complete = shownMinute >= run.endMinute;
  const isBaseline = baseline?.runId === run.runId;

  // The pressed button may disappear; focus moves to the rendered status message instead of the page.
  useEffect(() => { if (focusRequest) statusRef.current?.focus(); }, [focusRequest]);

  function keep() {
    const kept = freezeBaseline(run, shownMinute);
    if (!kept.ok) { setMessage(kept.message); return; }
    setBaseline(kept.baseline);
    setMessage(`실행 #${kept.baseline.runId}을 기준 A로 보관했습니다. 가정값이나 밴픽을 바꿔 새로 실행한 뒤 끝까지 재생하면 비교합니다.`);
    setFocusRequest((n) => n + 1);
  }
  function clear() {
    setBaseline(null);
    setMessage("기준 A를 해제했습니다. 현재 밴픽·실행·재생은 그대로입니다.");
    setFocusRequest((n) => n + 1);
  }
  /** Numbers only: re-checked against the current props at click time; A, run and playback untouched. */
  function loadBaselineInputs() {
    if (!baseline || !onLoadBaselineInputs) return;
    const plan = planBaselineInputs(baseline, readyInput, blocked);
    if (!plan.ok) { setMessage(plan.message); setFocusRequest((n) => n + 1); return; }
    onLoadBaselineInputs({ seedText: plan.seedText, drafts: plan.drafts });
    setMessage(`기준 A(실행 #${baseline.runId})의 재현 번호와 두 팀 가정값만 입력란에 불러왔습니다. 결과를 보려면 직접 실행하세요.`);
    setFocusRequest((n) => n + 1);
  }
  const loadPlan = baseline ? planBaselineInputs(baseline, readyInput, blocked) : null;
  const loadReason = !baseline ? "" : !onLoadBaselineInputs ? "이 화면에서는 기준 A 가정값 불러오기를 사용할 수 없습니다."
    : loadPlan && !loadPlan.ok ? loadPlan.message : "";

  // LM20b: this panel is the draft-strategy path, so a different draft/role assignment is compared (and shown).
  const comparison = baseline && !isBaseline ? compareExperimentRuns(baseline, run, shownMinute, { allowDraftChange: true }) : null;
  const draftChange = comparison?.ok ? comparison.draftChange ?? null : null;
  // LM22: one count per shown A ↔ B pair (no run, draft or value is sent).
  const comparedPair = comparison?.ok && baseline ? `${baseline.runId}:${run.runId}` : "";
  const countedPair = useRef("");
  useEffect(() => {
    if (!comparedPair || countedPair.current === comparedPair) return;
    countedPair.current = comparedPair;
    usageAnalytics().track("scenario_compared");
  }, [comparedPair]);
  const label = labeler(CORE_TEAM_IDS.map((core) => run.teams[core]));
  const baselineLabel = baseline ? labeler(CORE_TEAM_IDS.map((core) => baseline.teams[core])) : label;
  const bIsEarlier = readyInput ? !sameSimulationInput(run.snapshot, readyInput) : true;

  return <details className="experiment-comparison">
    <summary>고급 · 가정 비교 (기준 A ↔ 실행 B){baseline ? ` · 기준 A 실행 #${baseline.runId}` : ""}</summary>
    <div className="experiment-comparison-body">
      <p className="experiment-comparison-boundary" role="note">같은 팀·로스터·자료·재현 번호에서 가정값(밴픽을 바꿨다면 밴픽에서 나온 가정값 제안 포함)이 다른 두 실행의 <b>모델 내부 차이</b>입니다. {RESULT_KIND_NOTE} 실제 승률·선수 기여도·인과 효과가 아니며, 두 실행은 이 브라우저 화면에만 있어 페이지를 떠나면 사라지며, 비교 요약 글만 복사할 수 있습니다.</p>

      <div className="experiment-comparison-actions">
        {!baseline && <button type="button" disabled={!complete} onClick={keep}>이 실행을 비교 기준 A로 보관</button>}
        {baseline && !isBaseline && <button type="button" disabled={!complete} onClick={keep}>현재 실행 #{run.runId}로 기준 A 바꾸기</button>}
        {baseline && <button type="button" onClick={clear}>기준 A 해제</button>}
        {baseline && <button type="button" className="experiment-comparison-load" disabled={Boolean(loadReason)}
          aria-describedby={loadReason ? loadReasonId : undefined} onClick={loadBaselineInputs}>기준 A의 가정값 불러오기</button>}
      </div>
      {loadReason && <p id={loadReasonId} className="experiment-comparison-hint experiment-comparison-load-reason">{loadReason}</p>}
      {!complete && (!baseline || !isBaseline) && <p className="experiment-comparison-hint">현재 실행을 끝까지 재생하면 {baseline ? "기준을 바꾸거나 결과를 비교할" : "기준 A로 보관할"} 수 있습니다.</p>}
      <p ref={statusRef} tabIndex={-1} className="experiment-comparison-status" role="status">{message}</p>

      {baseline && <div className="experiment-comparison-baseline">
        <h4>기준 A · 실행 #{baseline.runId} · 재현 번호 {baseline.seed}</h4>
        <ul>{CORE_TEAM_IDS.map((core) => {
          const team = baseline.teams[core];
          return <li key={core}><b>{baselineLabel(team.sourceId)}</b> {ASSUMPTION_FIELDS.map((field) => `${fieldLabels[field]} ${team.assumptions[field]}`).join(" · ")}</li>;
        })}</ul>
      </div>}

      {baseline && isBaseline && <p className="experiment-comparison-hint">현재 실행이 기준 A입니다. 가정값이나 밴픽(같은 팀·로스터)을 바꾸고 같은 재현 번호로 새로 실행하면 실행 B로 비교합니다.</p>}

      {comparison && <section className="experiment-comparison-result" aria-label={`기준 A 실행 #${baseline!.runId}와 실행 B #${run.runId} 비교`}>
        <h4>실행 B · #{run.runId}{bIsEarlier ? " · 기존 실행끼리 비교 (B 실행 뒤 현재 밴픽 입력이 바뀌었습니다)" : ""}</h4>
        {!comparison.ok ? <div className="experiment-comparison-refused" role="alert">
          <p>같은 조건이 아니어서 비교하지 않습니다.</p>
          <ul>{comparison.refusals.map((refusal) => <li key={refusal.code}>{refusal.message}</li>)}</ul>
        </div> : <>
          {draftChange && <DraftChangeBasis change={draftChange} baseline={baseline!} run={run} report={report} nameOf={nameOf} label={label} />}
          <p className="experiment-comparison-kind">
            {comparison.changeKind === "NONE" ? (draftChange
              ? "밴픽은 다르지만 실행에 쓴 가정값이 같습니다 · 이 모델은 가정값만 읽으므로 모델 결과 차이는 0입니다."
              : "가정 변경 없음 · 같은 가정·재현 번호이므로 모델 결과 차이는 0입니다.")
              : comparison.changeKind === "SINGLE" ? `가정 1개 변경: ${label(comparison.changes[0].sourceId)} ${fieldLabels[comparison.changes[0].field]} ${comparison.changes[0].a} → ${comparison.changes[0].b}`
              : `가정 ${comparison.changes.length}개 변경 · 여러 가정을 함께 바꿨으므로 차이를 한 가정 탓으로 나눌 수 없습니다.`}
          </p>
          <div className="experiment-comparison-scroll">
            <table>
              <caption>가정값 (A → B)</caption>
              <thead><tr><th scope="col">팀</th>{ASSUMPTION_FIELDS.map((field) => <th key={field} scope="col">{fieldLabels[field]}</th>)}</tr></thead>
              <tbody>{comparison.teams.map((team) => <tr key={team.sourceId} data-source-id={team.sourceId}>
                <th scope="row">{label(team.sourceId)}</th>
                {ASSUMPTION_FIELDS.map((field) => {
                  const cell = team.fields[field];
                  return <td key={field} data-changed={cell.changed || undefined}>{cell.changed ? `${cell.a} → ${cell.b}` : `${cell.a} (같음)`}</td>;
                })}
              </tr>)}</tbody>
            </table>
          </div>
          {comparison.outcome ? <ExperimentComparisonOutcome outcome={comparison.outcome} seed={comparison.seed} label={label} />
            : <p className="experiment-comparison-pending">실행 B 재생이 끝나면 결과 비교를 표시합니다.</p>}
          {comparison.outcome && !draftChange && <ExperimentComparisonHistoryPanel key={`${baseline!.runId}-${run.runId}`} baseline={baseline!} run={run} shownMinute={shownMinute} />}
        </>}
      </section>}

      {/* Summary text, history and batch keep the strict same-draft rule; for a draft A/B they are not offered. */}
      {baseline && draftChange && <p className="experiment-comparison-hint experiment-comparison-draft-limits">밴픽이 다른 A/B는 이 화면 비교만 지원합니다. 비교 요약 복사·자원 흐름 비교·여러 재현 번호 반복은 같은 밴픽 A/B에서만 사용할 수 있습니다.</p>}

      {baseline && !draftChange && (baseline.snapshot.scope === MIXED_SEASON_SCOPE || run.snapshot.scope === MIXED_SEASON_SCOPE
        ? <p className="experiment-mixed-unsupported" role="note">혼합 명단 실행의 A/B는 비교 문구 복사를 지원하지 않습니다(문구에 시즌 선수 문맥을 담지 않음).</p>
        : <ExperimentComparisonSharePanel baseline={baseline} run={run} shownMinute={shownMinute} />)}

      {baseline && !draftChange && <ExperimentBatchPanel baseline={baseline} run={run} shownMinute={shownMinute}
        ready={!isBaseline && !!comparison?.ok && !!comparison.outcome} label={label} />}
    </div>
  </details>;
}

export default ExperimentComparisonPanel;

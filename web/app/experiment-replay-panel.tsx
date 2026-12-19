"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { ROSTER_ROLES, type RosterRole } from "./roster-scenario";
import { MIXED_SEASON_SCOPE, sameSimulationInput, type SimulationInputSnapshot } from "./simulation-scenario";
import {
  ASSUMPTION_FIELDS,
  BASE_MINUTE_MS,
  buildExperimentRun,
  CORE_TEAM_IDS,
  DEFAULT_SEED,
  INITIAL_PLAYBACK,
  MAX_MINUTE,
  NEUTRAL_DRAFT,
  playbackReducer,
  replayFrame,
  sourceTeamOrder,
  SPEEDS,
  validateRunInputs,
  type AssumptionDraft,
  type AssumptionField,
  type CoreTeamId,
  type ExperimentRun,
  type ReplayFrame,
} from "./experiment-replay";
import { ExperimentComparisonPanel } from "./experiment-comparison-panel";
import { eventNavigation } from "./experiment-event-navigation";
import { ExperimentResultSharePanel } from "./experiment-result-share-panel";
import { ExperimentInputLinkPanel } from "./experiment-input-link-panel";
import { ExperimentResourceHistoryPanel } from "./experiment-resource-history-panel";
import { ExperimentEventLogPanel } from "./experiment-event-log-panel";
import { MinimapPanel } from "./minimap-panel";
import "./experiment-replay-panel.css";
import { ExperimentFixedInput } from "./experiment-fixed-input";
import { SimulationResultBoundary } from "./simulation-tool-notice";
import { matchesSuggestion, suggestAssumptions, suggestionDraft, suggestionValuesText } from "./draft-assumption-suggestion";
import { SuggestionBoundary, SuggestionReasons, suggestionUnavailableNote } from "./draft-assumption-suggestion-panel";
import type { RadarReport } from "./radar-types";

type ExperimentReplayPanelProps = {
  /** Parent's current validated readiness snapshot (detached), or null when not ready. */
  readyInput: SimulationInputSnapshot | null;
  /** Room, restore, import or data loading: no new run. */
  blocked: boolean;
  nameOf: (championId: string) => string;
  /**
   * LM20b: the current analysis report. When it is the report fixed in `readyInput`, untouched assumption
   * inputs start from the draft suggestion (authored rules); missing → neutral 0 as before.
   */
  report?: RadarReport | null;
};

const fieldLabels: Record<AssumptionField, string> = { lane: "라인", tempo: "운영", teamfight: "한타" };
// Plain-language effect of each assumption inside the abstract model only (no coefficients, no real stats).
const fieldHelp: Record<AssumptionField, string> = {
  lane: "가상 골드가 분마다 늘어나는 양에 반영됩니다.",
  tempo: "가상 골드 증가와 모델 교전 판정 양쪽에 반영됩니다.",
  teamfight: "모델 교전 판정에 반영됩니다.",
};
const roleLabels: Record<RosterRole, string> = { TOP: "탑", JUNGLE: "정글", MID: "미드", BOTTOM: "바텀", SUPPORT: "서포터" };
const sideLabel = (side: "BLUE" | "RED") => side === "BLUE" ? "블루" : "레드";
const reasonLabel = { BASE_DESTROYED: "모델 기지 내구도 0", TIME_LIMIT: `${MAX_MINUTE}분 제한 도달 (기지 내구도·가상 골드 비교)` } as const;
const draftsEqual = (a: AssumptionDraft, b: Record<AssumptionField, number>) =>
  ASSUMPTION_FIELDS.every((field) => Number(a[field]) === b[field] && a[field].trim() !== "");

/** Shown model numbers of one run (display only): boundary + repetitions label right above the numbers. */
export function ExperimentReplayStates({ run, frame }: { run: ExperimentRun; frame: ReplayFrame }) {
  return <>
    <SimulationResultBoundary repetitions={1} detail={`재현 번호 ${run.seed} 한 개로 실행한 결과`} />
    <div className="experiment-replay-states">{CORE_TEAM_IDS.map((core) => {
      const team = run.teams[core];
      const state = frame.states[core];
      return <div key={core} className={`experiment-replay-state ${team.sideAtRun.toLowerCase()}`} data-core={core}>
        <h4>{team.name}</h4>
        <dl>
          <div><dt>가상 골드 <small>(실제 골드 아님)</small></dt><dd data-stat="gold">{state.gold.toLocaleString("ko-KR")}</dd></div>
          <div><dt>모델 킬</dt><dd data-stat="kills">{state.kills}</dd></div>
          <div><dt>가상 오브젝트</dt><dd data-stat="objectives">{state.objectives}</dd></div>
          <div><dt>기지 내구도</dt><dd data-stat="base">{state.base}/100</dd></div>
        </dl>
        <meter min={0} max={100} value={state.base} aria-label={`${team.name} 모델 기지 내구도`} />
      </div>;
    })}</div>
  </>;
}

/** Model-internal end of one run, or the pending note before the end is shown. */
export function ExperimentReplayOutcome({ run, frame }: { run: ExperimentRun; frame: ReplayFrame }) {
  return frame.outcome ? <p className="experiment-replay-outcome" role="status">
    <b>모델 내부 결과:</b> {run.teams[frame.outcome.winner].name} · {frame.outcome.minute}분 · {reasonLabel[frame.outcome.reason]}. 사용자 가정과 작성 규칙의 결과이며 실제 승패·승률 예측이 아닙니다.
  </p> : <p className="experiment-replay-pending">재생이 끝나면 모델 내부 결과를 표시합니다.</p>;
}

/**
 * Assumption experiment on the fixed draft input. Runs the abstract manager model once per explicit
 * click; playback, seek and speed only change what part of the frozen run is shown.
 */
export function ExperimentReplayPanel({ readyInput, blocked, nameOf, report = null }: ExperimentReplayPanelProps) {
  const [seedText, setSeedText] = useState(DEFAULT_SEED);
  const [drafts, setDrafts] = useState<Record<string, AssumptionDraft>>({});
  const [run, setRun] = useState<ExperimentRun | null>(null);
  const [runError, setRunError] = useState("");
  const [playback, dispatch] = useReducer(playbackReducer, INITIAL_PLAYBACK);
  const runCounter = useRef(0);

  // Single display timer. Cleared on pause, seek, speed change, new run and unmount.
  useEffect(() => {
    if (!playback.playing || playback.runId === null) return;
    const runId = playback.runId;
    const timer = setTimeout(() => dispatch({ type: "TICK", runId }), BASE_MINUTE_MS / playback.speed);
    return () => clearTimeout(timer);
  }, [playback.playing, playback.cursor, playback.speed, playback.runId]);

  const order = readyInput ? sourceTeamOrder(readyInput) : null;
  // Draft suggestion (pure, authored rules). Only computed with a report; refused when it is not the fixed one.
  const suggestion = useMemo(() => readyInput && report ? suggestAssumptions(report, readyInput, nameOf) : null, [readyInput, report, nameOf]);
  const suggested = (id: string) => suggestion?.ok ? suggestion.teams[id] ?? null : null;
  const currentDrafts: Record<string, AssumptionDraft> = {};
  // A team the user has not edited follows the current draft's suggestion; an edited team keeps its text.
  if (order) for (const id of order) {
    const team = suggested(id);
    currentDrafts[id] = Object.hasOwn(drafts, id) ? drafts[id] : team ? suggestionDraft(team) : { ...NEUTRAL_DRAFT };
  }
  const validation = validateRunInputs(readyInput, seedText, currentDrafts);
  const canRun = Boolean(readyInput) && !blocked && validation.ok;

  const frame = useMemo(() => run ? replayFrame(run, playback.runId === run.runId ? playback.cursor : 0) : null, [run, playback.runId, playback.cursor]);
  const navigation = useMemo(() => run && frame ? eventNavigation(run, frame.minute) : null, [run, frame]);
  // PAUSE then SEEK: the existing SEEK keeps playing, so stop first to show a held position.
  const jumpTo = (minute: number | null) => {
    if (minute === null) return;
    dispatch({ type: "PAUSE" });
    dispatch({ type: "SEEK", minute });
  };
  const sameInput = run && readyInput ? sameSimulationInput(run.snapshot, readyInput) : false;
  const sameAssumptions = run && sameInput && validation.ok && run.seed === validation.seed &&
    CORE_TEAM_IDS.every((core) => draftsEqual(currentDrafts[run.teams[core].sourceId], run.teams[core].assumptions));

  function edit(teamId: string, field: AssumptionField, value: string) {
    // The first edit of a team starts from what the inputs show (the suggestion, if any), not from neutral.
    const base = currentDrafts[teamId] ?? NEUTRAL_DRAFT;
    setDrafts((current) => ({ ...current, [teamId]: { ...(Object.hasOwn(current, teamId) ? current[teamId] : base), [field]: value } }));
  }

  /** Back to the current draft's suggestion: the team follows the suggestion again (no run). */
  function applySuggestion(teamId: string) {
    setDrafts((current) => {
      if (!Object.hasOwn(current, teamId)) return current;
      const next = { ...current };
      delete next[teamId];
      return next;
    });
  }

  /** Link apply / baseline A load: only the two teams' assumption texts and the seed text. No run, no other state. */
  function applyAssumptionInputs(plan: { seedText: string; drafts: Record<string, AssumptionDraft> }) {
    setSeedText(plan.seedText);
    setDrafts((current) => ({ ...current, ...plan.drafts }));
  }

  function execute() {
    if (!canRun) return;
    const next = buildExperimentRun(runCounter.current + 1, readyInput, seedText, currentDrafts);
    if (!next.ok) { setRunError(next.issues.map((issue) => issue.message).join(" ")); return; }
    runCounter.current = next.run.runId;
    setRunError("");
    setRun(next.run);
    dispatch({ type: "LOAD", runId: next.run.runId, endMinute: next.run.endMinute });
  }

  const issueOf = (teamId: string | undefined, field: string) => validation.ok ? "" :
    validation.issues.filter((issue) => issue.field === field && issue.teamId === teamId).map((issue) => issue.message).join(" ");
  const blockMessage = blocked ? "방 연결·파일 복원·자료 로딩 중에는 새 실행을 할 수 없습니다."
    : !readyInput ? "위 시뮬레이션 입력 준비가 완료되어야 실행할 수 있습니다 (밴픽 20개·로스터 10명·역할 10개)." : "";
  const seedIssue = issueOf(undefined, "seed");
  const teamOf = (core: CoreTeamId) => run!.teams[core];

  return <section className="experiment-replay" lang="ko" aria-labelledby="experiment-replay-title">
    <header>
      <h3 id="experiment-replay-title">이 밴픽으로 가상 경기 돌려 보기</h3>
      <p className="experiment-replay-boundary" role="note">사용자 가정에 따른 추상 모델 실행입니다. 실제 LoL 승률이나 실제 경기 재현이 아니며, 챔피언·선수·시즌 기록은 모델 계산에 들어가지 않습니다. 밴픽은 아래 가정값 제안(작성 규칙, 고칠 수 있음)을 통해서만 반영됩니다.</p>
    </header>
    <details className="experiment-replay-help">
      <summary>모델 설명</summary>
      <p>팀마다 라인·운영·한타 값(-1~1, 0이 보통)과 재현 번호를 넣으면 정해진 규칙(assumption-manager-v1)으로 한 번 돌립니다. 가상 골드·가상 오브젝트는 실제 경기 수치가 아니고, 결과는 저장되지 않아 페이지를 떠나면 사라집니다.</p>
      <p>끝까지 본 뒤 요약 글과 가정값·재현 번호만 담은 링크를 복사할 수 있습니다. 실행 원본·밴픽·선수·역할·분석자료는 링크에 들어가지 않습니다.</p>
    </details>
    {run?.snapshot.scope === MIXED_SEASON_SCOPE
      ? <p className="experiment-mixed-unsupported" role="note">현재·시즌 선수 혼합 실행은 가정값 링크를 만들지 않습니다. 링크는 명단·시즌 문맥을 담지 않아 받는 쪽에서 같은 조건을 재현할 수 없습니다.</p>
      : <ExperimentInputLinkPanel run={run} shownMinute={frame ? frame.minute : null} readyInput={readyInput} blocked={blocked} onApply={applyAssumptionInputs} />}

    {/* The parser is the single authority; native constraint checks must never silently block a valid run. */}
    <form className="experiment-replay-inputs" noValidate onSubmit={(event) => { event.preventDefault(); execute(); }} aria-label="실험 가정 입력">
      {suggestion && (suggestion.ok ? <SuggestionBoundary />
        : <p className="draft-suggestion-unavailable" role="status">
          {suggestionUnavailableNote(suggestion.message, (order ?? []).filter((id) => Object.hasOwn(drafts, id)).length)}</p>)}
      {order && readyInput ? <div className="experiment-replay-teams">{order.map((id) => {
        const side = readyInput.draft.teams.BLUE.id === id ? "BLUE" : "RED";
        const name = readyInput.draft.teams[side].name;
        return <fieldset key={id} className={`experiment-replay-team ${side.toLowerCase()}`}>
          <legend>{name} <small>현재 {sideLabel(side)}</small></legend>
          {ASSUMPTION_FIELDS.map((field) => {
            const issue = issueOf(id, field);
            const inputId = `experiment-${field}-${id}`.replace(/[^A-Za-z0-9_-]/g, "_");
            return <div key={field} className="experiment-replay-field">
              <label htmlFor={inputId}>{fieldLabels[field]}</label>
              <input id={inputId} type="number" inputMode="decimal" min={-1} max={1} step="any" value={currentDrafts[id][field]}
                aria-invalid={issue ? true : undefined} aria-describedby={`${inputId}-help${issue ? ` ${inputId}-issue` : ""}`}
                onChange={(event) => edit(id, field, event.target.value)} />
              <small id={`${inputId}-help`} className="experiment-replay-field-help">{fieldHelp[field]}</small>
              {issue && <small id={`${inputId}-issue`} className="experiment-replay-issue">{issue}</small>}
            </div>;
          })}
          {(() => {
            const team = suggested(id);
            if (!team) return null;
            const same = matchesSuggestion(currentDrafts[id], team);
            return <div className="draft-suggestion" data-source-id={id}>
              <p><b>밴픽 제안:</b> {suggestionValuesText(team)} <small>({same ? "입력값 = 제안값" : "입력값이 현재 밴픽 제안과 다름"})</small></p>
              {!same && <button type="button" onClick={() => applySuggestion(id)}>현재 밴픽 제안값으로 채우기</button>}
              <details>
                <summary>제안 이유 (작성 규칙, 실제 경기에서 측정하지 않음)</summary>
                <SuggestionReasons team={team} />
              </details>
            </div>;
          })()}
        </fieldset>;
      })}</div> : null}
      <div className="experiment-replay-run">
        <div className="experiment-replay-field">
          <label htmlFor="experiment-seed">재현 번호</label>
          <input id="experiment-seed" type="number" inputMode="numeric" min={0} max={4294967295} step={1} value={seedText}
            aria-invalid={seedIssue ? true : undefined} aria-describedby={`experiment-seed-help${seedIssue ? " experiment-seed-issue" : ""}`}
            onChange={(event) => setSeedText(event.target.value)} />
          <small id="experiment-seed-help">같은 번호와 가정값이면 언제나 같은 흐름이 나옵니다. 번호를 바꾸면 우연 요소만 달라집니다.</small>
          {seedIssue && <small id="experiment-seed-issue" className="experiment-replay-issue">{seedIssue}</small>}
        </div>
        <button type="submit" disabled={!canRun}>{run ? "현재 입력으로 새 실행" : "가상 경기 실행"}</button>
      </div>
      {blockMessage && <p className="experiment-replay-blocked" role="status">{blockMessage}</p>}
      {runError && <p role="alert">{runError}</p>}
    </form>

    {run && frame && <section className="experiment-replay-result" aria-label="가상 경기 재생">
      <div className="experiment-replay-identity" role="status">
        <b>실행 #{run.runId}</b>{" · "}
        {sameInput ? (sameAssumptions ? "현재 밴픽 입력·가정값과 같음" : "현재 밴픽 입력과 같음 · 가정값/재현 번호 입력란은 이 실행과 다름")
          : "기존 실행 · 실행 뒤 현재 밴픽 입력이 바뀌었습니다 (아래는 실행 당시 고정 입력)"}
      </div>
      <details className="experiment-replay-fixed">
        <summary>고급 · 실행에 고정한 입력 보기</summary>
        <p>실행 당시 블루 {run.snapshot.draft.teams.BLUE.name} · 레드 {run.snapshot.draft.teams.RED.name} · {run.snapshot.draft.games.length + 1}세트 · 패치 {run.snapshot.patch} · 재현 번호 {run.seed}</p>
        <ul>{CORE_TEAM_IDS.map((core) => {
          const team = teamOf(core);
          return <li key={core}><b>{team.name}</b> ({sideLabel(team.sideAtRun)}) 라인 {team.assumptions.lane} · 운영 {team.assumptions.tempo} · 한타 {team.assumptions.teamfight}
            <small>참고 고정 맥락(모델 직접 미사용, 가정값 제안 규칙의 근거):{ROSTER_ROLES.map((role) => `${roleLabels[role]} ${nameOf(run.snapshot.roles[team.sourceId][role])}`).join(" · ")}</small></li>;
        })}</ul>
        <ExperimentFixedInput snapshot={run.snapshot} nameOf={nameOf} />
      </details>

      <div className="experiment-replay-controls" role="group" aria-label="재생 조작">
        {playback.playing
          ? <button type="button" onClick={() => dispatch({ type: "PAUSE" })}>일시정지</button>
          : <button type="button" onClick={() => dispatch({ type: "PLAY" })}>{frame.complete ? "처음부터 재생" : "재생"}</button>}
        <button type="button" onClick={() => dispatch({ type: "RESET" })}>처음</button>
        <button type="button" disabled={frame.complete} onClick={() => dispatch({ type: "STEP" })}>한 단계 (+1분)</button>
        <span className="experiment-replay-speed" role="group" aria-label="표시 속도">{SPEEDS.map((speed) =>
          <button key={speed} type="button" aria-pressed={playback.speed === speed} onClick={() => dispatch({ type: "SPEED", speed })}>{speed}x</button>)}
        </span>
      </div>
      <label className="experiment-replay-seek">
        <span>모델 시각 {frame.minute}분 <small>(최대 {MAX_MINUTE}분 척도)</small></span>
        <input type="range" min={0} max={MAX_MINUTE} step={1} value={frame.minute} aria-valuetext={`${frame.minute}분`}
          onChange={(event) => dispatch({ type: "SEEK", minute: Number(event.target.value) })} />
      </label>
      {navigation && <details className="experiment-replay-event-nav">
        <summary>사건 단위로 이동</summary>
        <p>고정 실행의 표시 위치만 이동하며 다시 계산하지 않습니다.</p>
        <div className="experiment-replay-controls" role="group" aria-label="사건 단위 이동">
          <button type="button" disabled={navigation.previousMinute === null} onClick={() => jumpTo(navigation.previousMinute)}>이전 사건</button>
          <button type="button" disabled={navigation.nextMinute === null} onClick={() => jumpTo(navigation.nextMinute)}>다음 사건</button>
          <button type="button" disabled={navigation.endMinute === null || frame.minute >= navigation.endMinute} onClick={() => jumpTo(navigation.endMinute)}>결과까지 이동</button>
        </div>
      </details>}

      {/* LM34: same playback cursor as the time bar; event clicks pause and seek it (no re-run). */}
      <MinimapPanel key={run.runId} run={run} minute={frame.minute} nameOf={nameOf} onSeek={jumpTo} />

      <ExperimentReplayStates run={run} frame={frame} />
      <ExperimentResourceHistoryPanel run={run} shownMinute={frame.minute} />

      <ExperimentEventLogPanel runId={run.runId} log={frame.log} nameOf={(actor) => teamOf(actor as CoreTeamId).name} />

      <ExperimentReplayOutcome run={run} frame={frame} />
      <ExperimentResultSharePanel run={run} shownMinute={frame.minute} nameOf={nameOf} />
    </section>}
    {run && frame && <ExperimentComparisonPanel run={run} shownMinute={frame.minute} readyInput={readyInput}
      blocked={blocked} onLoadBaselineInputs={applyAssumptionInputs} report={report} nameOf={nameOf} />}
  </section>;
}

export default ExperimentReplayPanel;

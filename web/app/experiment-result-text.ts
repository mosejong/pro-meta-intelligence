import { isManagerInput, SIMULATION_RULESET, type ManagerAssumptions, type ManagerState } from "./simulation-core";
import { ASSUMPTION_FIELDS, CORE_TEAM_IDS, isTrustedRun, MAX_MINUTE, type CoreTeamId, type ExperimentRun } from "./experiment-replay";
import { parseRosterObservationShape } from "./roster-observation-context";
import { ROSTER_ROLES, type RosterRole } from "./roster-scenario";
import { MIXED_SEASON_SCOPE, simulationInputKey } from "./simulation-scenario";

/**
 * Plain Korean text of one completed, frozen assumption experiment (pure).
 *
 * Reads only what the run already computed: `run.result` winner/reason/minute/states plus
 * `run.teams`, `run.input` and `run.snapshot`. It never runs the model, rebuilds a replay frame or
 * builds a comparison. For a current-only run, champions, players and records are not part of this text (its
 * output is unchanged). For a mixed CURRENT/SEASON run (scope MIXED_SEASON_V1) the frozen reference context is
 * added in full: ten players (current: player ID and observed team; season: card ID and season), the fixed role
 * champions and the report/catalog cutoffs, as-of, digests and context key, all from the run's own snapshot
 * (never the latest report or catalog). IDs, digests and times are printed whole, never shortened. Any field that
 * is malformed or inconsistent (unknown/contradictory scope, a card or reference that does not match the roster,
 * a missing context) refuses the whole text; there is no partial copy.
 */

export type ResultTextRefusal = "NOT_COMPLETE" | "INVALID_RUN" | "INVALID_RESULT" | "INVALID_TEXT" | "TOO_LONG";
export type ResultTextOutcome = { ok: true; text: string } | { ok: false; reason: ResultTextRefusal };

export const RESULT_TEXT_BOUNDARY =
  "사용자 가정과 작성 규칙에 따른 모델 내부 결과이며 실제 LoL 승패·승률 예측이 아닙니다. 실제 선수·챔피언·룬·아이템 효과는 반영하지 않았습니다.";
export const MAX_FIELD_CHARS = 40;
export const MAX_RESULT_TEXT_CHARS = 2000;
/** Separate cap for the mixed text: ten players with full IDs, champions and four 64-hex digests fit well within it. */
export const MAX_MIXED_RESULT_TEXT_CHARS = 6000;
export const MIXED_RESULT_TEXT_BOUNDARY =
  "명단·밴픽은 고정 참고 문맥이며 선수·챔피언·시즌 효과나 실제 승률은 계산하지 않았습니다. 모델은 팀 가정·재현 번호·정해진 규칙만 사용했습니다. 이 글은 실행을 복원하는 링크가 아닙니다.";
export type ResultTextOptions = { nameOf?: (championId: string) => string };

const fieldLabels: Record<(typeof ASSUMPTION_FIELDS)[number], string> = { lane: "라인", tempo: "운영", teamfight: "한타" };
const reasonLabels = { BASE_DESTROYED: "모델 기지 내구도 0", TIME_LIMIT: `${MAX_MINUTE}분 제한 도달 (기지 내구도·가상 골드 비교)` } as const;
const sideLabels = { BLUE: "블루", RED: "레드" } as const;
const ISO_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;
// C0/C1 controls (incl. newlines) and bidi embedding/override/isolate/mark characters.
const UNSAFE_CHARS = /[\p{Cc}؜‎‏‪-‮⁦-⁩]/gu;

class Refuse extends Error { constructor(readonly reason: ResultTextRefusal) { super(reason); } }
const refuse = (reason: ResultTextRefusal): never => { throw new Refuse(reason); };
const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

/** One line of display text: unsafe characters removed, whitespace collapsed, capped. Empty → refuse. */
export function cleanField(value: unknown): string {
  if (typeof value !== "string") return refuse("INVALID_TEXT");
  const cleaned = value.replace(UNSAFE_CHARS, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return refuse("INVALID_TEXT");
  const chars = Array.from(cleaned);
  return chars.length > MAX_FIELD_CHARS ? `${chars.slice(0, MAX_FIELD_CHARS - 1).join("")}…` : cleaned;
}

const groupDigits = (value: number) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const nonNegativeInteger = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function checkState(value: unknown): ManagerState {
  if (!isObject(value)) return refuse("INVALID_RESULT");
  const { gold, kills, objectives, base } = value;
  if (!nonNegativeInteger(gold) || !nonNegativeInteger(kills) || !nonNegativeInteger(objectives) ||
    !nonNegativeInteger(base) || base > 100) return refuse("INVALID_RESULT");
  return { gold, kills, objectives, base };
}

const sameAssumptions = (a: unknown, b: ManagerAssumptions) =>
  isObject(a) && ASSUMPTION_FIELDS.every((field) => a[field] === b[field]);

const roleLabels: Record<RosterRole, string> = { TOP: "탑", JUNGLE: "정글", MID: "미드", BOTTOM: "바텀", SUPPORT: "서포터" };
const ID_TEXT = /^[A-Za-z0-9:_.@#-]{1,160}$/;
const HEX64 = /^[0-9a-f]{64}$/;
/** `source_id@version#hash` entries of the frozen basis; printed whole. */
const SOURCE_VERSION = /^[A-Za-z0-9:_.@#-]{1,256}$/;
/** An identifier printed whole: never cleaned or shortened, so it cannot look like another context. */
function exactId(value: unknown): string {
  return typeof value === "string" && ID_TEXT.test(value) ? value : refuse("INVALID_TEXT");
}
function exactTime(value: unknown): string {
  return typeof value === "string" && ISO_WITH_ZONE.test(value) && Number.isFinite(Date.parse(value)) ? value : refuse("INVALID_TEXT");
}

/** The mixed reference-context lines, from the run's own frozen snapshot only. Any mismatch refuses. */
function mixedLines(snapshot: Record<string, unknown>, fixed: { side: "BLUE" | "RED"; sourceId: string; name: string }[], nameOf: (id: string) => string): string[] {
  const mixed = snapshot.mixed;
  if (!isObject(mixed) || !Array.isArray(mixed.cards)) return refuse("INVALID_RUN");
  const context = parseRosterObservationShape(mixed.context);
  if (!context) return refuse("INVALID_RUN");
  const draft = snapshot.draft as Record<string, unknown>;
  const roster = isObject(draft.roster) && isObject(draft.roster.teams) ? draft.roster.teams : refuse("INVALID_RUN");
  const roles = isObject(snapshot.roles) ? snapshot.roles : refuse("INVALID_RUN");
  const pair = fixed.map((team) => team.sourceId).sort();
  if (context.team_ids[0] !== pair[0] || context.team_ids[1] !== pair[1]) return refuse("INVALID_RUN");
  if (context.report_cutoff !== snapshot.cutoff) return refuse("INVALID_RUN");
  const cards = mixed.cards as unknown[];
  const usedCards = new Set<number>();
  const sources = snapshot.sourceVersions;
  if (!Array.isArray(sources) || sources.length === 0 || !sources.every((source) => typeof source === "string" && SOURCE_VERSION.test(source))) return refuse("INVALID_TEXT");
  const lines = [
    "",
    "[혼합 명단 · 고정 참고 문맥]",
    MIXED_RESULT_TEXT_BOUNDARY,
    `분석 자료 기준 시각 ${exactTime(context.report_cutoff)} · 시즌 자료 기준 시각 ${exactTime(context.catalog_cutoff)} · 준비 시각 ${exactTime(context.analysis_as_of)}`,
    `분석 자료 digest ${context.report_evidence_digest}`,
    `시즌 자료 ID ${context.catalog_id}`,
    `시즌 자료 provenance ${context.catalog_provenance_digest}`,
    `관측 문맥 키 ${context.context_key}`,
    `분석 자료 출처 버전 ${(sources as string[]).join(" · ")}`,
  ];
  for (const digest of [context.report_evidence_digest, context.catalog_id, context.catalog_provenance_digest, context.context_key]) if (!HEX64.test(digest)) return refuse("INVALID_TEXT");
  for (const team of fixed) {
    const teamRoster = isObject(roster[team.sourceId]) ? roster[team.sourceId] as Record<string, unknown> : refuse("INVALID_RUN");
    const teamRoles = isObject(roles[team.sourceId]) ? roles[team.sourceId] as Record<string, unknown> : refuse("INVALID_RUN");
    lines.push("", `${team.name} (실행 당시 ${sideLabels[team.side]}) · 팀 ID ${exactId(team.sourceId)}`);
    for (const role of ROSTER_ROLES) {
      const slot = context.teams[team.sourceId]?.[role];
      const live = teamRoster[role];
      const championId = exactId(teamRoles[role]);
      const champion = `챔피언 ${cleanField(nameOf(championId))} [${championId}]`;
      if (!slot) return refuse("INVALID_RUN");
      if (slot.kind === "CURRENT") {
        if (!isObject(live) || live.source_team_id !== slot.source_team_id || live.player_id !== slot.player_id) return refuse("INVALID_RUN");
        lines.push(`- ${roleLabels[role]}: 현재 선수 ${cleanField(live.player_name)} (선수 ID ${exactId(slot.player_id)} · 관측 팀 ${cleanField(live.source_team_name)} [${exactId(slot.source_team_id)}]) · ${champion}`);
      } else {
        if (live !== null) return refuse("INVALID_RUN");
        const matches = cards.map((card, i) => [card, i] as const).filter(([card]) => isObject(card) && card.team_id === team.sourceId && card.role === role);
        if (matches.length !== 1) return refuse("INVALID_RUN");
        const [card, index] = matches[0] as [Record<string, unknown>, number];
        if (card.card_id !== slot.card_id || card.player_id !== slot.player_id || typeof card.season !== "number" || !Number.isInteger(card.season)) return refuse("INVALID_RUN");
        // The fixed observed team(s) of the card, as frozen with the run; empty or malformed refuses.
        if (!Array.isArray(card.team_names) || card.team_names.length === 0) return refuse("INVALID_TEXT");
        const teamsOfCard = (card.team_names as unknown[]).map(cleanField).join("·");
        usedCards.add(index);
        lines.push(`- ${roleLabels[role]}: 시즌 선수 ${cleanField(card.player_name)} (${card.season} 시즌 · 관측 팀 ${teamsOfCard} · 카드 ID ${exactId(slot.card_id)} · 선수 ID ${exactId(slot.player_id)}) · ${champion}`);
      }
    }
  }
  // Every frozen card must belong to a SEASON slot; extra or duplicate cards refuse.
  if (usedCards.size !== cards.length) return refuse("INVALID_RUN");
  return lines;
}

function build(run: ExperimentRun, shownMinute: number, options: ResultTextOptions = {}): string {
  if (!isObject(run)) return refuse("INVALID_RUN");
  const { runId, seed, endMinute, input, result, teams, snapshot } = run as unknown as Record<string, unknown>;
  if (typeof runId !== "number" || !Number.isSafeInteger(runId) || runId < 1) return refuse("INVALID_RUN");
  if (typeof endMinute !== "number" || !Number.isSafeInteger(endMinute) || endMinute < 1 || endMinute > MAX_MINUTE) return refuse("INVALID_RUN");
  // Only the end of the run may be copied: before it the outcome is still hidden on screen.
  if (typeof shownMinute !== "number" || !Number.isFinite(shownMinute) || shownMinute < endMinute) return refuse("NOT_COMPLETE");

  if (!isManagerInput(input) || input.seed !== seed) return refuse("INVALID_RUN");
  if (!CORE_TEAM_IDS.every((core, i) => input.teams[i].id === core)) return refuse("INVALID_RUN");
  if (!isObject(snapshot) || !isObject(snapshot.draft) || !isObject(snapshot.draft.teams) || !isObject(teams)) return refuse("INVALID_RUN");
  // Scope consistency (same canonical check as runs and comparisons): unknown or contradictory scopes refuse.
  try { simulationInputKey(snapshot as unknown as ExperimentRun["snapshot"]); } catch { return refuse("INVALID_RUN"); }
  const mixedScope = snapshot.scope === MIXED_SEASON_SCOPE;
  // A mixed text claims the run's frozen reference context, so only an in-page run made (and frozen) by the explicit
  // run itself is accepted: a copy, JSON round trip or edited object is refused. Nothing is registered or restored here.
  // Current-only text keeps its existing acceptance unchanged.
  if (mixedScope && !isTrustedRun(run)) return refuse("INVALID_RUN");
  const draftTeams = snapshot.draft.teams;

  const fixed = CORE_TEAM_IDS.map((core, i) => {
    const team = teams[core];
    if (!isObject(team) || team.core !== core || typeof team.sourceId !== "string" || !team.sourceId) return refuse("INVALID_RUN");
    const side: "BLUE" | "RED" = team.sideAtRun === "BLUE" ? "BLUE" : team.sideAtRun === "RED" ? "RED" : refuse("INVALID_RUN");
    const sideTeam = draftTeams[side];
    if (!isObject(sideTeam) || sideTeam.id !== team.sourceId || sideTeam.name !== team.name) return refuse("INVALID_RUN");
    // The assumptions printed must be exactly the ones the model was given.
    if (!sameAssumptions(team.assumptions, input.teams[i].assumptions)) return refuse("INVALID_RUN");
    return { core, side, sourceId: team.sourceId, name: cleanField(team.name), assumptions: input.teams[i].assumptions };
  });
  if (fixed[0].sourceId >= fixed[1].sourceId || fixed[0].side === fixed[1].side) return refuse("INVALID_RUN");

  if (!isObject(result) || result.ruleset !== SIMULATION_RULESET || input.ruleset !== SIMULATION_RULESET) return refuse("INVALID_RESULT");
  // The result's own recorded input is required and must match the run input exactly.
  const resultInput = result.input;
  if (!isManagerInput(resultInput) || resultInput.ruleset !== input.ruleset || resultInput.seed !== input.seed ||
    !CORE_TEAM_IDS.every((core, i) => resultInput.teams[i].id === core && sameAssumptions(resultInput.teams[i].assumptions, input.teams[i].assumptions))) return refuse("INVALID_RESULT");
  if (result.minute !== endMinute) return refuse("INVALID_RESULT");
  const winner = result.winner;
  if (winner !== "team_a" && winner !== "team_b") return refuse("INVALID_RESULT");
  const reason = result.reason;
  if (reason !== "BASE_DESTROYED" && reason !== "TIME_LIMIT") return refuse("INVALID_RESULT");
  if (!isObject(result.states)) return refuse("INVALID_RESULT");
  const resultStates = result.states;
  const states = Object.fromEntries(CORE_TEAM_IDS.map((core) => [core, checkState(resultStates[core])])) as Record<CoreTeamId, ManagerState>;
  const loser: CoreTeamId = winner === "team_a" ? "team_b" : "team_a";
  // Outcome must agree with the authored end rule; a contradiction refuses the whole text.
  if (reason === "BASE_DESTROYED" && (states[loser].base !== 0 || states[winner].base === 0)) return refuse("INVALID_RESULT");
  if (reason === "TIME_LIMIT") {
    // Authored time-limit rule: base × 1000 + model resource, tie to team_a.
    const score = (core: CoreTeamId) => states[core].base * 1000 + states[core].gold;
    const expected: CoreTeamId = score("team_a") >= score("team_b") ? "team_a" : "team_b";
    if (endMinute !== MAX_MINUTE || states.team_a.base === 0 || states.team_b.base === 0 || winner !== expected) return refuse("INVALID_RESULT");
  }

  const patch = cleanField(snapshot.patch);
  const cutoffRaw = snapshot.cutoff;
  if (typeof cutoffRaw !== "string" || !ISO_WITH_ZONE.test(cutoffRaw) || !Number.isFinite(Date.parse(cutoffRaw))) return refuse("INVALID_TEXT");
  const cutoff = cleanField(cutoffRaw);
  const nameOfCore = (core: CoreTeamId) => fixed[CORE_TEAM_IDS.indexOf(core)].name;
  const mixed = mixedScope ? mixedLines(snapshot, fixed, options.nameOf ?? ((id) => id)) : [];

  const lines = [
    `[가상 경기 요약] 실행 #${runId}`,
    "실행 당시 고정 기록입니다. 현재 화면의 입력란과 다를 수 있습니다.",
    `패치 ${patch} · 자료 기준 시각 ${cutoff} · 고정 재현 번호 ${seed} · 규칙 ${SIMULATION_RULESET}`,
    ...(mixedScope ? [`모델 ${exactId(snapshot.model)}`] : []),
    ...mixed,
    "",
    "팀 가정 (-1~1, 0 중립)",
    ...fixed.map((team) => `- ${team.name} (실행 당시 ${sideLabels[team.side]}): ${ASSUMPTION_FIELDS.map((field) => `${fieldLabels[field]} ${String(team.assumptions[field])}`).join(" · ")}`),
    "",
    `모델 종료: ${endMinute}분 · ${reasonLabels[reason]}`,
    `모델 내부 승자: ${nameOfCore(winner)}`,
    ...CORE_TEAM_IDS.map((core) => {
      const s = states[core];
      return `- ${nameOfCore(core)}: 가상 골드 ${groupDigits(s.gold)} · 모델 킬 ${s.kills} · 가상 오브젝트 ${s.objectives} · 기지 내구도 ${s.base}/100`;
    }),
    "",
    RESULT_TEXT_BOUNDARY,
  ];
  const text = lines.join("\n");
  if (text.length > (mixedScope ? MAX_MIXED_RESULT_TEXT_CHARS : MAX_RESULT_TEXT_CHARS)) return refuse("TOO_LONG");
  return text;
}

/** Text for a frozen run at the shown minute. Before the run's end, or for any malformed run, refuses. */
export function buildExperimentResultText(run: ExperimentRun, shownMinute: number, options: ResultTextOptions = {}): ResultTextOutcome {
  try {
    return { ok: true, text: build(run, shownMinute, options) };
  } catch (error) {
    return { ok: false, reason: error instanceof Refuse ? error.reason : "INVALID_RUN" };
  }
}

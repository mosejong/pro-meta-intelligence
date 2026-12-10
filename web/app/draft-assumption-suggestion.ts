import { championKey, roleLabel, teamPicks } from "./champion-roles";
import { buildDraftComparisonSnapshot, evidenceIdentityOf } from "./draft-comparison";
import type { DraftSelection, DraftSide } from "./draft-agent";
import { ASSUMPTION_FIELDS, sourceTeamOrder, type AssumptionDraft, type AssumptionField } from "./experiment-replay";
import type { OpponentTeam, RadarReport } from "./radar-types";
import { ROSTER_ROLES, type RosterRole } from "./roster-scenario";
import type { ManagerAssumptions } from "./simulation-core";
import { ASSUMPTION_SUGGESTION_RULES, simulationInputKey, type SimulationInputSnapshot } from "./simulation-scenario";

/**
 * LM20a: draft → default assumption suggestion (pure, authored rules). Wired to the screen in LM20b
 * (`experiment-replay-panel.tsx`, `experiment-comparison-panel.tsx`).
 *
 * The model (`assumption-manager-v1`) still reads only the three assumptions per team. This module turns
 * the fixed draft of one run into *suggested* starting values for those assumptions, with a reason line per
 * rule, so a different draft can lead to different assumptions (and therefore a different model result)
 * through the user's visible, editable inputs — never silently inside the model.
 *
 * Only data that already exists is used: the user's explicit role assignment, the current set's picks and
 * bans, the roster players fixed in the input, and the analysis report fixed in the same input (team
 * `priority_picks`, player `player_profiles` champions). There is no champion class data (melee, dive, …) in
 * the repository, so no rule uses one. Every coefficient is an authored rule step of 0.1 with a cap; none was
 * measured or fitted on real games. Same report + same snapshot → same suggestion (no randomness, no clock).
 */

/** Same string as the scenario file record (`assumption_suggestion_rules`, manager-scenario v2). */
export const SUGGESTION_RULES_VERSION: typeof ASSUMPTION_SUGGESTION_RULES = ASSUMPTION_SUGGESTION_RULES;
export const SUGGESTION_COEFFICIENT_NOTE = "계수는 작성 규칙이며 실제 경기에서 측정하지 않았습니다.";
export const VERIFIED_PREDICTION_NOTE = "실제 경기에서 검증된 예측값: 검증된 예측 없음";

export type SuggestionRule = "PLAYER_OBSERVED" | "OWN_PRIORITY_PICKED" | "OWN_PRIORITY_BANNED" | "OPPONENT_PRIORITY_BANNED" | "OPPONENT_PRIORITY_PICKED";
/** Authored rule table: field, sign and cap (in rule steps of 0.1). Not measured on real games. */
type RuleSpec = Readonly<{ field: AssumptionField; sign: 1 | -1; cap: number }>;
const ruleTable: Record<SuggestionRule, RuleSpec> = {
  PLAYER_OBSERVED: { field: "lane", sign: 1, cap: 5 },
  OWN_PRIORITY_PICKED: { field: "tempo", sign: 1, cap: 3 },
  OWN_PRIORITY_BANNED: { field: "tempo", sign: -1, cap: 3 },
  OPPONENT_PRIORITY_BANNED: { field: "teamfight", sign: 1, cap: 3 },
  OPPONENT_PRIORITY_PICKED: { field: "teamfight", sign: -1, cap: 3 },
};
for (const spec of Object.values(ruleTable)) Object.freeze(spec);
export const SUGGESTION_RULE_TABLE: Readonly<Record<SuggestionRule, RuleSpec>> = Object.freeze(ruleTable);
/** One rule step in tenths (0.1). */
const STEP_TENTHS = 1;
/** Longest champion/player id read from the report (same bound as role validation). */
const MAX_ID_LENGTH = 80;

/** One champion that triggered a rule; `role` only when it came from the role assignment. */
export type SuggestionItem = { champion: string; role?: RosterRole; detail?: string };
export type SuggestionReason = {
  rule: SuggestionRule;
  field: AssumptionField;
  /** Applied change to the field (after the cap), multiple of 0.1. */
  delta: number;
  /** Matches found before the cap. */
  count: number;
  capped: boolean;
  items: SuggestionItem[];
  text: string;
};
export type TeamSuggestion = { sourceId: string; name: string; assumptions: ManagerAssumptions; reasons: SuggestionReason[] };
export type AssumptionSuggestion =
  | { ok: true; rules: typeof SUGGESTION_RULES_VERSION; teams: Record<string, TeamSuggestion> }
  | { ok: false; message: string };

export const assumptionFieldLabels: Readonly<Record<AssumptionField, string>> = Object.freeze({ lane: "라인", tempo: "운영", teamfight: "한타" });
const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const tenthsText = (tenths: number) => (tenths / 10).toFixed(1);
const validId = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= MAX_ID_LENGTH;
/** Positive safe-integer game count, otherwise 0 (NaN, infinite, negative, fractional or non-number rows are skipped). */
const gamesOf = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : 0;

type PriorityRow = { key: string; games: number };
type ReportTeam = { priority: PriorityRow[]; players: Map<string, { name: string; champions: Map<string, number> }> };

/** Defensive read of the report rows the rules use; malformed rows are skipped, never guessed. */
function readTeams(report: unknown): Map<string, ReportTeam> | null {
  if (!isObject(report) || !isObject(report.opponent_prep) || !Array.isArray(report.opponent_prep.teams)) return null;
  const teams = new Map<string, ReportTeam>();
  for (const team of report.opponent_prep.teams) {
    if (!isObject(team) || typeof team.team_id !== "string" || teams.has(team.team_id)) continue;
    const priority: PriorityRow[] = [];
    for (const row of Array.isArray(team.priority_picks) ? team.priority_picks : []) {
      if (!isObject(row) || !validId(row.champion_id)) continue;
      const games = gamesOf(row.game_count);
      const key = championKey(row.champion_id);
      // First valid row of a champion wins, so a later duplicate never changes the count.
      if (games && !priority.some((item) => item.key === key)) priority.push({ key, games });
    }
    const players = new Map<string, { name: string; champions: Map<string, number> }>();
    for (const profile of Array.isArray(team.player_profiles) ? team.player_profiles : []) {
      if (!isObject(profile) || !validId(profile.player_id) || players.has(profile.player_id)) continue;
      const champions = new Map<string, number>();
      for (const row of Array.isArray(profile.champions) ? profile.champions : []) {
        if (!isObject(row) || !validId(row.champion_id)) continue;
        const games = gamesOf(row.game_count);
        const key = championKey(row.champion_id);
        if (games && !champions.has(key)) champions.set(key, games);
      }
      const name = typeof profile.player_name === "string" && profile.player_name ? profile.player_name : profile.player_id;
      players.set(profile.player_id, { name, champions });
    }
    teams.set(team.team_id, { priority, players });
  }
  return teams;
}

const bansOf = (selections: readonly DraftSelection[], side: DraftSide) =>
  selections.filter((item) => isObject(item) && item.kind === "BAN" && item.side === side && validId(item.champion_id))
    .sort((left, right) => left.slot - right.slot).map((item) => item.champion_id);

/** Champions of `list` (in order, once each) that are in the team's priority picks. */
function priorityHits(list: readonly string[], priority: PriorityRow[]): { champion: string; games: number }[] {
  const seen = new Set<string>();
  const hits: { champion: string; games: number }[] = [];
  for (const champion of list) {
    const key = championKey(champion);
    if (seen.has(key)) continue;
    seen.add(key);
    const row = priority.find((item) => item.key === key);
    if (row) hits.push({ champion, games: row.games });
  }
  return hits;
}

function reason(rule: SuggestionRule, items: SuggestionItem[], nameOf: (id: string) => string, teamName: string, opponentName: string): SuggestionReason | null {
  if (!items.length) return null;
  const { field, sign, cap } = SUGGESTION_RULE_TABLE[rule];
  const steps = Math.min(items.length, cap);
  const tenths = sign * steps * STEP_TENTHS;
  const delta = tenths / 10;
  const list = items.map((item) => `${item.role ? `${roleLabel[item.role]} ` : ""}${nameOf(item.champion)}${item.detail ? ` — ${item.detail}` : ""}`).join(", ");
  const subject = {
    PLAYER_OBSERVED: `${teamName}: 배정 선수가 분석 자료에서 쓴 기록이 있는 챔피언 ${items.length}개`,
    OWN_PRIORITY_PICKED: `${teamName}: 팀 우선 픽 ${items.length}개 확보`,
    OWN_PRIORITY_BANNED: `${teamName}: 팀 우선 픽 ${items.length}개가 ${opponentName} 밴에 막힘`,
    OPPONENT_PRIORITY_BANNED: `${teamName}: ${opponentName} 우선 픽 ${items.length}개를 밴`,
    OPPONENT_PRIORITY_PICKED: `${teamName}: ${opponentName} 쪽이 자기 우선 픽 ${items.length}개 확보`,
  }[rule];
  const capped = items.length > cap;
  const text = `${subject} (${list}) → ${assumptionFieldLabels[field]} 가정 ${sign > 0 ? "+" : "−"}${tenthsText(steps * STEP_TENTHS)}${capped ? ` (최대 ${tenthsText(cap * STEP_TENTHS)}까지만 반영)` : ""}`;
  return { rule, field, delta, count: items.length, capped, items, text };
}

/**
 * Suggested assumptions for both teams of a fixed input. Refused (no guess) when the report content is not the
 * one fixed in the snapshot, the draft or role assignment does not replay under the draft rules, either team is
 * missing from the report, or the snapshot is malformed. Never throws.
 */
export function suggestAssumptions(report: RadarReport | null | undefined, snapshot: SimulationInputSnapshot | null | undefined,
  nameOf: (championId: string) => string = (id) => id): AssumptionSuggestion {
  try {
    if (!isObject(report) || !isObject(snapshot)) return { ok: false, message: "밴픽 입력이 준비되지 않아 가정값을 제안하지 않습니다." };
    // Shape/scope only (this builds a key and throws on unknown scopes or missing parts); it does not validate the draft.
    simulationInputKey(snapshot);
    const order = sourceTeamOrder(snapshot);
    if (!order) return { ok: false, message: "두 팀 ID가 올바르지 않아 가정값을 제안하지 않습니다." };
    // A fresh copy: `evidenceIdentityOf` caches per object, so an in-place edit of `report` after the input was fixed
    // would otherwise still match the old identity. Identity and every rule read below use this same copy.
    const fixed: RadarReport = structuredClone(report);
    if (evidenceIdentityOf(fixed) !== snapshot.evidenceIdentity) {
      return { ok: false, message: "현재 분석 자료가 이 입력에 고정된 자료와 달라 가정값을 제안하지 않습니다." };
    }
    const { draft } = snapshot;
    // Re-validate the fixed draft with the existing comparison replay (order, duplicates, fearless locks, both teams
    // in the report) and the roles against this set's own picks. Rosters are not re-captured (mixed inputs keep SEASON
    // slots outside the report); a roster player missing from the report simply triggers no rule.
    const prepTeams: unknown = fixed.opponent_prep?.teams;
    const teamOf = (id: string) => Array.isArray(prepTeams)
      ? (prepTeams as OpponentTeam[]).find((team) => isObject(team) && team.team_id === id) ?? null : null;
    const replay = buildDraftComparisonSnapshot({ report: fixed, blueTeam: teamOf(draft.teams.BLUE.id), redTeam: teamOf(draft.teams.RED.id),
      selections: draft.selections, games: draft.games, firstPickSide: draft.firstPickSide, roster: null, roles: snapshot.roles });
    if (!replay.ok || replay.snapshot.evidenceIdentity !== snapshot.evidenceIdentity || !replay.snapshot.roles
      || replay.snapshot.teams.BLUE.id !== draft.teams.BLUE.id || replay.snapshot.teams.RED.id !== draft.teams.RED.id) {
      return { ok: false, message: "밴픽·역할 배정이 규칙에 맞지 않아 가정값을 제안하지 않습니다." };
    }
    const reportTeams = readTeams(fixed);
    if (!reportTeams || !order.every((id) => reportTeams.has(id))) {
      return { ok: false, message: "분석 자료에 두 팀 기록이 없어 가정값을 제안하지 않습니다." };
    }
    // Rules read the replayed (validated, detached) selections and roles, never the caller's arrays.
    const selections = replay.snapshot.selections;
    const validRoles = replay.snapshot.roles;
    const sideOf = (id: string): DraftSide => draft.teams.BLUE.id === id ? "BLUE" : "RED";
    const label = typeof nameOf === "function"
      ? (id: string) => { const text = nameOf(id); return typeof text === "string" && text ? text : id; }
      : (id: string) => id;
    const teams: Record<string, TeamSuggestion> = {};
    for (const id of order) {
      const side = sideOf(id), opponentSide: DraftSide = side === "BLUE" ? "RED" : "BLUE";
      const opponentId = draft.teams[opponentSide].id;
      const name = draft.teams[side].name, opponentName = draft.teams[opponentSide].name;
      const own = reportTeams.get(id), opponent = reportTeams.get(opponentId);
      const picks = teamPicks(selections, side), opponentPicks = teamPicks(selections, opponentSide);
      const bans = bansOf(selections, side), opponentBans = bansOf(selections, opponentSide);

      const observed: SuggestionItem[] = [];
      for (const role of ROSTER_ROLES) {
        const champion = validRoles[id]?.[role];
        const slot = draft.roster.teams[id]?.[role];
        if (!validId(champion) || !slot) continue;
        const player = reportTeams.get(slot.source_team_id)?.players.get(slot.player_id);
        const games = player?.champions.get(championKey(champion));
        if (player && games) observed.push({ champion, role, detail: `${player.name} 관측 ${games}경기` });
      }
      const asItems = (hits: { champion: string; games: number }[]) => hits.map((hit) => ({ champion: hit.champion, detail: `팀 기록 ${hit.games}경기` }));
      const reasons = [
        reason("PLAYER_OBSERVED", observed, label, name, opponentName),
        reason("OWN_PRIORITY_PICKED", own ? asItems(priorityHits(picks, own.priority)) : [], label, name, opponentName),
        reason("OWN_PRIORITY_BANNED", own ? asItems(priorityHits(opponentBans, own.priority)) : [], label, name, opponentName),
        reason("OPPONENT_PRIORITY_BANNED", opponent ? asItems(priorityHits(bans, opponent.priority)) : [], label, name, opponentName),
        reason("OPPONENT_PRIORITY_PICKED", opponent ? asItems(priorityHits(opponentPicks, opponent.priority)) : [], label, name, opponentName),
      ].filter((item): item is SuggestionReason => item !== null);
      // Sum in integer tenths so the values are exact one-decimal numbers (0.1 + 0.2 never becomes 0.30000000000000004).
      const tenths: Record<AssumptionField, number> = { lane: 0, tempo: 0, teamfight: 0 };
      for (const item of reasons) tenths[item.field] += Math.round(item.delta * 10);
      const value = (field: AssumptionField) => { const v = Math.max(-10, Math.min(10, tenths[field])) / 10; return v === 0 ? 0 : v; };
      teams[id] = { sourceId: id, name, assumptions: { lane: value("lane"), tempo: value("tempo"), teamfight: value("teamfight") }, reasons };
    }
    return { ok: true, rules: SUGGESTION_RULES_VERSION, teams };
  } catch {
    return { ok: false, message: "입력 형식이 올바르지 않아 가정값을 제안하지 않습니다." };
  }
}

/** Input texts of a team suggestion (the existing assumption inputs take text). */
export function suggestionDraft(team: TeamSuggestion): AssumptionDraft {
  return Object.fromEntries(ASSUMPTION_FIELDS.map((field) => [field, String(team.assumptions[field])])) as AssumptionDraft;
}

/** True when the input texts parse to exactly the suggested values. */
export function matchesSuggestion(draft: AssumptionDraft | undefined, team: TeamSuggestion): boolean {
  return isObject(draft) && ASSUMPTION_FIELDS.every((field) =>
    typeof draft[field] === "string" && draft[field].trim() !== "" && Number(draft[field]) === team.assumptions[field]);
}

/** Signed display of one value: `+0.2`, `−0.1` (minus sign U+2212), `0`. */
export const signedValue = (value: number) => value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : "0";

/** Display text of the suggested values, e.g. `라인 +0.2 · 운영 −0.1 · 한타 0`. */
export function suggestionValuesText(team: Pick<TeamSuggestion, "assumptions">): string {
  return ASSUMPTION_FIELDS.map((field) => `${assumptionFieldLabels[field]} ${signedValue(team.assumptions[field])}`).join(" · ");
}

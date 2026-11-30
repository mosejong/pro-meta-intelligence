import { championKey, type ChampionRoles } from "./champion-roles";
import { buildDraftComparisonSnapshot, compareDraftSnapshots, type DraftComparisonSnapshot, type DraftComparisonTeam } from "./draft-comparison";
import { fearlessLocks, type DraftActionKind, type DraftGame, type DraftSelection, type DraftSide } from "./draft-agent";
import type { DraftPositionRecord } from "./draft-position-session";
import { buildDraftResultReport, observeDraftChampion, type DraftChampionObservation } from "./draft-result-report";
import type { OpponentTeam, RadarReport } from "./radar-types";
import { ROSTER_ROLES, type RosterRole } from "./roster-scenario";

/**
 * "이 픽 바꾸기" original (원안) vs changed draft (수정안), separate from the general A/B baseline.
 *
 * The original is captured once, when the change starts: the 20 selections (replay-validated), the explicit user
 * roles of that moment (validated position record, possibly partial, or none) and the observation of every slot
 * under that report. Everything is detached and frozen, so later report, roster or role edits never reach it.
 * The roster is not captured and stays out of scope. Comparison happens only when the changed draft is complete
 * and uses the same analysis data; it lists every changed pick/ban slot of both teams with existing observation
 * counts, denominators, observed roles and evidence, plus the user's assigned role separately. No win rate,
 * ranking, score change or causal effect is computed, and unknown observations are never shown as zero.
 */
export type PickChangeOrigin = Readonly<{
  snapshot: DraftComparisonSnapshot;
  /** Observation of each of the 20 slots at capture time, keyed by `slotKey`. */
  observations: Readonly<Record<string, DraftChampionObservation>>;
  /** Explicit user roles at capture time (validated record); null = none recorded. */
  positions: DraftPositionRecord | null;
}>;

export type PickChangeInput = {
  report: RadarReport;
  blueTeam: OpponentTeam | null;
  redTeam: OpponentTeam | null;
  selections: DraftSelection[];
  games: DraftGame[];
  firstPickSide: DraftSide;
  /** Validated explicit roles (normalizeDraftPositions output) or null. Never inferred. */
  positions: DraftPositionRecord | null;
};

export type PickChangeSlot = {
  champion_id: string;
  observation: DraftChampionObservation;
  /** Role the user explicitly assigned to this champion; null = not assigned / no record. */
  assigned_role: RosterRole | null;
};
export type PickChangeRow = {
  side: DraftSide; kind: DraftActionKind; slot: number; turn_a: number; turn_b: number;
  team: DraftComparisonTeam;
  other: DraftComparisonTeam;
  a: PickChangeSlot; b: PickChangeSlot;
};
export type PickChangeComparison =
  | { ok: false; reason: "INCOMPLETE" | "EVIDENCE" | "INVALID"; message: string }
  | {
    ok: true;
    rows: PickChangeRow[];
    unchangedCount: number;
    firstPickChanged: boolean;
    positions: { a: boolean; b: boolean };
  };

const slotKey = (selection: Pick<DraftSelection, "side" | "kind" | "slot">) => `${selection.side}-${selection.kind}-${selection.slot}`;

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const item of Object.values(value as Record<string, unknown>)) deepFreeze(item);
    Object.freeze(value);
  }
  return value;
}

function observeAll(report: RadarReport, snapshot: DraftComparisonSnapshot) {
  const observations: Record<string, DraftChampionObservation> = {};
  for (const selection of snapshot.selections) {
    const acting = snapshot.teams[selection.side].id;
    const other = snapshot.teams[selection.side === "BLUE" ? "RED" : "BLUE"].id;
    const observation = observeDraftChampion(report, acting, other, selection.champion_id);
    if (!observation) return null;
    observations[slotKey(selection)] = observation;
  }
  return observations;
}

/**
 * One detached capture of the caller's input. The evidence identity is cached per report object, so identity and
 * observations must both come from this same fresh copy: a caller object mutated in place after an earlier
 * capture would otherwise keep its old cached identity while its counts changed.
 */
function detach(input: PickChangeInput): PickChangeInput {
  return structuredClone({ report: input.report, blueTeam: input.blueTeam, redTeam: input.redTeam, selections: input.selections,
    games: input.games, firstPickSide: input.firstPickSide, positions: input.positions });
}

/** Snapshot without roster/roles (roles are kept as the separate, possibly partial position record). */
function snapshotOf(input: PickChangeInput) {
  const { report, blueTeam, redTeam, selections, games, firstPickSide } = input;
  const built = buildDraftComparisonSnapshot({ report, blueTeam, redTeam, selections, games, firstPickSide, roster: null, roles: null });
  if (!built.ok) return built;
  // The existing result report must accept the same draft (same replay rules) before anything is shown.
  const result = buildDraftResultReport({ report, blueTeam, redTeam, selections, previousPicks: fearlessLocks(games), firstPickSide });
  if (result.status !== "READY") return { ok: false as const, message: "완료한 밴픽을 리포트로 확인하지 못했습니다." };
  return built;
}

export function capturePickChangeOrigin(input: PickChangeInput): { ok: true; origin: PickChangeOrigin } | { ok: false; message: string } {
  try {
    input = detach(input);
    const built = snapshotOf(input);
    if (!built.ok) return built;
    const observations = observeAll(input.report, built.snapshot);
    if (!observations) return { ok: false, message: "원안의 관측 기록을 확인하지 못했습니다." };
    return { ok: true, origin: deepFreeze({
      snapshot: built.snapshot,
      observations,
      positions: input.positions && Object.keys(input.positions).length ? input.positions : null,
    }) };
  } catch {
    return { ok: false, message: "원안을 기록하지 못했습니다." };
  }
}

function assignedRole(positions: DraftPositionRecord | null, teamId: string, championId: string): RosterRole | null {
  const roles: ChampionRoles | undefined = positions?.[teamId]?.roles;
  if (!roles) return null;
  const key = championKey(championId);
  return ROSTER_ROLES.find((role) => roles[role] && championKey(roles[role]!) === key) ?? null;
}

/** Compare the frozen original with the current draft; refused before completion or across analysis data. */
export function comparePickChange(origin: PickChangeOrigin, current: PickChangeInput): PickChangeComparison {
  if (!Array.isArray(current.selections) || current.selections.length !== 20) {
    return { ok: false, reason: "INCOMPLETE", message: "수정안을 끝까지 완료하면 원안과 비교할 수 있어요." };
  }
  try { current = detach(current); } catch { return { ok: false, reason: "INVALID", message: "현재 밴픽을 확인하지 못했습니다." }; }
  const built = snapshotOf(current);
  if (!built.ok) return { ok: false, reason: "INVALID", message: built.message };
  const diff = compareDraftSnapshots(origin.snapshot, built.snapshot);
  if (!diff.ok) {
    return origin.snapshot.evidenceIdentity !== built.snapshot.evidenceIdentity
      ? { ok: false, reason: "EVIDENCE", message: "원안을 기록할 때와 분석 자료(패치·기준 시각·모델·출처)가 달라 비교하지 않아요." }
      : { ok: false, reason: "INVALID", message: diff.message };
  }
  if (diff.teamChanges.length) return { ok: false, reason: "INVALID", message: "원안과 팀·진영이 달라 픽 바꾸기 비교가 아니에요." };
  const observations = observeAll(current.report, built.snapshot);
  if (!observations) return { ok: false, reason: "INVALID", message: "수정안의 관측 기록을 확인하지 못했습니다." };
  const positions = current.positions && Object.keys(current.positions).length ? current.positions : null;
  const rows = diff.changes.map(({ before, after }): PickChangeRow => {
    const team = built.snapshot.teams[before.side];
    const a = origin.observations[slotKey(before)];
    const b = observations[slotKey(after)];
    return { side: before.side, kind: before.kind, slot: before.slot, turn_a: before.turn, turn_b: after.turn, team: { ...team },
      other: { ...built.snapshot.teams[before.side === "BLUE" ? "RED" : "BLUE"] },
      a: { champion_id: before.champion_id, observation: structuredClone(a), assigned_role: before.kind === "PICK" ? assignedRole(origin.positions, origin.snapshot.teams[before.side].id, before.champion_id) : null },
      b: { champion_id: after.champion_id, observation: structuredClone(b), assigned_role: after.kind === "PICK" ? assignedRole(positions, team.id, after.champion_id) : null } };
  });
  return { ok: true, rows, unchangedCount: diff.unchangedCount, firstPickChanged: diff.firstPickChanged,
    positions: { a: origin.positions !== null, b: positions !== null } };
}

import { championAssetId } from "./champion-assets";
import { championKey, emptyChampionRoles, teamPicks, type ChampionRoles } from "./champion-roles";
import type { DraftSelection, DraftSide } from "./draft-agent";
import type { OpponentTeam } from "./radar-types";
import { ROSTER_ROLES, type RosterRole } from "./roster-scenario";

export type DraftPosition = {
  role: RosterRole;
  champion_id: string | null;
  selection: DraftSelection | null;
  source: "ASSIGNED" | "SUGGESTED" | "EMPTY";
  observed_roles: RosterRole[];
};

function ownPickMap(picks: readonly string[]) {
  const result = new Map<string, string>();
  for (const id of picks) {
    if (typeof id !== "string" || !id.trim()) continue;
    const key = championKey(id);
    if (!result.has(key)) result.set(key, championAssetId(id));
  }
  return result;
}

/** Keep only own picks, retaining the first explicit role in roster order for duplicates. */
export function reconcileChampionRoles(current: ChampionRoles, picks: string[]): ChampionRoles {
  const own = ownPickMap(picks);
  const result = emptyChampionRoles();
  const used = new Set<string>();
  for (const role of ROSTER_ROLES) {
    const value = current[role];
    if (typeof value !== "string") continue;
    const key = championKey(value);
    const id = own.get(key);
    if (id && !used.has(key)) {
      result[role] = id;
      used.add(key);
    }
  }
  return result;
}

/** Invalid champion/role requests return an unchanged copy. Valid requests also prune stale refs. */
export function moveChampionRole(current: ChampionRoles, championId: string, role: RosterRole | null, picks: string[]): ChampionRoles {
  const own = ownPickMap(picks);
  const id = typeof championId === "string" ? own.get(championKey(championId)) : undefined;
  if (!id || (role !== null && !ROSTER_ROLES.includes(role))) return { ...current };
  const result = reconcileChampionRoles(current, picks);
  const source = ROSTER_ROLES.find((position) => result[position] !== null && championKey(result[position]!) === championKey(id));
  if (source === role) return result;
  if (source) result[source] = role === null ? null : result[role];
  if (role !== null) result[role] = id;
  return result;
}

/** League-wide role evidence of one champion (e.g. radar entries); a weaker tie-breaker than the team's own records. */
export type RoleEvidence = { champion_id: string; role: string; count: number };

/** Per-value cap so a sum of five values can never overflow to Infinity. */
const COUNT_CAP = 1_000_000;
const positiveCount = (count: unknown) => typeof count === "number" && Number.isFinite(count) && count > 0 ? Math.min(count, COUNT_CAP) : 0;
const rosterRole = (raw: unknown): RosterRole | null => {
  const role = raw === "ADC" ? "BOTTOM" : raw;
  return ROSTER_ROLES.includes(role as RosterRole) ? role as RosterRole : null;
};

/**
 * LM28: the most natural whole-team assignment of `keys` (in pick order) to the free `roles`. Score is compared
 * lexicographically: the team's own observed game counts first, league-wide evidence second. Ties keep the first
 * assignment found by the depth-first search (the first pick tries roles in roster order, then the next pick, ...),
 * so the result is deterministic. This is not "the earlier pick gets its best role": with equal scores the earlier
 * pick takes the earliest free roster role. At most 5! = 120 assignments are tried.
 */
function bestAssignment(keys: readonly string[], roles: readonly RosterRole[], teamScore: (key: string, role: RosterRole) => number,
  globalScore: (key: string, role: RosterRole) => number): Map<string, RosterRole> {
  let best: { team: number; global: number; map: Map<string, RosterRole> } | null = null;
  const current = new Map<string, RosterRole>();
  const used = new Set<RosterRole>();
  const walk = (index: number, team: number, global: number) => {
    if (index === keys.length) {
      if (!best || team > best.team || (team === best.team && global > best.global)) best = { team, global, map: new Map(current) };
      return;
    }
    for (const role of roles) {
      if (used.has(role)) continue;
      used.add(role);
      current.set(keys[index], role);
      walk(index + 1, team + teamScore(keys[index], role), global + globalScore(keys[index], role));
      current.delete(keys[index]);
      used.delete(role);
    }
  };
  if (keys.length <= roles.length) walk(0, 0, 0);
  return (best as { map: Map<string, RosterRole> } | null)?.map ?? new Map();
}

/**
 * Board of one team. Explicit assignments (`ASSIGNED`) are kept; every other confirmed own pick that the user did not
 * explicitly clear is placed by the AI recommendation (`SUGGESTED`, LM28) so that all five roles fill as picks arrive.
 * Suggestions are never persisted here; callers decide whether to use them as effective roles.
 */
export function buildDraftPositionBoard({ team, side, selections, assignments, unassigned: clearedPicks = [], roleEvidence = [] }: {
  team: OpponentTeam | null;
  side: DraftSide;
  selections: readonly DraftSelection[];
  assignments: ChampionRoles;
  /** Explicitly cleared picks must not be suggested again. */
  unassigned?: readonly string[];
  /** Optional league-wide evidence used only to break ties of the team's own records. */
  roleEvidence?: readonly RoleEvidence[];
}): { positions: DraftPosition[]; unassigned: Array<{ selection: DraftSelection; observed_roles: RosterRole[] }>; canConfirm: boolean } {
  const picks = teamPicks(selections, side);
  const own = ownPickMap(picks);
  const confirmed = new Map<string, DraftSelection>();
  for (const selection of [...selections].sort((a, b) => a.slot - b.slot || a.turn - b.turn)) {
    if (selection.kind !== "PICK" || selection.side !== side) continue;
    const key = championKey(selection.champion_id);
    if (own.has(key) && !confirmed.has(key)) confirmed.set(key, selection);
  }
  const suppressed = new Set(clearedPicks.filter((id): id is string => typeof id === "string").map(championKey));
  // Team's own observed records: role set (display) and summed game counts per role (score).
  const hints = new Map<string, Map<RosterRole, number>>();
  const add = (target: Map<string, Map<RosterRole, number>>, id: unknown, rawRole: unknown, rawCount: unknown, merge: (a: number, b: number) => number) => {
    const role = rosterRole(rawRole);
    const count = positiveCount(rawCount);
    if (typeof id !== "string" || !id.trim() || !role || count <= 0) return;
    const key = championKey(id);
    const roles = target.get(key) ?? new Map<RosterRole, number>();
    roles.set(role, merge(roles.get(role) ?? 0, count));
    target.set(key, roles);
  };
  const sum = (a: number, b: number) => Math.min(a + b, COUNT_CAP);
  // Collections that are not arrays (broken saved/loaded data) are treated as empty instead of being iterated.
  const list = <T,>(value: readonly T[] | null | undefined): readonly T[] => Array.isArray(value) ? value : [];
  for (const row of list(team?.priority_picks)) add(hints, row?.champion_id, row?.role, row?.game_count, sum);
  for (const player of list(team?.player_profiles)) {
    for (const row of list(player?.champions)) add(hints, row?.champion_id, player.role, row?.game_count, sum);
  }
  // League-wide evidence: one value per champion and role (the largest), as in the champion info panel.
  const league = new Map<string, Map<RosterRole, number>>();
  for (const row of Array.isArray(roleEvidence) ? roleEvidence : []) add(league, row?.champion_id, row?.role, row?.count, Math.max);
  const observed = (key: string) => ROSTER_ROLES.filter((role) => hints.get(key)?.has(role));
  const explicit = reconcileChampionRoles(assignments, picks);
  const used = new Set(Object.values(explicit).filter((id): id is string => id !== null).map(championKey));
  const pending = [...confirmed].filter(([key]) => !used.has(key) && !suppressed.has(key)).map(([key]) => key);
  const freeRoles = ROSTER_ROLES.filter((role) => !explicit[role]);
  const recommended = bestAssignment(pending, freeRoles, (key, role) => hints.get(key)?.get(role) ?? 0, (key, role) => league.get(key)?.get(role) ?? 0);
  const recommendedAt = new Map([...recommended].map(([key, role]) => [role, key]));
  for (const key of recommended.keys()) used.add(key);
  const positions: DraftPosition[] = ROSTER_ROLES.map((role) => {
    const id = explicit[role];
    if (id) return { role, champion_id: id, selection: confirmed.get(championKey(id))!, source: "ASSIGNED", observed_roles: observed(championKey(id)) };
    const key = recommendedAt.get(role);
    if (key) return { role, champion_id: own.get(key)!, selection: confirmed.get(key)!, source: "SUGGESTED", observed_roles: observed(key) };
    return { role, champion_id: null, selection: null, source: "EMPTY", observed_roles: [] };
  });
  const unassigned = [...confirmed].filter(([key]) => !used.has(key)).map(([key, selection]) => ({ selection, observed_roles: observed(key) }));
  return { positions, unassigned, canConfirm: confirmed.size === ROSTER_ROLES.length && unassigned.length === 0 && positions.every((position) => position.selection !== null) };
}

/** LM28: the roles the board shows (explicit + AI recommendation) and which of them are AI recommendations. */
export function effectivePositions(board: { positions: readonly DraftPosition[] }): { roles: ChampionRoles; recommended: RosterRole[] } {
  const roles = emptyChampionRoles();
  const recommended: RosterRole[] = [];
  for (const position of board.positions) {
    if (!ROSTER_ROLES.includes(position.role)) continue;
    roles[position.role] = position.champion_id;
    if (position.source === "SUGGESTED" && position.champion_id) recommended.push(position.role);
  }
  return { roles, recommended };
}

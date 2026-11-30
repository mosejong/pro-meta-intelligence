import { championKey, poolBasis, slotEvidence, type PoolBasis, type PoolChampion, type PoolSelection, type SlotEvidence } from "./player-pool-evidence";
import type { LiveRoster } from "./roster-comparison";
import { rosterIndexOf } from "./roster-comparison";
import type { RadarReport } from "./radar-types";
import { basisKey, pairKey, rosterBasis, type RosterRole } from "./roster-scenario";
import type { TeamSeasonSlots } from "./season-player-cards";
import type { DraftSide } from "./draft-agent";

/**
 * Optional "내 배정 선수의 관측 목록" view of the draft picker (draft-pool-candidates v1).
 *
 * For the acting team of the current turn and one chosen roster slot (role), it resolves the slot's actual
 * CURRENT assignment from the roster editor by (source team ID, player ID) only — never by name — and reuses
 * `slotEvidence` (same profile lookup, list state, lock states). The records are the player's SOURCE team
 * observations: a virtually moved player's record is never this team's record. A season player's slot and the
 * friend room are out of scope; a missing roster, empty slot, unresolved player or empty list returns NO_DATA so
 * the picker falls back to the normal full search. Each candidate is mapped to the picker's own champion id; it
 * can only stage a pending card through the existing chooser. Pure: inputs are never mutated, nothing is ranked
 * or scored, and the automatic opponent never reads it.
 */
export type PoolCandidate = PoolChampion & {
  /** The picker's champion id for this candidate; null when the champion list has no such champion. */
  picker_id: string | null;
};
export type PoolCandidateNoData = "NO_ROSTER" | "BASIS_MISMATCH" | "EMPTY_SLOT" | "UNRESOLVED" | "EMPTY_LIST";
export type PoolCandidateView =
  | { status: "OUT_OF_SCOPE"; reason: "ROOM" | "NO_TURN" | "SEASON_SLOT" }
  | { status: "NO_DATA"; reason: PoolCandidateNoData; team_id: string; role: RosterRole }
  | { status: "READY"; team_id: string; role: RosterRole; evidence: SlotEvidence; basis: PoolBasis; candidates: PoolCandidate[] };

export function draftPoolCandidates(input: {
  report: RadarReport;
  roster: LiveRoster | null;
  blueTeamId: string;
  redTeamId: string;
  turnSide: DraftSide | null;
  role: RosterRole;
  selections: readonly PoolSelection[];
  previousPicks: readonly string[];
  roomActive: boolean;
  seasonLineups: TeamSeasonSlots | null;
  /** Canonical key → picker champion id (the picker's full, unfiltered champion list). */
  pickerIds: ReadonlyMap<string, string>;
}): PoolCandidateView {
  const { report, roster, blueTeamId, redTeamId, turnSide, role } = input;
  if (input.roomActive) return { status: "OUT_OF_SCOPE", reason: "ROOM" };
  if (!turnSide) return { status: "OUT_OF_SCOPE", reason: "NO_TURN" };
  const teamId = turnSide === "BLUE" ? blueTeamId : redTeamId;
  if (input.seasonLineups?.[teamId]?.[role]) return { status: "OUT_OF_SCOPE", reason: "SEASON_SLOT" };
  const noData = (reason: PoolCandidateNoData): PoolCandidateView => ({ status: "NO_DATA", reason, team_id: teamId, role });
  if (!roster) return noData("NO_ROSTER");
  // Only the roster published for exactly this data and this pair is used; otherwise nothing is substituted.
  if (basisKey(roster.basis) !== basisKey(rosterBasis(report)) || pairKey(roster.teamIds) !== pairKey([blueTeamId, redTeamId])) return noData("BASIS_MISMATCH");
  const assigned = roster.rosters[teamId]?.[role] ?? null;
  if (!assigned) return noData("EMPTY_SLOT");
  const basis = poolBasis(report);
  const evidence = slotEvidence({ teamId, role, assigned, teams: report.opponent_prep?.teams ?? [], index: rosterIndexOf(report), basis,
    selections: input.selections, previousPicks: input.previousPicks });
  if (evidence.status !== "OBSERVED") return noData("UNRESOLVED");
  if (evidence.list_state === "EMPTY") return noData("EMPTY_LIST");
  // Summary order is kept (no new ranking); each candidate keeps its own lock reason.
  const candidates = evidence.champions.map((champion) => ({ ...champion, evidence_event_ids: [...champion.evidence_event_ids],
    picker_id: input.pickerIds.get(championKey(champion.champion_id)) ?? null }));
  return { status: "READY", team_id: teamId, role, evidence, basis, candidates };
}

import type { DraftGame, DraftSelection, DraftSide } from "./draft-agent";
import { buildDraftComparisonSnapshot } from "./draft-comparison";
import type { OpponentTeam, RadarReport } from "./radar-types";
import { canonicalText, deepFreeze, verifyRosterObservationContext, type RosterObservationContext } from "./roster-observation-context";
import { rosterBasis, ROSTER_ROLES } from "./roster-scenario";
import type { SeasonCardCatalog, TeamSeasonSlots } from "./season-player-cards";
import {
  MIXED_SEASON_SCOPE,
  ROLE_SOURCE,
  validateRoles,
  type MixedSeasonCard,
  type SimulationInputSnapshot,
} from "./simulation-scenario";
import { ROSTER_EVIDENCE_SCOPE } from "./roster-comparison";

/**
 * Mixed CURRENT/SEASON simulation input (scope MIXED_SEASON_V1): one capture that validates, separates and freezes
 *  - the completed draft (20 actions, teams, sides, Fearless history) with the existing draft replay,
 *  - the prepared observation context, re-verified against the current report and the catalog it was prepared
 *    with (report evidence digest, full catalog provenance/integrity, both cutoffs, as-of kept as prepared),
 *  - the owner's actual ten slots: every CURRENT slot is the same (source team, player) in the live roster, every
 *    SEASON slot is empty in the live roster and assigned to the same catalog card in the owner's season lineup,
 *  - explicit champion roles (existing validator).
 * The model never reads any of it: the run still uses team mapping + direct assumptions + rules + seed only.
 * Requires an explicit user confirmation; enabling observation preparation alone is not permission to run.
 */
export type MixedInputRequest = {
  confirmed: boolean;
  report: RadarReport;
  blueTeam: OpponentTeam | null;
  redTeam: OpponentTeam | null;
  selections: DraftSelection[];
  games: DraftGame[];
  firstPickSide: DraftSide;
  /** Live current-player roster of the owner (season slots are empty here). */
  roster: { basis: unknown; rosters: unknown } | null;
  /** The owner's season lineup for the two teams. */
  seasonLineups: TeamSeasonSlots | null;
  /** The prepared context and the exact catalog it was prepared with. */
  preparation: { context: RosterObservationContext; catalog: SeasonCardCatalog } | null;
  roles: unknown;
};
export type MixedInputResult = { ok: true; snapshot: SimulationInputSnapshot } | { ok: false; message: string };

const refuse = (message: string): MixedInputResult => ({ ok: false, message });

export async function buildMixedSimulationInput(input: MixedInputRequest): Promise<MixedInputResult> {
  try {
    // One capture: the whole request is detached before the first await, and the verifier, the snapshot metadata,
    // the season cards and the roles all read this same copy. Later mutation of the caller's objects cannot reach it.
    let request: MixedInputRequest;
    try { request = structuredClone(input); } catch { return refuse("입력을 복사하지 못했습니다."); }
    if (!request.confirmed) return refuse("혼합 명단으로 실행하려면 먼저 확인란을 선택하세요.");
    const { report, blueTeam, redTeam, selections, games, firstPickSide, roster, seasonLineups, preparation } = request;
    if (!blueTeam || !redTeam) return refuse("블루·레드 팀을 선택하세요.");
    if (!Array.isArray(selections) || selections.length !== 20) return refuse("밴픽 20개를 완료해야 합니다.");
    if (!roster || !seasonLineups) return refuse("로스터와 시즌 배정을 확인하는 중입니다.");
    if (!preparation) return refuse("선수·로스터 탭에서 관측 문맥을 먼저 준비하세요.");
    const draft = buildDraftComparisonSnapshot({ report, blueTeam, redTeam, selections, games, firstPickSide, roster });
    if (!draft.ok) return refuse(draft.message);
    const capture = draft.snapshot.roster;
    if (!capture) return refuse("가상 로스터가 기록되지 않았습니다.");
    // Re-verify the prepared context against the current report and its own catalog (digests recomputed; as-of kept).
    const verified = await verifyRosterObservationContext(preparation.context, { report, catalog: preparation.catalog });
    if (!verified.ok) return refuse(`관측 문맥을 다시 확인하지 못했습니다: ${verified.message}`);
    const context = verified.context;
    if (canonicalText(context) !== canonicalText(preparation.context)) return refuse("준비한 관측 문맥이 지금 자료와 맞지 않습니다.");
    const pair = [blueTeam.team_id, redTeam.team_id].sort();
    if (context.team_ids[0] !== pair[0] || context.team_ids[1] !== pair[1]) return refuse("준비한 관측 문맥의 팀이 지금 밴픽의 두 팀과 다릅니다.");
    const cards: MixedSeasonCard[] = [];
    let seasonCount = 0;
    for (const teamId of pair) {
      for (const role of ROSTER_ROLES) {
        const slot = context.teams[teamId]?.[role];
        const live = capture.teams[teamId]?.[role] ?? null;
        const season = seasonLineups[teamId]?.[role] ?? null;
        if (!slot) return refuse("관측 문맥의 역할이 비어 있습니다.");
        if (slot.kind === "CURRENT") {
          if (!live || live.source_team_id !== slot.source_team_id || live.player_id !== slot.player_id || season) return refuse("현재 선수 구성이 준비한 관측 문맥과 다릅니다. 다시 준비하세요.");
        } else {
          if (live) return refuse("시즌 선수 자리에 현재 선수가 함께 있습니다.");
          if (!season || season.catalog_id !== context.catalog_id || season.card_id !== slot.card_id || season.player_id !== slot.player_id) return refuse("시즌 선수 배정이 준비한 관측 문맥과 다릅니다. 다시 준비하세요.");
          const card = preparation.catalog.cards.find((item) => item.id === slot.card_id && item.player_id === slot.player_id);
          if (!card) return refuse("시즌 선수 카드를 카탈로그에서 찾지 못했습니다.");
          seasonCount++;
          cards.push({ team_id: teamId, role, card_id: card.id, player_id: card.player_id, player_name: card.player_name, season: card.season, team_names: [...card.team_names] });
        }
      }
    }
    if (seasonCount === 0) return refuse("시즌 선수가 없는 구성은 기존 실행 입력을 쓰세요.");
    const roles = validateRoles(request.roles, draft.snapshot);
    if (!roles.ok) return refuse(roles.issues.map((issue) => issue.message).join(" "));
    const basis = rosterBasis(report);
    return { ok: true, snapshot: deepFreeze({
      scope: MIXED_SEASON_SCOPE,
      mixed: { context: structuredClone(context), cards },
      evidenceIdentity: draft.snapshot.evidenceIdentity,
      model: draft.snapshot.model,
      patch: report.patch_id,
      cutoff: report.cutoff,
      fixtureOnly: report.fixture_only,
      sourceVersions: [...basis.source_versions],
      rosterEvidenceScope: ROSTER_EVIDENCE_SCOPE,
      roleSource: ROLE_SOURCE,
      draft: { ...draft.snapshot, roster: capture },
      roles: roles.roles,
    }) };
  } catch {
    return refuse("혼합 실행 입력을 만들지 못했습니다.");
  }
}

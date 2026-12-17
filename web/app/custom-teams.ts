import type { OpponentTeam, RadarReport } from "./radar-types";
import type { DraftSide } from "./draft-agent";

/**
 * LM29: friend-friendly custom teams. The mock draft opens with '블루 팀' vs '레드 팀' (no player or team records);
 * pro teams are chosen explicitly ('프로팀 불러오기' or the team chooser).
 *
 * The two teams are ordinary `OpponentTeam` entries with empty evidence, added to the report's team list
 * inside the draft studio only, so every existing check that looks teams up in `report.opponent_prep.teams`
 * (saves, files, share links) accepts them without a separate code path. The friend-room server reads the feed
 * file itself, so it applies the same injection (`screenReport` in `web/server/draft-room-feed.ts`).
 */
export const CUSTOM_BLUE_TEAM_ID = "banpix-custom-blue";
export const CUSTOM_RED_TEAM_ID = "banpix-custom-red";
export const CUSTOM_TEAM_IDS = [CUSTOM_BLUE_TEAM_ID, CUSTOM_RED_TEAM_ID] as const;
export const CUSTOM_TEAM_NOTE = "커스텀 팀은 선수 기록이 없어 분석이 챔피언 위주로 나옵니다.";
export const LOAD_PRO_TEAMS_LABEL = "프로팀 불러오기";
export const BACK_TO_CUSTOM_LABEL = "커스텀 팀으로";

function customTeam(team_id: string, team_name: string): OpponentTeam {
  return {
    team_id, team_name, team_name_aliases: [], leagues: [],
    game_count: 0, win_count: 0, win_rate: 0, first_pick_count: 0, first_pick_rate: 0,
    side_stats: { BLUE: { game_count: 0, win_count: 0, win_rate: null }, RED: { game_count: 0, win_count: 0, win_rate: null } },
    priority_picks: [], frequent_bans: [], received_bans: [], first_rotations: [], player_profiles: [], recent_games: [],
    quality_flags: ["CUSTOM_TEAM"],
    evidence: { match_ids: [], draft_event_ids: [], first_observed_at: "", last_observed_at: "" },
  };
}

/** A fresh copy each call, so callers can never mutate a shared constant. */
export function customTeamFor(side: DraftSide): OpponentTeam {
  return side === "BLUE" ? customTeam(CUSTOM_BLUE_TEAM_ID, "블루 팀") : customTeam(CUSTOM_RED_TEAM_ID, "레드 팀");
}

export function isCustomTeamId(teamId: unknown): boolean {
  return typeof teamId === "string" && (CUSTOM_TEAM_IDS as readonly string[]).includes(teamId);
}

/** Pro (feed) teams only: what the team chooser lists. */
export function proTeams(teams: readonly OpponentTeam[]): OpponentTeam[] {
  return teams.filter((team) => !isCustomTeamId(team.team_id));
}

const cache = new WeakMap<RadarReport, RadarReport>();

/**
 * The report with both custom teams first in `opponent_prep.teams` (`team_count` kept equal to the list length).
 * - Idempotent: a report that already has both teams (e.g. a saved session made after LM29) is returned as is.
 * - Never mutates the input; the same input object always yields the same output object (stable for memo deps).
 * - No `opponent_prep`, a non-array team list, or a feed team already using one of the IDs: returned unchanged
 *   (the studio then falls back to the pro default; duplicate IDs would make saves invalid).
 */
export function withCustomTeams(report: RadarReport): RadarReport {
  const cached = cache.get(report);
  if (cached) return cached;
  const prep = report.opponent_prep;
  let result = report;
  if (prep && Array.isArray(prep.teams)) {
    const present = CUSTOM_TEAM_IDS.filter((id) => prep.teams.some((team) => team?.team_id === id));
    if (present.length === 0) {
      const teams = [customTeamFor("BLUE"), customTeamFor("RED"), ...prep.teams];
      result = { ...report, opponent_prep: { ...prep, teams, team_count: teams.length } };
    }
  }
  cache.set(report, result);
  return result;
}

/** Studio default before the user (or a saved session) chooses: the two custom teams when available. */
export function defaultCustomMatchup(teams: readonly OpponentTeam[]) {
  const blue = teams.find((team) => team.team_id === CUSTOM_BLUE_TEAM_ID) ?? null;
  const red = teams.find((team) => team.team_id === CUSTOM_RED_TEAM_ID) ?? null;
  return blue && red ? { blue, red } : null;
}

import type { OpponentTeam } from "./radar-types";
import { ROSTER_ROLES, type RosterIndex, type RosterPlayer, type RosterRole } from "./roster-scenario";

/**
 * LM35: team / player name search for the 선수·로스터 tab. Uses only the players already in the
 * roster index (the same observed players the slot selects offer) and never changes any roster.
 */
export const MAX_ROSTER_QUERY_LENGTH = 40;
export const MAX_ROSTER_SEARCH_RESULTS = 30;

/**
 * Case-insensitive, width-insensitive form used for matching. NFKC composes decomposed Hangul and
 * folds full-width Latin letters; `en-US` lower-casing avoids locale-specific letters (e.g. Turkish i).
 * Non-strings become "", whitespace runs collapse to one space and the result is capped in code points.
 */
export function normalizeRosterQuery(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return Array.from(fold(raw)).slice(0, MAX_ROSTER_QUERY_LENGTH).join("").trim();
}

const fold = (value: string) => value.normalize("NFKC").toLocaleLowerCase("en-US").replace(/\s+/gu, " ").trim();
/** Names are folded the same way but not capped, so a long name still matches on its tail. */
const matches = (value: unknown, query: string) => typeof value === "string" && fold(value).includes(query);

export type RosterSearchHit = {
  player: RosterPlayer;
  /** Which name matched: the player's own name, the team's name, or both. */
  matchedBy: "PLAYER" | "TEAM" | "BOTH";
  /** Observed role when it is one of the five roster roles, else null (no one-click assignment). */
  role: RosterRole | null;
};

export type RosterSearchTeam = { team_id: string; team_name: string; player_count: number };

export type RosterSearchResult =
  | { status: "EMPTY_QUERY"; query: ""; hits: []; total: 0; teams: [] }
  | { status: "NO_MATCH"; query: string; hits: []; total: 0; teams: [] }
  | { status: "MATCH"; query: string; hits: RosterSearchHit[]; total: number; teams: RosterSearchTeam[] };

/**
 * Partial-match search over team names and player names. A team-name match lists every selectable
 * player observed for that team; teams whose name matches but have no selectable player are still
 * reported (player_count 0) so the screen can say so. Hits are sorted player-name matches first,
 * then team name, role order, player name and ID, and capped at MAX_ROSTER_SEARCH_RESULTS
 * (`total` keeps the full count).
 */
export function searchRoster(index: RosterIndex, teams: readonly OpponentTeam[], raw: unknown): RosterSearchResult {
  const query = normalizeRosterQuery(raw);
  if (!query) return { status: "EMPTY_QUERY", query: "", hits: [], total: 0, teams: [] };
  const teamHits = new Map<string, RosterSearchTeam>();
  for (const team of Array.isArray(teams) ? teams : []) {
    if (!team || typeof team.team_id !== "string" || teamHits.has(team.team_id) || !matches(team.team_name, query)) continue;
    teamHits.set(team.team_id, { team_id: team.team_id, team_name: team.team_name, player_count: 0 });
  }
  const hits: RosterSearchHit[] = [];
  for (const player of index.players.values()) {
    const byPlayer = matches(player.player_name, query);
    const byTeam = teamHits.has(player.source_team_id) || matches(player.source_team_name, query);
    if (!byPlayer && !byTeam) continue;
    const team = teamHits.get(player.source_team_id);
    if (team) team.player_count += 1;
    const role = (ROSTER_ROLES as readonly string[]).includes(player.observed_role) ? player.observed_role as RosterRole : null;
    hits.push({ player, matchedBy: byPlayer && byTeam ? "BOTH" : byPlayer ? "PLAYER" : "TEAM", role });
  }
  if (!hits.length && !teamHits.size) return { status: "NO_MATCH", query, hits: [], total: 0, teams: [] };
  const roleOrder = (role: RosterRole | null) => role ? ROSTER_ROLES.indexOf(role) : ROSTER_ROLES.length;
  hits.sort((left, right) => Number(right.matchedBy !== "TEAM") - Number(left.matchedBy !== "TEAM")
    || left.player.source_team_name.localeCompare(right.player.source_team_name, "en-US")
    || left.player.source_team_id.localeCompare(right.player.source_team_id, "en-US")
    || roleOrder(left.role) - roleOrder(right.role)
    || left.player.player_name.localeCompare(right.player.player_name, "en-US")
    || left.player.player_id.localeCompare(right.player.player_id, "en-US"));
  const teamList = [...teamHits.values()].sort((left, right) => left.team_name.localeCompare(right.team_name, "en-US") || left.team_id.localeCompare(right.team_id, "en-US"));
  return { status: "MATCH", query, hits: hits.slice(0, MAX_ROSTER_SEARCH_RESULTS), total: hits.length, teams: teamList };
}

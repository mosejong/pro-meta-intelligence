// Optional "내 배정 선수의 관측 목록" picker view: the acting team's actual CURRENT slot by (team, player ID), the
// player's source-team record only, existing lock states, honest fallbacks, nothing mutated or ranked.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { before, after, test } from "node:test";
import { createServer } from "./vite-server.mjs";

let vite, cand, rs, pool, report, blue, red, rosters, basis, pickerIds;
before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, publicDir: false,
    server: { middlewareMode: true, watch: null }, appType: "custom", logLevel: "silent" });
  cand = await vite.ssrLoadModule("/app/draft-pool-candidates.ts");
  rs = await vite.ssrLoadModule("/app/roster-scenario.ts");
  pool = await vite.ssrLoadModule("/app/player-pool-evidence.ts");
  report = JSON.parse(await readFile(new URL("../public/feed/current.json", import.meta.url), "utf8"));
  [blue, red] = report.opponent_prep.teams;
  const index = rs.buildRosterIndex(report.opponent_prep.teams);
  rosters = rs.observedRosters(report.opponent_prep.teams, [blue.team_id, red.team_id], index);
  basis = rs.rosterBasis(report);
  pickerIds = new Map(report.opponent_prep.teams.flatMap(t => t.player_profiles.flatMap(p => p.champions.map(c => [pool.championKey(c.champion_id), c.champion_id]))));
});
after(async () => { await vite?.close(); });

const live = (state = rosters, b = basis) => ({ basis: b, teamIds: [blue.team_id, red.team_id], rosters: state });
const view = (over = {}) => cand.draftPoolCandidates({ report, roster: live(), blueTeamId: blue.team_id, redTeamId: red.team_id, turnSide: "BLUE",
  role: "TOP", selections: [], previousPicks: [], roomActive: false, seasonLineups: null, pickerIds, ...over });
const firstRoleWithList = (team) => rs.ROSTER_ROLES.find(role => {
  const a = rosters[team.team_id][role]; if (!a) return false;
  const p = team.player_profiles.find(x => x.player_id === a.player_id); return p && p.champions.length > 0;
});

test("uses the acting team's actual slot (player ID) and keeps the summary order and existing lock states", () => {
  const role = firstRoleWithList(blue);
  assert.ok(role, "fixture has a listed blue player");
  const slot = rosters[blue.team_id][role];
  const profile = blue.player_profiles.find(p => p.player_id === slot.player_id);
  const [c0, c1, c2] = profile.champions.map(c => c.champion_id);
  const v = view({ role, selections: [{ kind: "BAN", champion_id: c0 }, ...(c1 ? [{ kind: "PICK", champion_id: c1 }] : [])], previousPicks: c2 ? [c2] : [] });
  assert.equal(v.status, "READY");
  assert.equal(v.team_id, blue.team_id);
  assert.equal(v.evidence.player.player_id, slot.player_id);
  assert.equal(v.evidence.source_team_id, blue.team_id);
  assert.equal(v.evidence.from_other_team, false);
  assert.deepEqual(v.candidates.map(c => c.champion_id), profile.champions.map(c => c.champion_id), "summary order, no new ranking");
  assert.equal(v.candidates[0].state, "BANNED_NOW");
  if (c1) assert.equal(v.candidates[1].state, "PICKED_NOW");
  if (c2) assert.equal(v.candidates[2].state, "FEARLESS_LOCKED");
  assert.ok(v.candidates.every(c => c.picker_id === pickerIds.get(pool.championKey(c.champion_id))));
  assert.deepEqual(Object.keys(v.candidates[0]).sort(), ["champion_id", "evidence_event_ids", "game_count", "picker_id", "state"]);
  // Red's turn shows red's slot.
  const redRole = firstRoleWithList(red);
  const r = view({ turnSide: "RED", role: redRole });
  assert.equal(r.team_id, red.team_id);
  assert.equal(r.evidence.player.player_id, rosters[red.team_id][redRole].player_id);
});

test("a virtually moved player shows the source team's record, never the new team's; role mismatch stays flagged", () => {
  const role = firstRoleWithList(red);
  const moved = rs.assignSlot(rosters, blue.team_id, role, rosters[red.team_id][role], rs.buildRosterIndex(report.opponent_prep.teams));
  assert.ok(moved.ok);
  const v = view({ roster: live(moved.value.state), role });
  assert.equal(v.status, "READY");
  assert.equal(v.evidence.source_team_id, red.team_id);
  assert.equal(v.evidence.source_team_name, red.team_name);
  assert.equal(v.evidence.from_other_team, true);
  const redProfile = red.player_profiles.find(p => p.player_id === rosters[red.team_id][role].player_id);
  assert.deepEqual(v.candidates.map(c => [c.champion_id, c.game_count]), redProfile.champions.map(c => [c.champion_id, c.game_count]));
  // Put a player into another role's slot: the record is not evidence for the assigned role.
  const other = rs.ROSTER_ROLES.find(x => x !== role && rosters[blue.team_id][x]);
  const swapped = rs.assignSlot(rosters, blue.team_id, other, rosters[blue.team_id][role], rs.buildRosterIndex(report.opponent_prep.teams));
  const w = view({ roster: live(swapped.value.state), role: other });
  assert.equal(w.status, "READY");
  assert.equal(w.evidence.player.player_id, rosters[blue.team_id][role].player_id);
  assert.equal(w.evidence.observed_role, role);
  assert.equal(w.evidence.role_matches, false, "observed in another role: not evidence for this slot");
});

test("players sharing a display name are never merged: the slot's own player ID decides", () => {
  const clone = structuredClone(report);
  const [b, r] = clone.opponent_prep.teams;
  const role = firstRoleWithList(blue);
  const mine = b.player_profiles.find(p => p.player_id === rosters[blue.team_id][role].player_id);
  const theirs = r.player_profiles.find(p => p.champions.length && p.player_id !== mine.player_id);
  theirs.player_name = mine.player_name;
  const v = cand.draftPoolCandidates({ report: clone, roster: live(), blueTeamId: blue.team_id, redTeamId: red.team_id, turnSide: "BLUE", role,
    selections: [], previousPicks: [], roomActive: false, seasonLineups: null, pickerIds });
  assert.equal(v.status, "READY");
  assert.equal(v.evidence.player.player_id, mine.player_id);
  assert.deepEqual(v.candidates.map(c => c.champion_id), mine.champions.map(c => c.champion_id));
});

test("no data falls back (never a failure, never substituted); room, no turn and season slots are out of scope", () => {
  const role = firstRoleWithList(blue);
  assert.deepEqual(view({ roster: null }), { status: "NO_DATA", reason: "NO_ROSTER", team_id: blue.team_id, role: "TOP" });
  assert.equal(view({ roster: live(rosters, { ...basis, cutoff: "2000-01-01T00:00:00Z" }) }).reason, "BASIS_MISMATCH");
  assert.equal(view({ roster: { ...live(), teamIds: [blue.team_id, "other"] } }).reason, "BASIS_MISMATCH");
  const cleared = rs.assignSlot(rosters, blue.team_id, role, null, rs.buildRosterIndex(report.opponent_prep.teams));
  assert.equal(view({ roster: live(cleared.value.state), role }).reason, "EMPTY_SLOT");
  const unknown = structuredClone(rosters); unknown[blue.team_id][role] = { source_team_id: blue.team_id, player_id: "no-such-player" };
  assert.equal(view({ roster: live(unknown), role }).reason, "UNRESOLVED");
  const clone = structuredClone(report);
  clone.opponent_prep.teams[0].player_profiles.find(p => p.player_id === rosters[blue.team_id][role].player_id).champions = [];
  const empty = cand.draftPoolCandidates({ report: clone, roster: live(), blueTeamId: blue.team_id, redTeamId: red.team_id,
    turnSide: "BLUE", role, selections: [], previousPicks: [], roomActive: false, seasonLineups: null, pickerIds });
  assert.equal(empty.reason, "EMPTY_LIST");
  assert.deepEqual(view({ roomActive: true }), { status: "OUT_OF_SCOPE", reason: "ROOM" });
  assert.deepEqual(view({ turnSide: null }), { status: "OUT_OF_SCOPE", reason: "NO_TURN" });
  const season = { [blue.team_id]: { [role]: { catalog_id: "c", card_id: "x", player_id: "p" } } };
  assert.deepEqual(view({ role, seasonLineups: season }), { status: "OUT_OF_SCOPE", reason: "SEASON_SLOT" });
  // A season player on the other team does not block this team's view.
  assert.equal(view({ role, seasonLineups: { [red.team_id]: { [role]: { catalog_id: "c", card_id: "x", player_id: "p" } } } }).status, "READY");
});

test("a champion the picker does not list is shown but not choosable; inputs are not mutated", () => {
  const role = firstRoleWithList(blue);
  const before = JSON.stringify([report, rosters]);
  const v = view({ role, pickerIds: new Map() });
  assert.ok(v.candidates.length > 0 && v.candidates.every(c => c.picker_id === null));
  v.candidates[0].evidence_event_ids.push("x");
  assert.equal(JSON.stringify([report, rosters]), before);
});

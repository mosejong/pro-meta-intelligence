import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { openVite } from "./shared-vite.mjs";

// LM35: 선수·로스터 탭 팀·선수 이름 검색(한글·영문, 대소문자 무시, 부분 일치, 결과 없음 안내).
let modules;
async function load() {
  if (modules) return modules;
  const vite = await openVite();
  modules = {
    search: await vite.ssrLoadModule("/app/roster-search.ts"),
    scenario: await vite.ssrLoadModule("/app/roster-scenario.ts"),
  };
  return modules;
}

const profile = (player_id, player_name, role, extra = {}) => ({ player_id, player_name, role, roster_status: "CURRENT", game_count: 3, ...extra });
const teams = () => [
  { team_id: "t1", team_name: "T1", player_profiles: [profile("p-faker", "Faker", "MID"), profile("p-oner", "Oner", "JUNGLE"), profile("p-old", "Zeus", "TOP", { roster_status: "OTHER_OBSERVED" })] },
  { team_id: "hle", team_name: "한화생명e스포츠", player_profiles: [profile("p-zeka", "제카", "MID"), profile("p-peanut", "Peanut", "JUNGLE")] },
  { team_id: "geng", team_name: "Gen.G", player_profiles: [profile("p-chovy", "Chovy", "MID"), profile("p-odd", "Kiin", "COACH")] },
  { team_id: "empty", team_name: "Empty Academy", player_profiles: [] },
];

test("normalizeRosterQuery folds case and width, trims, collapses spaces and caps the length", async () => {
  const { search } = await load();
  assert.equal(search.normalizeRosterQuery("  FaKeR  "), "faker");
  assert.equal(search.normalizeRosterQuery("ＦＡＫＥＲ"), "faker", "full-width Latin letters are folded");
  assert.equal(search.normalizeRosterQuery("한화\t\n 생명"), "한화 생명");
  // Decomposed Hangul (NFD) is composed so it matches the stored composed name.
  assert.equal(search.normalizeRosterQuery("제카".normalize("NFD")), "제카");
  assert.equal(search.normalizeRosterQuery("a".repeat(search.MAX_ROSTER_QUERY_LENGTH + 10)).length, search.MAX_ROSTER_QUERY_LENGTH);
  // Exactly at the cap is kept whole.
  assert.equal(search.normalizeRosterQuery("b".repeat(search.MAX_ROSTER_QUERY_LENGTH)), "b".repeat(search.MAX_ROSTER_QUERY_LENGTH));
  for (const bad of [null, undefined, 42, Number.NaN, true, {}, [], ""]) assert.equal(search.normalizeRosterQuery(bad), "", `non-string ${String(bad)}`);
});

test("empty or whitespace query shows the guide state, not every player", async () => {
  const { search, scenario } = await load();
  const list = teams();
  const index = scenario.buildRosterIndex(list);
  for (const raw of ["", "   ", null, undefined, 0]) {
    assert.deepEqual(search.searchRoster(index, list, raw), { status: "EMPTY_QUERY", query: "", hits: [], total: 0, teams: [] });
  }
});

test("player names match partially and case-insensitively in Latin and Hangul", async () => {
  const { search, scenario } = await load();
  const list = teams();
  const index = scenario.buildRosterIndex(list);
  const names = (raw) => search.searchRoster(index, list, raw).hits.map((hit) => hit.player.player_name);
  assert.deepEqual(names("FAK"), ["Faker"]);
  assert.deepEqual(names("aKe"), ["Faker"]);
  assert.deepEqual(names("제"), ["제카"]);
  assert.deepEqual(names("제카".normalize("NFD")), ["제카"]);
  const hit = search.searchRoster(index, list, "faker").hits[0];
  assert.equal(hit.matchedBy, "PLAYER");
  assert.equal(hit.role, "MID");
  assert.equal(hit.player.key, scenario.playerKey("t1", "p-faker"), "the hit carries the same key the slot selects use");
});

test("team names list every selectable player of the team, player-name hits first", async () => {
  const { search, scenario } = await load();
  const list = teams();
  const index = scenario.buildRosterIndex(list);
  const hanwha = search.searchRoster(index, list, "한화");
  assert.equal(hanwha.status, "MATCH");
  assert.deepEqual(hanwha.teams, [{ team_id: "hle", team_name: "한화생명e스포츠", player_count: 2 }]);
  assert.deepEqual(hanwha.hits.map((hit) => [hit.player.player_name, hit.matchedBy]), [["Peanut", "TEAM"], ["제카", "TEAM"]], "role order: JUNGLE before MID");
  const gen = search.searchRoster(index, list, "gen.g");
  assert.deepEqual(gen.hits.map((hit) => [hit.player.player_name, hit.role]), [["Chovy", "MID"], ["Kiin", null]], "an unknown observed role has no one-click target");
  // "e" hits player names (Faker, Oner, Zeus, Peanut) and teams 한화생명e스포츠·Gen.G·Empty Academy; player matches come first.
  const mixed = search.searchRoster(index, list, "e");
  const firstTeamOnly = mixed.hits.findIndex((hit) => hit.matchedBy === "TEAM");
  assert.ok(firstTeamOnly === -1 || mixed.hits.slice(firstTeamOnly).every((hit) => hit.matchedBy === "TEAM"));
  assert.ok(mixed.hits.some((hit) => hit.matchedBy === "BOTH"), "Peanut matches by name and by team 한화생명e스포츠");
});

test("no match returns the NO_MATCH state and a team without players is still reported", async () => {
  const { search, scenario } = await load();
  const list = teams();
  const index = scenario.buildRosterIndex(list);
  assert.deepEqual(search.searchRoster(index, list, "zzz없는이름"), { status: "NO_MATCH", query: "zzz없는이름", hits: [], total: 0, teams: [] });
  const empty = search.searchRoster(index, list, "academy");
  assert.equal(empty.status, "MATCH");
  assert.equal(empty.total, 0);
  assert.deepEqual(empty.teams, [{ team_id: "empty", team_name: "Empty Academy", player_count: 0 }]);
  // Broken team rows are skipped instead of throwing.
  assert.equal(search.searchRoster(index, [null, { team_id: 7, team_name: "Faker" }, { team_id: "x", team_name: null }], "zzz").status, "NO_MATCH");
  assert.equal(search.searchRoster(index, "not a list", "faker").hits[0].player.player_name, "Faker");
});

test("duplicate-observed players stay excluded and results are capped with the full total", async () => {
  const { search, scenario } = await load();
  const dup = [{ team_id: "d", team_name: "Dup", player_profiles: [profile("same", "Twin", "TOP"), profile("same", "Twin", "TOP"), profile("solo", "Single", "MID")] }];
  const dupIndex = scenario.buildRosterIndex(dup);
  assert.deepEqual(search.searchRoster(dupIndex, dup, "twin").status, "NO_MATCH", "an ambiguous player cannot be selected, so it is not offered");
  const many = Array.from({ length: search.MAX_ROSTER_SEARCH_RESULTS + 5 }, (_, n) => profile(`id-${String(n).padStart(2, "0")}`, `Player${String(n).padStart(2, "0")}`, "TOP"));
  const big = [{ team_id: "big", team_name: "Big", player_profiles: many }];
  const result = search.searchRoster(scenario.buildRosterIndex(big), big, "player");
  assert.equal(result.total, search.MAX_ROSTER_SEARCH_RESULTS + 5);
  assert.equal(result.hits.length, search.MAX_ROSTER_SEARCH_RESULTS);
  assert.equal(result.hits[0].player.player_name, "Player00");
  // Exactly at the cap: nothing hidden.
  const exact = [{ team_id: "e", team_name: "E", player_profiles: many.slice(0, search.MAX_ROSTER_SEARCH_RESULTS) }];
  const atCap = search.searchRoster(scenario.buildRosterIndex(exact), exact, "player");
  assert.equal(atCap.total, atCap.hits.length);
});

test("the roster tab renders the search field with the guide text and does not change the slots", async () => {
  const vite = await openVite();
  const { RosterWorkshop } = await vite.ssrLoadModule("/app/roster-workshop.tsx");
  const { sampleReport } = await vite.ssrLoadModule("/app/sample-report.ts");
  const report = structuredClone(sampleReport);
  // The sample report has observed players only for T1; the other side only needs a different team ID.
  const all = report.opponent_prep.teams;
  const blueTeam = all.find((team) => (team.player_profiles?.length ?? 0) > 0);
  assert.ok(blueTeam, "sample report has a team with observed players");
  const redTeam = all.find((team) => team.team_id !== blueTeam.team_id);
  assert.ok(redTeam, "sample report has a second team");
  const props = { report, teams: all, blueTeam, redTeam, disabled: false, defaultOpen: true };
  const html = renderToStaticMarkup(createElement(RosterWorkshop, props));
  assert.match(html, /aria-label="팀·선수 이름 검색"/);
  assert.match(html, /<input type="search"[^>]*maxLength="40"|<input type="search"[^>]*maxlength="40"/i);
  assert.match(html, /data-roster-search="EMPTY_QUERY"/);
  assert.match(html, /한글·영문 모두 되고 대소문자는 구분하지 않습니다/);
  assert.doesNotMatch(html, /roster-search-results/, "no result list before typing");
  // The search block sits before the two team editors.
  assert.ok(html.indexOf("roster-search") < html.indexOf("roster-workshop-teams"));
  const closed = renderToStaticMarkup(createElement(RosterWorkshop, { ...props, defaultOpen: false }));
  assert.doesNotMatch(closed, /roster-search/, "collapsed editor renders no search block");
});

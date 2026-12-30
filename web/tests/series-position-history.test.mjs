// Per-game recorded roles of a Fearless series (schema v5, local practice only): exact v3/v4 output without a
// history, strict validation against each game's own picks, no inference for older files, never in share links.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { before, after, test } from "node:test";
import { createServer } from "./vite-server.mjs";

let vite, agent, session, positions, share, bundle, report, blue, red, ids;
before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, publicDir: false,
    server: { middlewareMode: true, watch: null }, appType: "custom", logLevel: "silent" });
  agent = await vite.ssrLoadModule("/app/draft-agent.ts");
  session = await vite.ssrLoadModule("/app/draft-session.ts");
  positions = await vite.ssrLoadModule("/app/draft-position-session.ts");
  share = await vite.ssrLoadModule("/app/draft-share.ts");
  bundle = await vite.ssrLoadModule("/app/practice-roster-bundle.ts");
  report = JSON.parse(await readFile(new URL("../public/feed/current.json", import.meta.url), "utf8"));
  [blue, red] = report.opponent_prep.teams;
  const fixture = JSON.parse(await readFile(new URL("./fixtures/champion-asset-ids-16.16.1.json", import.meta.url), "utf8"));
  ids = fixture.champions.map(c => c.id);
});
after(async () => { await vite?.close(); });

const empty = () => ({ TOP: null, JUNGLE: null, MID: null, BOTTOM: null, SUPPORT: null });
function draft(count = 20, first = "BLUE", locks = []) {
  let result = [];
  for (const id of ids.filter(id => !locks.includes(id)).slice(0, count)) result = agent.applyDraftSelection(result, id, locks, first);
  assert.equal(result.length, count);
  return result;
}
const picksOf = (selections, side) => selections.filter(s => s.kind === "PICK" && s.side === side).map(s => s.champion_id);
const parse = text => session.parseDraftSession(text);
const mutate = (text, fn) => { const value = JSON.parse(text); fn(value); return JSON.stringify(value); };


/** Game 1 finished (blue first), game 2 in progress on the remaining champions. */
function series() {
  const g1 = draft(20, "BLUE");
  const games = [{ blue_team_id: blue.team_id, red_team_id: red.team_id, selections: g1 }];
  const locks = agent.fearlessLocks(games);
  const current = draft(10, "RED", locks);
  const [b0, b1, b2, b3, b4] = picksOf(g1, "BLUE"), [r0, r1] = picksOf(g1, "RED");
  const full = { [blue.team_id]: { roles: { TOP: b0, JUNGLE: b1, MID: b2, BOTTOM: b3, SUPPORT: b4 }, unassigned: [] },
    [red.team_id]: { roles: { ...empty(), TOP: r0 }, unassigned: [r1] } };
  return { g1, games, current, full };
}
const v = (games, current, cur = null, history = null) => agent.serializeDraftScenario(report, blue, red, current, games, null, "RED", cur, history);

test("no history keeps the exact v3/v4 bytes; an all-null or misaligned history is no history", () => {
  const { games, current } = series();
  const legacy = v(games, current);
  assert.equal(JSON.parse(legacy).schema_version, "3");
  assert.equal(v(games, current, null, [null]), legacy);
  assert.equal(v(games, current, null, []), legacy, "misaligned history is ignored");
  assert.equal(v(games, current, null, [{}]), legacy);
  assert.ok(!legacy.includes("previous_game_positions"));
});

test("v5 round trip keeps each finished game's recorded roles (complete or partial) and the current game's work", () => {
  const { games, current, full } = series();
  const text = v(games, current, null, [full]);
  const parsed = JSON.parse(text);
  assert.equal(parsed.schema_version, "5");
  assert.equal(Object.hasOwn(parsed, "current_game_positions"), false, "current work optional in v5");
  const restored = parse(text);
  assert.equal(restored.ok, true, restored.error);
  assert.deepEqual(restored.session.previousPositions, [full]);
  assert.equal(Object.hasOwn(restored.session, "positions"), false);
  // With current-game work as well.
  const currentWork = positions.normalizeDraftPositions({ [red.team_id]: { ...empty(), MID: picksOf(current, "RED")[0] } }, {}, { blueTeamId: blue.team_id, redTeamId: red.team_id, selections: current });
  assert.ok(currentWork, "fixture: the current game has a red pick to assign");
  const both = parse(v(games, current, currentWork, [full]));
  assert.equal(both.ok, true, both.error);
  assert.deepEqual(both.session.positions, currentWork);
  assert.deepEqual(both.session.previousPositions, [full]);
  // Fearless locks, first pick and order are unchanged by the history.
  assert.deepEqual(both.session.games, parse(v(games, current)).session.games);
  assert.deepEqual(both.session.selections, parse(v(games, current)).session.selections);
});

test("older files have no recorded roles (never inferred); the key is refused outside v5", () => {
  const { games, current, full } = series();
  const v3 = parse(v(games, current));
  assert.equal(v3.ok, true);
  assert.equal(Object.hasOwn(v3.session, "previousPositions"), false);
  const withKey = (version) => mutate(v(games, current), (x) => { x.schema_version = version; x.previous_game_positions = [full]; if (version === "4") x.current_game_positions = {}; });
  for (const version of ["2", "3", "4"]) assert.equal(parse(withKey(version)).ok, false, `v${version} must not carry the history`);
});

test("v5 history is validated against each game's own teams and picks; malformed shapes are refused", () => {
  const { games, current, full, g1 } = series();
  const good = v(games, current, null, [full]);
  const cases = {
    allNull: (x) => { x.previous_game_positions = [null]; },
    missing: (x) => { delete x.previous_game_positions; },
    tooLong: (x) => { x.previous_game_positions = [full, null]; },
    notArray: (x) => { x.previous_game_positions = { 0: full }; },
    emptyRecord: (x) => { x.previous_game_positions = [{}]; },
    foreignTeam: (x) => { x.previous_game_positions = [{ "someone-else": full[blue.team_id] }]; },
    notThatGamesPick: (x) => { x.previous_game_positions[0][blue.team_id].roles.TOP = picksOf(current, "BLUE")[0] ?? picksOf(current, "RED")[0]; },
    opponentPick: (x) => { x.previous_game_positions[0][blue.team_id].roles.TOP = picksOf(g1, "RED")[4]; },
    duplicate: (x) => { x.previous_game_positions[0][blue.team_id].roles.JUNGLE = x.previous_game_positions[0][blue.team_id].roles.TOP; },
    extraKey: (x) => { x.previous_game_positions[0][blue.team_id].guess = true; },
  };
  for (const [name, fn] of Object.entries(cases)) assert.equal(parse(mutate(good, fn)).ok, false, name);
});

test("share links never carry recorded roles; practice bundles keep them (local)", () => {
  const { games, current, full } = series();
  const restored = parse(v(games, current, null, [full])).session;
  const url = share.createDraftShareUrl("https://example.test/", restored);
  const back = share.parseDraftShareUrl(url, report);
  assert.equal(Object.hasOwn(back, "previousPositions"), false);
  assert.equal(Object.hasOwn(back, "positions"), false);
  const decoded = Buffer.from(new URL(url).hash.slice(7), "base64url").toString("utf8");
  assert.ok(!/roles|unassigned|previous_game_positions/.test(decoded));
  const content = bundle.buildPracticeContent(v(games, current, null, [full]));
  assert.equal(content.ok, true, content.message);
  assert.deepEqual(bundle.parsePracticeContent(content.text).session.previousPositions, [full]);
});

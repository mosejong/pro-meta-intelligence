// "이 픽 바꾸기" 원안 ↔ 수정안: frozen original captured at change start, comparison only for a complete changed
// draft on the same analysis data, every changed slot with existing observations, unknown never zero, explicit
// roles kept apart from observed roles and never copied or inferred.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { before, after, test } from "node:test";
import { createServer } from "./vite-server.mjs";

let vite, agent, cmp, rr, report, blue, red, ids;
before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, publicDir: false,
    server: { middlewareMode: true, watch: null }, appType: "custom", logLevel: "silent" });
  agent = await vite.ssrLoadModule("/app/draft-agent.ts");
  cmp = await vite.ssrLoadModule("/app/pick-change-comparison.ts");
  rr = await vite.ssrLoadModule("/app/draft-result-report.ts");
  report = JSON.parse(await readFile(new URL("../public/feed/current.json", import.meta.url), "utf8"));
  [blue, red] = report.opponent_prep.teams;
  // Prefer champions that the two teams' summaries actually contain, so observations are not all unknown.
  const seen = new Set([blue, red].flatMap(t => t.priority_picks.map(p => p.champion_id)));
  const fixture = JSON.parse(await readFile(new URL("./fixtures/champion-asset-ids-16.16.1.json", import.meta.url), "utf8"));
  const all = fixture.champions.map(c => c.id);
  ids = [...all.filter(id => seen.has(id)), ...all.filter(id => !seen.has(id))];
});
after(async () => { await vite?.close(); });

function play(order, first = "BLUE", locks = []) {
  let result = [];
  for (const id of order) { if (result.length === 20) break; const next = agent.applyDraftSelection(result, id, locks, first); if (next !== result) result = next; }
  return result;
}
const original = () => play(ids);
/** Change blue's second pick to an unused champion and replay the remaining turns from the unused pool. */
function changed(a, offset = 0) {
  const index = a.filter(s => s.kind === "PICK" && s.side === "BLUE")[1].turn - 1;
  const used = new Set(a.map(s => s.champion_id));
  const fresh = ids.filter(id => !used.has(id));
  const prefix = a.slice(0, index).map(s => s.champion_id);
  return play([...prefix, fresh[offset], ...fresh.slice(offset + 1), ...ids]);
}
const empty = () => ({ TOP: null, JUNGLE: null, MID: null, BOTTOM: null, SUPPORT: null });
const input = (selections, positions = null, r = report) => ({ report: r, blueTeam: blue, redTeam: red, selections, games: [], firstPickSide: "BLUE", positions });

test("captures a frozen original and lists every changed slot of both teams with existing observations", () => {
  const a = original(), b = changed(a);
  assert.equal(a.length, 20); assert.equal(b.length, 20);
  const captured = cmp.capturePickChangeOrigin(input(a));
  assert.ok(captured.ok);
  assert.ok(Object.isFrozen(captured.origin) && Object.isFrozen(captured.origin.snapshot.selections[0]));
  const result = cmp.comparePickChange(captured.origin, input(b));
  assert.ok(result.ok);
  const expected = a.filter(s => { const o = b.find(x => x.side === s.side && x.kind === s.kind && x.slot === s.slot); return o.champion_id !== s.champion_id; });
  assert.equal(result.rows.length, expected.length);
  assert.equal(result.unchangedCount, 20 - expected.length);
  assert.ok(result.rows.some(r => r.side === "RED"), "later automatic/opponent slots are included");
  // Pick observations are exactly the existing result report's pick rows (same counts, roles, evidence).
  const reportOf = sel => rr.buildDraftResultReport({ report, blueTeam: blue, redTeam: red, selections: sel, previousPicks: [], firstPickSide: "BLUE" });
  for (const [sel, key] of [[a, "a"], [b, "b"]]) {
    const rep = reportOf(sel);
    for (const row of result.rows.filter(r => r.kind === "PICK")) {
      const pick = rep.sides.find(s => s.side === row.side).picks.find(p => p.champion_id === row[key].champion_id);
      const o = row[key].observation;
      assert.deepEqual([o.own_games, o.opponent_games, o.roles, o.evidence_ids], [pick.own_games, pick.opponent_games, pick.roles, pick.evidence_ids]);
      const own = row.side === "BLUE" ? blue : red;
      assert.equal(o.own_game_count, own.game_count, "denominator is the team's sample");
    }
  }
  for (const row of result.rows) for (const k of ["a", "b"]) {
    assert.deepEqual(Object.keys(row[k].observation).sort(), ["champion_id", "evidence_ids", "opponent_game_count", "opponent_games", "own_game_count", "own_games", "roles"]);
  }
});

test("unknown observations stay null (never zero)", () => {
  const unseen = ids.at(-1);
  const o = rr.observeDraftChampion(report, blue.team_id, red.team_id, unseen);
  assert.equal(o.own_games, null); assert.equal(o.opponent_games, null);
  assert.deepEqual(o.evidence_ids, []); assert.deepEqual(o.roles, []);
});

test("no comparison before the changed draft is complete; different analysis data is refused", () => {
  const a = original(), b = changed(a);
  const { origin } = cmp.capturePickChangeOrigin(input(a));
  for (const n of [0, 7, 19]) {
    const r = cmp.comparePickChange(origin, input(b.slice(0, n)));
    assert.equal(r.ok, false); assert.equal(r.reason, "INCOMPLETE"); assert.equal(r.rows, undefined);
  }
  const other = structuredClone(report); other.cutoff = "2099-01-01T00:00:00Z";
  const refused = cmp.comparePickChange(origin, { ...input(b), report: other });
  assert.equal(refused.ok, false); assert.equal(refused.reason, "EVIDENCE");
  // A team swap is not a pick change: refused rather than compared.
  assert.equal(cmp.comparePickChange(origin, { ...input(b), blueTeam: red, redTeam: blue }).ok, false);
});

test("later edits to the captured inputs never change the original", () => {
  const a = original(), b = changed(a);
  const positions = { [blue.team_id]: { roles: { ...empty(), TOP: a.find(s => s.side === "BLUE" && s.kind === "PICK").champion_id }, unassigned: [] } };
  const mutable = structuredClone(report);
  const sel = structuredClone(a);
  const { origin } = cmp.capturePickChangeOrigin(input(sel, positions, mutable));
  const before = JSON.stringify(origin);
  sel[0].champion_id = "Zed"; positions[blue.team_id].roles.TOP = null; mutable.opponent_prep.teams[0].game_count = 0;
  assert.equal(JSON.stringify(origin), before);
  assert.ok(cmp.comparePickChange(origin, input(b)).ok, "the original still compares against the untouched current data");
});

test("assigned roles are separate from observed roles and never copied or inferred", () => {
  const a = original(), b = changed(a);
  const blueFirst = a.find(s => s.side === "BLUE" && s.kind === "PICK");
  const changedPick = a.filter(s => s.kind === "PICK" && s.side === "BLUE")[1];
  const aPositions = { [blue.team_id]: { roles: { ...empty(), TOP: blueFirst.champion_id, MID: changedPick.champion_id }, unassigned: [] } };
  const { origin } = cmp.capturePickChangeOrigin(input(a, aPositions));
  const none = cmp.comparePickChange(origin, input(b));
  assert.ok(none.ok);
  assert.deepEqual(none.positions, { a: true, b: false });
  const row = none.rows.find(r => r.side === "BLUE" && r.kind === "PICK" && r.a.champion_id === changedPick.champion_id);
  assert.equal(row.a.assigned_role, "MID");
  assert.equal(row.b.assigned_role, null, "the original's role is not copied to the changed pick");
  for (const r of none.rows) { assert.equal(r.b.assigned_role, null); if (r.kind === "BAN") assert.equal(r.a.assigned_role, null); }
  const bPositions = { [blue.team_id]: { roles: { ...empty(), SUPPORT: row.b.champion_id }, unassigned: [] } };
  const some = cmp.comparePickChange(origin, input(b, bPositions));
  assert.equal(some.rows.find(r => r.b.champion_id === row.b.champion_id).b.assigned_role, "SUPPORT");
  assert.equal(some.rows.find(r => r.b.champion_id === row.b.champion_id).a.assigned_role, "MID");
  // Without any original record, roles show as not recorded.
  const { origin: bare } = cmp.capturePickChangeOrigin(input(a));
  assert.equal(bare.positions, null);
  assert.ok(cmp.comparePickChange(bare, input(b)).rows.every(r => r.a.assigned_role === null));
});

test("a Fearless second game compares with its own locks", () => {
  const g1 = original();
  const games = [{ blue_team_id: blue.team_id, red_team_id: red.team_id, selections: g1 }];
  const locks = agent.fearlessLocks(games);
  const pool = ids.filter(id => !locks.includes(id));
  const a = play(pool, "BLUE", locks);
  const index = a.filter(s => s.kind === "PICK" && s.side === "BLUE")[1].turn - 1;
  const used = new Set(a.map(s => s.champion_id));
  const b = play([...a.slice(0, index).map(s => s.champion_id), ...pool.filter(id => !used.has(id)), ...pool], "BLUE", locks);
  const { origin } = cmp.capturePickChangeOrigin({ ...input(a), games });
  const result = cmp.comparePickChange(origin, { ...input(b), games });
  assert.ok(result.ok); assert.ok(result.rows.length >= 1);
  assert.ok(result.rows.every(r => !locks.includes(r.b.champion_id)));
});

test("the same-data gate reads the actual current report: in-place or cloned changes are refused, unchanged data accepted", () => {
  const a = original(), b = changed(a);
  // The caller's own report object is reused for capture and compare (as the studio does with immutable state).
  const live = structuredClone(report);
  const { origin } = cmp.capturePickChangeOrigin(input(a, null, live));
  const frozen = JSON.stringify(origin);
  assert.ok(cmp.comparePickChange(origin, input(b, null, live)).ok, "unchanged real report is accepted");
  const team = live.opponent_prep.teams.find(t => t.team_id === blue.team_id);
  const n = team.game_count;
  // Mutating the SAME object must not reuse an identity computed for its earlier content.
  team.game_count = n + 7;
  const sameObject = cmp.comparePickChange(origin, input(b, null, live));
  assert.equal(sameObject.ok, false); assert.equal(sameObject.reason, "EVIDENCE");
  const fresh = structuredClone(live);
  const cloned = cmp.comparePickChange(origin, input(b, null, fresh));
  assert.equal(cloned.ok, false); assert.equal(cloned.reason, "EVIDENCE");
  assert.equal(JSON.stringify(origin), frozen, "the original is unchanged");
  team.game_count = n;
  const back = cmp.comparePickChange(origin, input(b, null, live));
  assert.ok(back.ok, "the same content again compares");
  for (const row of back.rows) if (row.side === "BLUE") assert.equal(row.b.observation.own_game_count, n);
});

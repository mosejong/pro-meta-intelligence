import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { before, after, test } from "node:test";
import { createServer } from "./vite-server.mjs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

let vite, build, reconcile, move, empty, key, effective, Stack;
before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
    publicDir: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  ({ buildDraftPositionBoard: build, reconcileChampionRoles: reconcile, moveChampionRole: move, effectivePositions: effective } = await vite.ssrLoadModule("/app/draft-position-board.ts"));
  ({ DraftPositionStack: Stack } = await vite.ssrLoadModule("/app/draft-position-stack.tsx"));
  ({ emptyChampionRoles: empty, championKey: key } = await vite.ssrLoadModule("/app/champion-roles.ts"));
});
after(async () => { await vite?.close(); });
const roles = ["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"];
const ids = ["Gnar", "Vi", "Ahri", "Kai'Sa", "Nautilus"];
const pick = (champion_id, side = "BLUE", slot = 1, kind = "PICK") => ({ champion_id, side, slot, kind, turn: slot, phase: 1 });
const row = (champion_id, role, game_count = 1) => ({ champion_id, role, game_count });
const team = (priority_picks = [], player_profiles = []) => ({ priority_picks, player_profiles });
const board = (selections, evidence = null, assignments = empty(), side = "BLUE") => build({ selections, team: evidence, assignments, side });
function unique(result, expected) {
  const actual = [...result.positions.filter(p => p.selection).map(p => p.selection), ...result.unassigned.map(p => p.selection)].map(s => key(s.champion_id));
  assert.equal(new Set(actual).size, actual.length);
  assert.deepEqual(actual.sort(), [...new Set(expected.map(key))].sort());
}

test("both sides and selection/evidence permutations produce unique suggestions", () => {
  for (const side of ["BLUE", "RED"]) {
    const selections = ids.map((id, i) => pick(id, side, i + 1));
    const evidence = team(ids.map((id, i) => row(id, roles[i] === "BOTTOM" ? "ADC" : roles[i])));
    for (const ordered of [selections, [...selections].reverse(), [selections[2], selections[4], selections[0], selections[3], selections[1]]]) {
      const result = board(ordered, evidence, empty(), side);
      assert.deepEqual(result.positions.map(p => p.champion_id), ["Gnar", "Vi", "Ahri", "Kaisa", "Nautilus"]);
      assert.ok(result.positions.every(p => p.source === "SUGGESTED"));
      assert.equal(result.canConfirm, true);
      unique(result, ids);
    }
    assert.deepEqual(board(selections, evidence, empty(), side), board([...selections].reverse(), team([...evidence.priority_picks].reverse()), empty(), side));
  }
});

test("only confirmed own picks occupy positions; no staged, banned, or opponent refs", () => {
  const selections = [pick("Ahri"), pick("Vi", "BLUE", 2, "BAN"), pick("Gnar", "RED")];
  const assignments = { ...empty(), TOP: "Gnar", MID: "Ahri", JUNGLE: "Vi", BOTTOM: "Staged" };
  const result = board(selections, team([row("Vi", "JUNGLE"), row("Gnar", "TOP"), row("Staged", "BOTTOM")]), assignments);
  assert.deepEqual(result.positions.map(p => p.champion_id), [null, null, "Ahri", null, null]);
  assert.equal(result.positions[2].source, "ASSIGNED");
  assert.equal(result.canConfirm, false);
  unique(result, ["Ahri"]);
});

// LM28: conflicts and flex picks are resolved for the whole team (largest summed team game count), and picks
// without any valid record still take the remaining roles, so no confirmed pick is left unassigned.
test("LM28 conflicts resolve to the most natural whole-team combination and every pick gets a role", () => {
  const selections = ["Ahri", "Akali", "Vi", "Unknown", "Gnar"].map((id, i) => pick(id, "BLUE", i));
  const evidence = team([row("Ahri", "MID"), row("Akali", "MID"), row("Vi", "JUNGLE", 0), row("Gnar", "TOP"), row("Unknown", "UNKNOWN")],
    [{ role: "TOP", champions: [row("Ahri", undefined)] }, { role: "MID", champions: [row("Ahri", undefined), row("Vi", undefined, -1)] }]);
  const result = board(selections, evidence);
  // Ahri MID (2 games) + Gnar TOP (1) = 3 beats Ahri TOP + Akali MID = 2; the rest fill free roles in pick order.
  assert.deepEqual(result.positions.map(p => p.champion_id), ["Gnar", "Akali", "Ahri", "Vi", "Unknown"]);
  assert.ok(result.positions.every(p => p.source === "SUGGESTED"));
  assert.deepEqual(result.unassigned, []);
  assert.equal(result.canConfirm, true);
  assert.deepEqual(result.positions[2].observed_roles, ["TOP", "MID"]);
  assert.deepEqual(result.positions[3].observed_roles, []);
  unique(result, selections.map(s => s.champion_id));
  // No team record at all: still every role is filled, deterministically in pick order.
  assert.deepEqual(board(selections).positions.map(p => [p.champion_id, p.source]),
    [["Ahri", "SUGGESTED"], ["Akali", "SUGGESTED"], ["Vi", "SUGGESTED"], ["Unknown", "SUGGESTED"], ["Gnar", "SUGGESTED"]]);
});

test("explicit position wins; the remaining picks are re-recommended around it", () => {
  const selections = [pick("Ahri"), pick("Akali", "BLUE", 2)];
  const evidence = team([row("Ahri", "MID"), row("Ahri", "TOP"), row("Akali", "MID")]);
  const result = board(selections, evidence, { ...empty(), SUPPORT: "Ahri" });
  assert.equal(result.positions[4].source, "ASSIGNED");
  assert.equal(result.positions[2].champion_id, "Akali");
  assert.equal(result.positions[2].source, "SUGGESTED");
  assert.deepEqual(result.positions[4].observed_roles, ["TOP", "MID"]);
  const flex = board(selections, evidence, { ...empty(), MID: "Akali" });
  assert.deepEqual([flex.positions[0].champion_id, flex.positions[0].source], ["Ahri", "SUGGESTED"]);
  assert.deepEqual(flex.unassigned, []);
});

test("reconciliation canonicalizes aliases, prunes lost picks, and never mutates", () => {
  const current = Object.freeze({ ...empty(), TOP: "Wukong", MID: "MonkeyKing", BOTTOM: "Kai'Sa", SUPPORT: "Lost" });
  const picks = Object.freeze(["MonkeyKing", "Kaisa", "Kai'Sa"]);
  assert.deepEqual(reconcile(current, picks), { ...empty(), TOP: "MonkeyKing", BOTTOM: "Kaisa" });
  assert.deepEqual(reconcile(current, []), empty());
  assert.equal(current.MID, "MonkeyKing");
});

test("moves swap assigned occupants, displace from unassigned, and null unassigns", () => {
  const current = Object.freeze({ ...empty(), TOP: "Gnar", MID: "Ahri" });
  const picks = ["Gnar", "Ahri", "Vi"];
  assert.deepEqual(move(current, "Gnar", "MID", picks), { ...empty(), TOP: "Ahri", MID: "Gnar" });
  assert.deepEqual(move(current, "Vi", "MID", picks), { ...empty(), TOP: "Gnar", MID: "Vi" });
  assert.deepEqual(move(current, "Ahri", null, picks), { ...empty(), TOP: "Gnar" });
  assert.deepEqual(move(current, "Ahri", "MID", picks), current);
  for (const [id, role] of [["Banned", "TOP"], ["Ahri", "INVALID"], [null, "TOP"]]) assert.deepEqual(move(current, id, role, picks), current);
  assert.equal(current.MID, "Ahri");
  assert.deepEqual(move({ ...empty(), TOP: "MonkeyKing", MID: "Ahri" }, "Wukong", "MID", ["MonkeyKing", "Ahri"]), { ...empty(), TOP: "Ahri", MID: "MonkeyKing" });
});

test("duplicate selection aliases occur once and all source data stays unchanged", () => {
  const input = { selections: [pick("Kai'Sa"), pick("Kaisa", "BLUE", 2)], team: team([row("Kaisa", "ADC")]), assignments: { ...empty(), BOTTOM: "Kai'Sa", TOP: "Kaisa" }, side: "BLUE" };
  const before = structuredClone(input);
  const result = build(input);
  unique(result, ["Kaisa"]);
  assert.equal(result.positions[0].source, "ASSIGNED");
  assert.equal(result.positions[3].source, "EMPTY");
  assert.equal(result.canConfirm, false);
  assert.deepEqual(input, before);
});


test("explicitly cleared picks remain unassigned despite an unambiguous observation", () => {
  const result = build({ selections: [pick("Ahri")], team: team([row("Ahri", "MID")]), assignments: empty(), side: "BLUE", unassigned: ["ahri"] });
  assert.equal(result.positions.find(p => p.role === "MID").champion_id, null);
  assert.equal(result.unassigned[0].selection.champion_id, "Ahri");
  const placed = build({ selections: [pick("Ahri")], team: team([row("Ahri", "MID")]), assignments: { ...empty(), TOP: "Ahri" }, side: "BLUE", unassigned: ["ahri"] });
  assert.equal(placed.positions[0].source, "ASSIGNED");
});

test("LM28 each confirmed pick is recommended a line immediately, before the team has five picks", () => {
  const first = board([pick("Ahri")], team([row("Ahri", "MID")]));
  assert.deepEqual(first.positions.map(p => p.source), ["EMPTY", "EMPTY", "SUGGESTED", "EMPTY", "EMPTY"]);
  assert.deepEqual(first.unassigned, []);
  assert.equal(first.canConfirm, false);
  // A second pick that also plays MID with more games takes MID; Ahri moves to its other observed role.
  const second = board([pick("Ahri"), pick("Akali", "BLUE", 2)], team([row("Ahri", "MID"), row("Ahri", "TOP"), row("Akali", "MID", 3)]));
  assert.deepEqual(second.positions.map(p => p.champion_id), ["Ahri", null, "Akali", null, null]);
  assert.deepEqual(second.unassigned, []);
  // Unrecorded picks still take a free line at once (never left as 미배정).
  const loose = board([pick("Unknown")]);
  assert.deepEqual(loose.positions.map(p => p.champion_id), ["Unknown", null, null, null, null]);
  assert.deepEqual(loose.unassigned, []);
});

test("LM28 league-wide role evidence breaks ties only; the team's own records always win", () => {
  const selections = [pick("Ahri"), pick("Gnar", "BLUE", 2)];
  const league = [{ champion_id: "Gnar", role: "TOP", count: 40 }, { champion_id: "Ahri", role: "MID", count: 50 }, { champion_id: "Ahri", role: "MID", count: 7 }];
  const tie = build({ selections, team: null, assignments: empty(), side: "BLUE", roleEvidence: league });
  assert.deepEqual(tie.positions.map(p => p.champion_id), ["Gnar", null, "Ahri", null, null]);
  // League evidence never shows as the team's observed roles.
  assert.deepEqual(tie.positions[2].observed_roles, []);
  // One team game of Ahri at SUPPORT outweighs any league count.
  const own = build({ selections, team: team([row("Ahri", "SUPPORT")]), assignments: empty(), side: "BLUE", roleEvidence: league });
  assert.equal(own.positions[4].champion_id, "Ahri");
  assert.equal(own.positions[0].champion_id, "Gnar");
});

test("LM28 malformed counts, rows and evidence are ignored without throwing", () => {
  const selections = ids.map((id, i) => pick(id, "BLUE", i + 1));
  const bad = team([row("Gnar", "SUPPORT", Number.NaN), row("Vi", "SUPPORT", Number.POSITIVE_INFINITY), row("Ahri", "SUPPORT", -5),
    row("Kai'Sa", "SUPPORT", "9"), row("Nautilus", "SUPPORT", true), null, { champion_id: 7, role: "TOP", game_count: 1 }, row("", "TOP")],
    [null, { role: "TOP", champions: null }, { role: "MID", champions: [null] }]);
  const evidence = [null, { champion_id: "Gnar", role: "SUPPORT", count: Number.NaN }, { champion_id: "Vi", role: "BOGUS", count: 5 }];
  for (const roleEvidence of [evidence, "not-an-array", undefined, null]) {
    const result = build({ selections, team: bad, assignments: empty(), side: "BLUE", roleEvidence });
    // Nothing valid: all five fill in pick order, all marked as AI recommendations.
    assert.deepEqual(result.positions.map(p => p.champion_id), ["Gnar", "Vi", "Ahri", "Kaisa", "Nautilus"]);
    assert.ok(result.positions.every(p => p.source === "SUGGESTED" && p.observed_roles.length === 0));
  }
  // Collections that are not arrays (broken data) count as empty instead of throwing or being iterated.
  const weird = [{ priority_picks: "Gnar", player_profiles: {} }, { priority_picks: { 0: row("Gnar", "SUPPORT") }, player_profiles: [{ role: "SUPPORT", champions: "Gnar" }, { role: "SUPPORT", champions: { length: 1, 0: row("Gnar", undefined) } }] }, "not-a-team"];
  for (const broken of weird) {
    const result = build({ selections, team: broken, assignments: empty(), side: "BLUE" });
    assert.deepEqual(result.positions.map(p => p.champion_id), ["Gnar", "Vi", "Ahri", "Kaisa", "Nautilus"]);
    assert.ok(result.positions.every(p => p.source === "SUGGESTED" && p.observed_roles.length === 0));
  }
  assert.equal(build({ selections: [], team: null, assignments: empty(), side: "BLUE" }).positions.every(p => p.source === "EMPTY"), true);
});

// Equal scores keep the first assignment found by the search: the first pick tries roles in roster order, so with a
// tie the earlier pick takes the earliest free role (TOP), not its observed role.
test("LM28 ties keep the first assignment found in search order", () => {
  const selections = [pick("Ahri"), pick("Akali", "BLUE", 2)];
  const tie = build({ selections, team: team([row("Ahri", "MID"), row("Akali", "MID")]), assignments: empty(), side: "BLUE" });
  // Ahri TOP + Akali MID (1) is found before Ahri MID + Akali TOP (1) and is kept.
  assert.deepEqual(tie.positions.map(p => p.champion_id), ["Ahri", null, "Akali", null, null]);
  assert.deepEqual(tie.unassigned, []);
});

// Each count and each per-role sum is capped at 1,000,000, so MAX_VALUE inputs never overflow to Infinity and a
// capped sum does not outweigh a single capped value plus a real extra game.
test("LM28 huge counts are capped so per-role sums stay finite and comparable", () => {
  const selections = [pick("Ahri"), pick("Akali", "BLUE", 2)];
  const evidence = team([row("Ahri", "MID", Number.MAX_VALUE), row("Akali", "MID", Number.MAX_VALUE), row("Akali", "MID", Number.MAX_VALUE), row("Akali", "TOP", 1)]);
  const result = build({ selections, team: evidence, assignments: empty(), side: "BLUE" });
  // Capped: Ahri MID (1e6) + Akali TOP (1) = 1e6 + 1 beats Akali MID (capped 1e6) + Ahri TOP (0).
  // Without the sum cap Akali MID would be 2e6 and win; without any cap it would be Infinity and also win.
  assert.deepEqual(result.positions.map(p => p.champion_id), ["Akali", null, "Ahri", null, null]);
  assert.deepEqual(result.positions[2].observed_roles, ["MID"]);
  assert.deepEqual(result.positions[0].observed_roles, ["TOP", "MID"]);
});

test("LM28 effectivePositions returns shown roles and only the AI-recommended ones as marked", () => {
  const result = board([pick("Ahri"), pick("Gnar", "BLUE", 2)], team([row("Ahri", "MID"), row("Gnar", "TOP")]), { ...empty(), MID: "Ahri" });
  assert.deepEqual(effective(result), { roles: { ...empty(), TOP: "Gnar", MID: "Ahri" }, recommended: ["TOP"] });
  assert.deepEqual(effective(board([])), { roles: empty(), recommended: [] });
});

test("LM28 position stack shows a small 'AI 추천' mark, plain '배정' after a user change, and no 미배정 list", async () => {
  const selections = ids.map((id, i) => pick(id, "BLUE", i + 1));
  const props = { team: team(ids.map((id, i) => row(id, roles[i]))), side: "BLUE", selections, staged: null, disabled: false,
    nameOf: (id) => id, onAssign() {}, onConfirm() {}, onInspect() {}, inspected: null };
  const html = renderToStaticMarkup(createElement(Stack, { ...props, assignments: empty() }));
  assert.equal((html.match(/data-ai-recommended="true"/g) ?? []).length, 5);
  assert.match(html, />AI 추천</);
  assert.doesNotMatch(html, /미배정 PICK|픽 대기/);
  const changed = renderToStaticMarkup(createElement(Stack, { ...props, assignments: { ...empty(), SUPPORT: "Gnar", TOP: "Nautilus" } }));
  assert.equal((changed.match(/data-ai-recommended="true"/g) ?? []).length, 3);
  assert.equal((changed.match(/ · 배정/g) ?? []).length, 2);
});

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "./vite-server.mjs";

let vite, M, MM;
before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
    publicDir: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  M = await vite.ssrLoadModule("/app/simulation-core.ts");
  // LM33 shares this file's Vite server (no extra process/server for the time-limited web suite).
  MM = await vite.ssrLoadModule("/app/minimap-simulation.ts");
});
after(async () => { await vite?.close(); });
const team = (id, n = 0) => ({ id, assumptions: { lane: n, tempo: n, teamfight: n } });
const input = (seed = 1) => ({ ruleset: M.SIMULATION_RULESET, seed, teams: [team("alpha"), team("beta")] });

test("the same input and seed repeat exactly and cannot retain caller references", () => {
  const original = input();
  const serialized = JSON.stringify(original);
  const first = M.simulateManager(original);
  assert.deepEqual(M.simulateManager(original), first);
  assert.equal(JSON.stringify(original), serialized);
  original.teams[0].assumptions.lane = 1;
  assert.equal(first.input.teams[0].assumptions.lane, 0);
  assert.match(first.boundary, /Not learned/);
});

test("500 seeds terminate, conserve event totals and remain symmetric under side exchange", () => {
  const winners = new Set();
  for (let seed = 0; seed < 500; seed++) {
    const value = input(seed);
    const result = M.simulateManager(value);
    const reverse = M.simulateManager({ ...value, teams: [...value.teams].reverse() });
    assert.deepEqual(result.states, reverse.states);
    assert.deepEqual(result.events, reverse.events);
    assert.equal(result.winner, reverse.winner);
    winners.add(result.winner);
    assert.ok(result.minute >= 18 && result.minute <= 45);
    assert.equal(result.events.at(-1).kind, "END");
    assert.equal(result.events.filter(e => e.kind === "END").length, 1);
    for (const id of ["alpha", "beta"]) {
      const state = result.states[id];
      const own = result.events.filter(e => e.actor === id);
      const damage = result.events.filter(e => e.actor !== id && e.kind === "BASE").reduce((n, e) => n + e.amount, 0);
      const kills = own.filter(e => e.kind === "SKIRMISH").reduce((n, e) => n + e.amount, 0);
      const objectives = own.filter(e => e.kind === "OBJECTIVE").length;
      const growth = own.filter(e => e.kind === "GROWTH").reduce((n, e) => n + e.amount, 0);
      assert.equal(state.gold, 2500 + growth + 300 * kills + 600 * objectives);
      assert.equal(state.kills, kills);
      assert.equal(state.objectives, objectives);
      assert.equal(state.base, 100 - damage);
      assert.ok(state.base >= 0 && state.base <= 100);
      for (const number of Object.values(state)) assert.ok(Number.isSafeInteger(number) && number >= 0);
    }
    for (let i = 1; i < result.events.length; i++) assert.ok(result.events[i].minute >= result.events[i - 1].minute);
    if (result.reason === "BASE_DESTROYED") assert.equal(result.states[result.winner === "alpha" ? "beta" : "alpha"].base, 0);
  }
  assert.equal(winners.size, 2);
});

test("assumption sensitivity is a model property, not an accuracy claim", () => {
  let strongWins = 0;
  for (let seed = 0; seed < 200; seed++) {
    const result = M.simulateManager({ ...input(seed), teams: [team("alpha", 1), team("beta", -1)] });
    if (result.winner === "alpha") strongWins++;
  }
  assert.ok(strongWins >= 180);
});

test("unsupported inputs fail before running a simulation", () => {
  const valid = input();
  const bad = [null, {}, { ...valid, seed: -1 }, { ...valid, seed: 2 ** 32 }, { ...valid, seed: NaN },
    { ...valid, ruleset: "future" }, { ...valid, teams: [] }, { ...valid, teams: Array(2) },
    { ...valid, teams: [team("same"), team("same")] }, { ...valid, hidden_effect: 1 },
    { ...valid, teams: [team("alpha", 1.01), team("beta")] },
    { ...valid, teams: [team("alpha", NaN), team("beta")] },
    { ...valid, teams: [{ ...team("alpha"), champion_bonus: 2 }, team("beta")] }];
  for (const value of bad) {
    assert.equal(M.isManagerInput(value), false);
    assert.throws(() => M.simulateManager(value), /Unsupported/);
  }
});

test("saved runs replay from inputs and reject changes to outcomes, traces or model versions", () => {
  const text = M.serializeManagerRun(input(42));
  const original = JSON.parse(text);
  assert.ok(Buffer.byteLength(text) < M.MAX_SIMULATION_FILE_BYTES);
  assert.equal(M.replayManagerFile(text).ok, true);
  const changes = [v => { v.result.winner = "invented"; }, v => { v.result.events[0].amount++; },
    v => { v.result.input.ruleset = "next"; }, v => { v.schema_version = 2; },
    v => { v.result.input.teams[0].assumptions.lane = 100; }];
  for (const change of changes) {
    const value = structuredClone(original);
    change(value);
    assert.equal(M.replayManagerFile(JSON.stringify(value)).ok, false);
  }
  assert.equal(M.replayManagerFile("x").ok, false);
  assert.equal(M.replayManagerFile(" ".repeat(M.MAX_SIMULATION_FILE_BYTES + 1)).ok, false);
});

// ---- LM33 minimap record (web/app/minimap-simulation.ts) ----
const ROLES = ["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"];
const LANE = { TOP: "TOP", MID: "MID", BOTTOM: "BOT", SUPPORT: "BOT" };
const lineup = prefix => Object.fromEntries(ROLES.map(role => [role, `${prefix}${role}`]));
const mapInput = (seed = 1, teams = [team("alpha"), team("beta")]) =>
  ({ manager: { ruleset: M.SIMULATION_RULESET, seed, teams }, roles: { alpha: lineup("A-"), beta: lineup("B-") } });
const at = e => e.minute * 60 + e.second;
const nameless = value => JSON.stringify(value, (key, v) => key === "champion" ? "" : v);

test("LM33 minimap: same input and seed repeat exactly and the record is detached from the caller", () => {
  const original = mapInput(7);
  const serialized = JSON.stringify(original);
  const first = MM.simulateMinimap(original);
  assert.deepEqual(MM.simulateMinimap(original), first);
  assert.equal(JSON.stringify(original), serialized);
  assert.deepEqual(first.team, M.simulateManager(original.manager));
  assert.equal(first.ruleset, MM.MINIMAP_RULESET);
  assert.match(first.boundary, /Not a real match prediction/);
  original.roles.alpha.TOP = "changed";
  original.manager.teams[0].assumptions.lane = 1;
  assert.equal(first.input.roles.alpha.TOP, "A-TOP");
  assert.equal(first.input.manager.teams[0].assumptions.lane, 0);
  assert.equal(first.frames[0].positions.find(p => p.team === "alpha" && p.role === "TOP").champion, "A-TOP");
  first.input.manager.teams[0].assumptions.tempo = 1;
  assert.equal(first.team.input.teams[0].assumptions.tempo, 0);
  const distinct = new Set(Array.from({ length: 10 }, (_, seed) => JSON.stringify(MM.simulateMinimap(mapInput(seed)).events)));
  assert.ok(distinct.size > 1, "the seed must change the record");
  assert.equal(MM.simulateMinimap(mapInput(0xffffffff)).events.at(-1).kind, "END");
});

test("LM33 minimap: 300 seeds stay consistent with the team result, zones, participants and time order", () => {
  const zonesSeen = new Set();
  const kinds = new Set();
  const variants = [[team("alpha"), team("beta")], [team("alpha", 1), team("beta", -1)], [team("alpha", -0.5), team("beta", 0.5)]];
  for (let seed = 0; seed < 300; seed++) {
    const value = mapInput(seed, variants[seed % 3]);
    const r = MM.simulateMinimap(value);
    const swapped = MM.simulateMinimap({ manager: { ...value.manager, teams: [...value.manager.teams].reverse() },
      roles: { beta: value.roles.beta, alpha: value.roles.alpha } });
    assert.deepEqual(swapped.frames, r.frames);
    assert.deepEqual(swapped.events, r.events);
    assert.equal(r.frames.length, r.team.minute + 1);
    const fights = r.events.filter(e => e.kind === "FIGHT");
    r.frames.forEach((frame, index) => {
      assert.equal(frame.minute, index);
      assert.equal(frame.positions.length, 10);
      assert.equal(new Set(frame.positions.map(p => p.champion)).size, 10);
      const fight = fights.find(f => f.minute === frame.minute);
      for (const p of frame.positions) {
        assert.ok(MM.MINIMAP_ZONES.includes(p.zone));
        assert.equal(p.champion, value.roles[p.team][p.role]);
        const fighting = fight?.participants.some(q => q.team === p.team && q.role === p.role);
        if (frame.minute < MM.MINIMAP_LANING_END_MINUTE && p.role !== "JUNGLE" && !fighting) assert.equal(p.zone, LANE[p.role]);
        if (fighting) assert.equal(p.zone, fight.zone);
      }
    });
    assert.equal(fights.length, r.team.events.filter(e => e.kind === "SKIRMISH").length);
    for (const id of ["alpha", "beta"]) {
      const other = id === "alpha" ? "beta" : "alpha";
      const own = r.events.filter(e => e.winner === id);
      assert.equal(own.filter(e => e.kind === "FIGHT").reduce((n, e) => n + e.amount, 0), r.team.states[id].kills);
      assert.equal(own.filter(e => e.kind === "OBJECTIVE").length, r.team.states[id].objectives);
      assert.equal(own.filter(e => e.kind === "SIEGE").reduce((n, e) => n + e.amount, 0), 100 - r.team.states[other].base);
    }
    for (const e of fights) {
      const loser = e.winner === "alpha" ? "beta" : "alpha";
      const mine = e.participants.filter(p => p.team === e.winner);
      const theirs = e.participants.filter(p => p.team === loser);
      assert.ok(mine.length >= 2 && mine.length <= 5 && theirs.length >= 1 && theirs.length <= 5);
      assert.equal(mine.length + theirs.length, e.participants.length);
      assert.equal(e.deaths.length, e.amount);
      for (const d of e.deaths) assert.ok(d.team === loser && theirs.some(p => p.role === d.role));
    }
    for (const e of r.events.filter(e => e.kind === "OBJECTIVE")) {
      assert.ok(e.zone === "DRAGON" || (e.zone === "BARON" && e.minute >= MM.MINIMAP_BARON_FROM_MINUTE));
      const fight = fights.find(f => f.minute === e.minute);
      assert.deepEqual(e.participants, fight.participants.filter(p => p.team === e.winner));
      assert.deepEqual(e.deaths, []);
    }
    for (const e of r.events.filter(e => e.kind === "SIEGE")) assert.ok(["TOP", "MID", "BOT"].includes(e.zone));
    for (let i = 1; i < r.events.length; i++) assert.ok(at(r.events[i]) >= at(r.events[i - 1]));
    for (const e of r.events) {
      assert.ok(Number.isInteger(e.second) && e.second >= 0 && e.second <= 59);
      if (e.zone !== null) zonesSeen.add(e.zone);
      kinds.add(e.kind);
    }
    const end = r.events.at(-1);
    assert.equal(end.kind, "END");
    assert.equal(end.zone, null);
    assert.equal(end.winner, r.team.winner);
    assert.equal(end.minute, r.team.minute);
    assert.equal(r.events.filter(e => e.kind === "END").length, 1);
  }
  for (const zone of MM.MINIMAP_ZONES) assert.ok(zonesSeen.has(zone), zone);
  for (const kind of ["FIGHT", "OBJECTIVE", "SIEGE", "END"]) assert.ok(kinds.has(kind), kind);
});

test("LM33 minimap: champion names are labels only and never change zones, fights or timing", () => {
  for (const seed of [0, 3, 99]) {
    const value = mapInput(seed);
    const renamed = { ...value, roles: { alpha: lineup("Kai'Sa & "), beta: lineup("다른 챔피언 ") } };
    const a = MM.simulateMinimap(value);
    const b = MM.simulateMinimap(renamed);
    assert.deepEqual(b.team, a.team);
    assert.equal(nameless(b.frames), nameless(a.frames));
    assert.equal(nameless(b.events), nameless(a.events));
    assert.equal(b.frames[0].positions.find(p => p.team === "beta" && p.role === "MID").champion, "다른 챔피언 MID");
  }
});

test("LM44 minimap: champion names refuse U+0000..U+001F and U+007F and keep the neighbouring characters", () => {
  const accepts = name => {
    const value = mapInput();
    value.roles.alpha.TOP = name;
    return MM.isMinimapInput(value);
  };
  // Every ASCII code and U+0080, inside a name so that trim() does not decide the result.
  for (let code = 0; code <= 0x80; code++) {
    const control = code <= 0x1f || code === 0x7f;
    assert.equal(accepts(`Ah${String.fromCharCode(code)}ri`), !control, `U+${code.toString(16).padStart(4, "0")}`);
  }
  // First and last position; U+0000, U+001F and U+007F are not whitespace, so trim() keeps them.
  for (const control of ["\u0000", "\u001f", "\u007f"]) {
    assert.equal(accepts(`${control}Ahri`), false);
    assert.equal(accepts(`Ahri${control}`), false);
  }
  // U+0020 is refused only at the ends (trim rule), as before.
  assert.equal(accepts(" Ahri"), false);
  assert.equal(accepts("Ahri "), false);
  assert.equal(accepts("다른 챔피언"), true);
});

test("LM33 minimap: unsupported inputs fail before running a simulation", () => {
  const valid = mapInput();
  const withRoles = roles => ({ ...valid, roles });
  const withAlpha = patch => withRoles({ ...valid.roles, alpha: { ...valid.roles.alpha, ...patch } });
  const four = Object.fromEntries(Object.entries(valid.roles.alpha).filter(([role]) => role !== "SUPPORT"));
  const manager = patch => ({ ...valid, manager: { ...valid.manager, ...patch } });
  const bad = [null, undefined, 0, "x", [], {}, { manager: valid.manager }, { roles: valid.roles }, { ...valid, extra: 1 },
    manager({ seed: NaN }), manager({ seed: -1 }), manager({ seed: Infinity }), manager({ seed: true }), manager({ seed: 2 ** 32 }),
    manager({ teams: [team("alpha", NaN), team("beta")] }),
    withRoles(null), withRoles([]), withRoles({ alpha: valid.roles.alpha }), withRoles({ ...valid.roles, gamma: lineup("C-") }),
    withRoles({ alpha: valid.roles.alpha, gamma: valid.roles.beta }), withRoles({ ...valid.roles, alpha: null }),
    withRoles({ ...valid.roles, alpha: four }), withAlpha({ ADC: "extra" }),
    withAlpha({ TOP: "" }), withAlpha({ TOP: " Ahri" }), withAlpha({ TOP: "Ahri " }), withAlpha({ TOP: "Ah\nri" }),
    withAlpha({ TOP: "Ah\u0000ri" }), withAlpha({ TOP: "x".repeat(MM.MINIMAP_CHAMPION_MAX_LENGTH + 1) }),
    withAlpha({ TOP: 1 }), withAlpha({ TOP: true }), withAlpha({ TOP: null }), withAlpha({ TOP: ["Ahri"] }),
    withAlpha({ MID: "A-TOP" }), withAlpha({ TOP: "B-TOP" })];
  for (const value of bad) {
    assert.equal(MM.isMinimapInput(value), false, JSON.stringify(value));
    assert.throws(() => MM.simulateMinimap(value), /Unsupported/);
  }
  assert.equal(MM.isMinimapInput(withAlpha({ TOP: "x".repeat(MM.MINIMAP_CHAMPION_MAX_LENGTH) })), true);
  // A "__proto__" team id (allowed by the core id rule) stays an own key and does not touch prototypes.
  const text = JSON.stringify({ manager: { ...valid.manager, teams: [team("__proto__"), team("beta")] },
    roles: { PROTO: lineup("P-"), beta: lineup("B-") } }).replace('"PROTO"', '"__proto__"');
  const proto = MM.simulateMinimap(JSON.parse(text));
  assert.ok(Object.hasOwn(proto.input.roles, "__proto__"));
  assert.equal(proto.frames[0].positions.filter(p => p.team === "__proto__").length, 5);
  assert.equal(proto.frames.at(-1).positions.find(p => p.team === "__proto__" && p.role === "TOP").champion, "P-TOP");
  assert.equal({}.TOP, undefined);
});

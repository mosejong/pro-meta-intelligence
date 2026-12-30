import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { before, after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "./vite-server.mjs";

// Mixed CURRENT/SEASON input (MIXED_SEASON_V1): one verified capture → explicit assumption run → same-snapshot A/B.
// Players/seasons are fixed reference context only; the model input is team mapping + assumptions + rules + seed.
let vite, M, S, X, C, O, OS, R, P, agent, report, catalog, rawCatalog, blue, red, teamIds, nuguri, selections, roles;
before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, publicDir: false,
    server: { middlewareMode: true, watch: null }, appType: "custom", logLevel: "silent" });
  M = await vite.ssrLoadModule("/app/mixed-simulation-input.ts");
  S = await vite.ssrLoadModule("/app/simulation-scenario.ts");
  X = await vite.ssrLoadModule("/app/experiment-replay.ts");
  C = await vite.ssrLoadModule("/app/experiment-comparison.ts");
  O = await vite.ssrLoadModule("/app/roster-observation-context.ts");
  OS = await vite.ssrLoadModule("/app/roster-observation-session.ts");
  R = await vite.ssrLoadModule("/app/roster-scenario.ts");
  P = await vite.ssrLoadModule("/app/season-player-cards.ts");
  agent = await vite.ssrLoadModule("/app/draft-agent.ts");
  report = JSON.parse(await readFile(new URL("../public/feed/current.json", import.meta.url), "utf8"));
  rawCatalog = JSON.parse(await readFile(new URL("../public/history/season-player-cards.json", import.meta.url), "utf8"));
  catalog = P.parseSeasonCardCatalog(rawCatalog);
  [blue, red] = report.opponent_prep.teams;
  teamIds = [blue.team_id, red.team_id].sort();
  nuguri = catalog.cards.find(c => c.player_name === "Nuguri" && c.season === 2022 && c.role === "TOP");
  selections = Array.from({ length: 20 }, (_, i) => i).reduce((all, i) => agent.applyDraftSelection(all, `champ${i}`, [], "BLUE"), []);
  roles = Object.fromEntries([["BLUE", blue], ["RED", red]].map(([side, team]) => [team.team_id,
    Object.fromEntries(R.ROSTER_ROLES.map((role, i) => [role, S.teamPicks(selections, side)[i]]))]));
});
after(async () => { await vite?.close(); });

const AS_OF = () => new Date(Math.ceil(Math.max(Date.parse(report.cutoff), Date.parse(catalog.cutoff)) / 1000) * 1000 + 3_600_000).toISOString();
function owner() {
  const index = R.buildRosterIndex(report.opponent_prep.teams);
  const rosters = R.observedRosters(report.opponent_prep.teams, teamIds, index);
  const fullRosters = structuredClone(rosters);
  rosters[blue.team_id].TOP = null;
  const lineups = { [blue.team_id]: { ...P.emptySeasonSlots(), TOP: { catalog_id: catalog.catalog_id, card_id: nuguri.id, player_id: nuguri.player_id } }, [red.team_id]: P.emptySeasonSlots() };
  return { rosters, fullRosters, lineups };
}
async function prepare(state, asOf = AS_OF(), cat = catalog) {
  const slots = OS.observationSlotsOf(teamIds, state.rosters, state.lineups, cat.catalog_id);
  assert.equal(slots.ok, true, slots.message);
  const built = await O.buildRosterObservationContext({ report, catalog: cat, analysis_as_of: asOf, teams: slots.teams });
  assert.equal(built.ok, true, built.message);
  return { context: built.context, catalog: cat };
}
const request = (state, preparation, over = {}) => ({ confirmed: true, report, blueTeam: blue, redTeam: red, selections, games: [], firstPickSide: "BLUE",
  roster: { basis: R.rosterBasis(report), teamIds, rosters: state.rosters }, seasonLineups: state.lineups, preparation, roles, ...over });
const drafts = (lane = "0.2") => Object.fromEntries(teamIds.map((id, i) => [id, { lane: i ? "0" : lane, tempo: "0.1", teamfight: "-0.3" }]));

test("builds a frozen mixed snapshot from one verified capture; refuses without confirmation or preparation", async () => {
  const state = owner(), prep = await prepare(state);
  const built = await M.buildMixedSimulationInput(request(state, prep));
  assert.equal(built.ok, true, built.message);
  const snap = built.snapshot;
  assert.equal(snap.scope, S.MIXED_SEASON_SCOPE);
  assert.ok(Object.isFrozen(snap) && Object.isFrozen(snap.mixed.context));
  assert.equal(snap.mixed.context.analysis_as_of, prep.context.analysis_as_of, "as-of is the prepared one, not re-stamped");
  assert.deepEqual(snap.mixed.cards.map(c => [c.team_id, c.role, c.card_id, c.player_name, c.season]), [[blue.team_id, "TOP", nuguri.id, "Nuguri", 2022]]);
  assert.equal(snap.draft.roster.teams[blue.team_id].TOP, null);
  assert.equal((await M.buildMixedSimulationInput(request(state, prep, { confirmed: false }))).ok, false, "observation opt-in is not permission to run");
  assert.equal((await M.buildMixedSimulationInput(request(state, null))).ok, false);
});

test("refuses provenance changes (retrieved_at only), digest tampering, a 1ns as-of shift and owner mismatches", async () => {
  const state = owner(), prep = await prepare(state);
  const moved = structuredClone(rawCatalog);
  moved.sources[0].retrieved_at = moved.sources[0].retrieved_at.replace(/(\d)(\+00:00|Z)$/, (_, d, z) => `${(Number(d) + 1) % 10}${z}`);
  const movedCatalog = P.parseSeasonCardCatalog(moved);
  assert.equal((await M.buildMixedSimulationInput(request(state, { context: prep.context, catalog: movedCatalog }))).ok, false, "catalog provenance changed");
  const tamper = (patch) => ({ context: { ...structuredClone(prep.context), ...patch }, catalog });
  assert.equal((await M.buildMixedSimulationInput(request(state, tamper({ report_evidence_digest: "0".repeat(64) })))).ok, false);
  assert.equal((await M.buildMixedSimulationInput(request(state, tamper({ catalog_provenance_digest: "1".repeat(64) })))).ok, false);
  const shifted = prep.context.analysis_as_of.replace(/(\.\d+)?Z$/, m => `${m === "Z" ? "" : m.slice(0, -1)}${m === "Z" ? ".000000001" : "000000001".slice(m.length - 2)}Z`);
  assert.equal(O.compareInstants(shifted, prep.context.analysis_as_of), 1, `fixture: ${shifted} is a valid instant after ${prep.context.analysis_as_of}`);
  assert.equal((await M.buildMixedSimulationInput(request(state, tamper({ analysis_as_of: shifted })))).ok, false, "as-of +1ns no longer matches its key");
  // Owner state differs from the prepared context.
  const otherCurrent = structuredClone(state); otherCurrent.rosters[red.team_id].MID = otherCurrent.rosters[red.team_id].JUNGLE;
  assert.equal((await M.buildMixedSimulationInput(request(otherCurrent, prep))).ok, false, "duplicate / changed current player");
  const swapped = structuredClone(state); [swapped.rosters[red.team_id].MID, swapped.rosters[red.team_id].JUNGLE] = [state.rosters[red.team_id].JUNGLE, state.rosters[red.team_id].MID];
  assert.equal((await M.buildMixedSimulationInput(request(swapped, prep))).ok, false, "role swap");
  const missing = structuredClone(state); missing.lineups[blue.team_id].TOP = null;
  assert.equal((await M.buildMixedSimulationInput(request(missing, prep))).ok, false, "season slot missing in the owner lineup");
  const both = structuredClone(state); both.rosters[blue.team_id].TOP = state.fullRosters[blue.team_id].TOP;
  assert.equal((await M.buildMixedSimulationInput(request(both, prep))).ok, false, "current and season player in one slot");
  const otherTeams = { ...request(state, prep), redTeam: report.opponent_prep.teams[2] };
  assert.equal((await M.buildMixedSimulationInput(otherTeams)).ok, false, "team pair differs from the context");
  const badRoles = structuredClone(roles); badRoles[blue.team_id].TOP = badRoles[blue.team_id].JUNGLE;
  assert.equal((await M.buildMixedSimulationInput(request(state, prep, { roles: badRoles }))).ok, false, "duplicate role champion");
});

test("current-only key bytes are unchanged; mixed has its own domain; unknown scopes are refused", async () => {
  const state = owner();
  const current = S.buildSimulationReadiness({ report, blueTeam: blue, redTeam: red, selections, games: [], firstPickSide: "BLUE",
    roster: { basis: R.rosterBasis(report), teamIds, rosters: state.fullRosters }, roles });
  assert.equal(current.ok, true);
  const key = S.simulationInputKey(current.snapshot);
  assert.ok(!key.includes('"domain"') && !key.includes('"context"'));
  assert.ok(key.startsWith('{"model":'), "historical key layout");
  assert.equal(current.snapshot.scope, undefined);
  assert.throws(() => S.simulationInputKey({ ...current.snapshot, scope: "OTHER" }));
  assert.throws(() => S.simulationInputKey({ ...current.snapshot, mixed: {} }));
  const mixed = await M.buildMixedSimulationInput(request(state, await prepare(state)));
  const mixedKey = S.simulationInputKey(mixed.snapshot);
  assert.ok(mixedKey.startsWith('{"domain":"mixed-season-v1"'));
  assert.equal(S.sameSimulationInput(current.snapshot, mixed.snapshot), false);
  // Another season card in the same slot is a different identity even though the CURRENT slot is null in both.
  const other = catalog.cards.find(c => c.role === "TOP" && c.id !== nuguri.id && c.player_id !== nuguri.player_id);
  const state2 = owner(); state2.lineups[blue.team_id].TOP = { catalog_id: catalog.catalog_id, card_id: other.id, player_id: other.player_id };
  const mixed2 = await M.buildMixedSimulationInput(request(state2, await prepare(state2)));
  assert.equal(mixed2.ok, true, mixed2.message);
  assert.notEqual(S.simulationInputKey(mixed2.snapshot), mixedKey);
});

test("the model sees only team mapping + assumptions + rules + seed: same result for current-only and mixed context", async () => {
  const state = owner();
  const current = S.buildSimulationReadiness({ report, blueTeam: blue, redTeam: red, selections, games: [], firstPickSide: "BLUE",
    roster: { basis: R.rosterBasis(report), teamIds, rosters: state.fullRosters }, roles }).snapshot;
  const mixed = (await M.buildMixedSimulationInput(request(state, await prepare(state)))).snapshot;
  const a = X.buildExperimentRun(1, current, "4242", drafts()), b = X.buildExperimentRun(2, mixed, "4242", drafts());
  assert.equal(a.ok && b.ok, true);
  assert.deepEqual(b.run.input, a.run.input);
  assert.deepEqual(Object.keys(b.run.input).sort(), ["ruleset", "seed", "teams"]);
  assert.deepEqual(b.run.result, a.run.result);
  assert.equal(b.run.snapshot.scope, S.MIXED_SEASON_SCOPE, "the run keeps its own frozen mixed snapshot");
});

test("A/B on the same mixed snapshot compares; scope, context (as-of), season card and seed differences are refused first", async () => {
  const state = owner(), prep = await prepare(state);
  const snap = (await M.buildMixedSimulationInput(request(state, prep))).snapshot;
  const run = (id, s, d, seed = "4242") => { const r = X.buildExperimentRun(id, s, seed, d); assert.equal(r.ok, true); return r.run; };
  const A = C.freezeBaseline(run(1, snap, drafts("0.2")), Number.MAX_SAFE_INTEGER);
  assert.equal(A.ok, true);
  const B = run(2, snap, drafts("0.5"));
  const ok = C.compareExperimentRuns(A.baseline, B, B.endMinute);
  assert.equal(ok.ok, true, JSON.stringify(ok.refusals));
  assert.equal(ok.changeKind, "SINGLE");
  const codes = (b) => { const r = C.compareExperimentRuns(A.baseline, b, b.endMinute); assert.equal(r.ok, false); return r.refusals.map(x => x.code); };
  const current = S.buildSimulationReadiness({ report, blueTeam: blue, redTeam: red, selections, games: [], firstPickSide: "BLUE",
    roster: { basis: R.rosterBasis(report), teamIds, rosters: state.fullRosters }, roles }).snapshot;
  assert.deepEqual(codes(run(3, current, drafts("0.5"))), ["SCOPE"]);
  const later = (await M.buildMixedSimulationInput(request(state, await prepare(state, new Date(Date.parse(AS_OF()) + 1000).toISOString())))).snapshot;
  assert.ok(codes(run(4, later, drafts("0.5"))).includes("CONTEXT"), "re-stamped as-of is a different context");
  const other = catalog.cards.find(c => c.role === "TOP" && c.id !== nuguri.id && c.player_id !== nuguri.player_id);
  const state2 = owner(); state2.lineups[blue.team_id].TOP = { catalog_id: catalog.catalog_id, card_id: other.id, player_id: other.player_id };
  const swappedCard = (await M.buildMixedSimulationInput(request(state2, await prepare(state2, prep.context.analysis_as_of)))).snapshot;
  assert.ok(codes(run(5, swappedCard, drafts("0.5"))).includes("ROSTER"));
  assert.ok(codes(run(6, snap, drafts("0.5"), "7")).includes("SEED"));
});

test("one capture (Codex 79a0963 finding 1): mutating the caller's objects after the call never reaches the snapshot", async () => {
  const state = owner();
  const myReport = structuredClone(report), myCatalog = P.parseSeasonCardCatalog(rawCatalog), myRoles = structuredClone(roles);
  const [myBlue, myRed] = myReport.opponent_prep.teams;
  const slots = OS.observationSlotsOf(teamIds, state.rosters, state.lineups, myCatalog.catalog_id);
  const built = await O.buildRosterObservationContext({ report: myReport, catalog: myCatalog, analysis_as_of: AS_OF(), teams: slots.teams });
  const card = myCatalog.cards.find(c => c.id === nuguri.id);
  const pending = M.buildMixedSimulationInput({ ...request(state, { context: built.context, catalog: myCatalog }), report: myReport, blueTeam: myBlue, redTeam: myRed, roles: myRoles });
  card.player_name = "UNVERIFIED AFTER CALL"; card.season = 2099;
  myReport.cutoff = "2099-01-01T00:00:00Z";
  const row = myRoles[blue.team_id]; [row.TOP, row.JUNGLE] = [row.JUNGLE, row.TOP];
  const result = await pending;
  assert.equal(result.ok, true, result.message);
  assert.equal(result.snapshot.mixed.cards[0].player_name, "Nuguri");
  assert.equal(result.snapshot.mixed.cards[0].season, 2022);
  assert.equal(result.snapshot.cutoff, report.cutoff);
  assert.equal(result.snapshot.cutoff, result.snapshot.mixed.context.report_cutoff);
  assert.deepEqual(result.snapshot.roles, roles, "roles as they were at the call");
});

test("scope consistency before running (Codex 79a0963 finding 2): unknown or contradictory scopes never run or become trusted", async () => {
  const state = owner();
  const mixed = (await M.buildMixedSimulationInput(request(state, await prepare(state)))).snapshot;
  const current = S.buildSimulationReadiness({ report, blueTeam: blue, redTeam: red, selections, games: [], firstPickSide: "BLUE",
    roster: { basis: R.rosterBasis(report), teamIds, rosters: state.fullRosters }, roles }).snapshot;
  const bad = [
    { ...structuredClone(mixed), scope: "UNKNOWN_SCOPE" },
    (() => { const x = structuredClone(mixed); delete x.mixed; return x; })(),
    (() => { const x = structuredClone(mixed); delete x.scope; return x; })(),
    { ...structuredClone(current), mixed: structuredClone(mixed.mixed) },
  ];
  for (const snapshot of bad) {
    assert.equal(X.validateRunInputs(snapshot, "4242", drafts()).ok, false);
    const run = X.buildExperimentRun(900, snapshot, "4242", drafts());
    assert.equal(run.ok, false);
    assert.equal(run.run, undefined);
  }
  for (const snapshot of [mixed, current]) assert.equal(X.buildExperimentRun(901, snapshot, "4242", drafts()).ok, true, "valid scopes still run");
});

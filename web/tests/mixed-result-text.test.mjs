import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { before, after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "./vite-server.mjs";

// Plain-text copy of one completed MIXED_SEASON_V1 run: the full frozen reference context, nothing shortened,
// any inconsistency refuses the whole text. Current-only text is unchanged.
let vite, T, M, S, X, O, OS, R, P, agent, report, catalog, rawCatalog, blue, red, teamIds, nuguri, selections, roles;
before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, publicDir: false,
    server: { middlewareMode: true, watch: null }, appType: "custom", logLevel: "silent" });
  M = await vite.ssrLoadModule("/app/mixed-simulation-input.ts");
  T = await vite.ssrLoadModule("/app/experiment-result-text.ts");
  S = await vite.ssrLoadModule("/app/simulation-scenario.ts");
  X = await vite.ssrLoadModule("/app/experiment-replay.ts");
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


async function runs() {
  const state = owner(), prep = await prepare(state);
  const mixed = (await M.buildMixedSimulationInput(request(state, prep))).snapshot;
  const current = S.buildSimulationReadiness({ report, blueTeam: blue, redTeam: red, selections, games: [], firstPickSide: "BLUE",
    roster: { basis: R.rosterBasis(report), teamIds, rosters: state.fullRosters }, roles }).snapshot;
  const m = X.buildExperimentRun(1, mixed, "4242", drafts()), c = X.buildExperimentRun(2, current, "4242", drafts());
  assert.equal(m.ok && c.ok, true);
  return { mixed: m.run, current: c.run, prep };
}
const nameOf = id => `이름-${id}`;
const text = (run, minute = run.endMinute) => T.buildExperimentResultText(run, minute, { nameOf });
const editable = run => structuredClone(run);

test("mixed text carries the whole frozen context: ten players, season card, champions, cutoffs, as-of, digests, model", async () => {
  const { mixed } = await runs();
  const out = text(mixed);
  assert.equal(out.ok, true, out.reason);
  const t = out.text, ctx = mixed.snapshot.mixed.context;
  for (const value of [ctx.report_cutoff, ctx.catalog_cutoff, ctx.analysis_as_of, ctx.report_evidence_digest, ctx.catalog_id, ctx.catalog_provenance_digest, ctx.context_key, mixed.snapshot.model]) {
    assert.ok(t.includes(value), `whole value printed: ${value}`);
  }
  for (const teamId of teamIds) for (const role of R.ROSTER_ROLES) {
    const slot = ctx.teams[teamId][role];
    assert.ok(t.includes(slot.player_id));
    if (slot.kind === "CURRENT") assert.ok(t.includes(`[${slot.source_team_id}]`));
    else { assert.ok(t.includes(`카드 ID ${slot.card_id}`)); assert.ok(t.includes("2022 시즌")); assert.ok(t.includes("시즌 선수 Nuguri")); }
    const champion = mixed.snapshot.roles[teamId][role];
    assert.ok(t.includes(`챔피언 이름-${champion} [${champion}]`));
  }
  assert.ok(t.includes("고정 재현 번호 4242") && t.includes("팀 가정") && t.includes("모델 내부 승자"));
  // Human-readable provenance (Codex #172 finding 2): source versions and the season card's fixed observed team(s).
  for (const source of mixed.snapshot.sourceVersions) assert.ok(t.includes(source), `source version printed whole: ${source}`);
  assert.ok(t.includes(`분석 자료 출처 버전 ${mixed.snapshot.sourceVersions.join(" · ")}`));
  const card = mixed.snapshot.mixed.cards[0];
  assert.ok(card.team_names.length > 0);
  assert.ok(t.includes(`(2022 시즌 · 관측 팀 ${card.team_names.join("·")} · 카드 ID ${card.card_id}`));
  assert.ok(t.includes(T.MIXED_RESULT_TEXT_BOUNDARY) && t.includes("실행을 복원하는 링크가 아닙니다"));
  assert.ok(t.length > T.MAX_RESULT_TEXT_CHARS && t.length <= T.MAX_MIXED_RESULT_TEXT_CHARS, `mixed cap is its own (${t.length})`);
});

test("current-only text is unchanged (no mixed section) and nothing is copied before the end", async () => {
  const { current, mixed } = await runs();
  const out = text(current);
  assert.equal(out.ok, true);
  assert.ok(!out.text.includes("혼합 명단") && !out.text.includes("모델 fearless"));
  assert.deepEqual(T.buildExperimentResultText(current, current.endMinute), out, "nameOf does not change current-only text");
  assert.deepEqual(text(mixed, mixed.endMinute - 1), { ok: false, reason: "NOT_COMPLETE" });
});

test("any inconsistency refuses the whole mixed text; display names are cleaned but IDs stay whole", async () => {
  const { mixed } = await runs();
  const blueId = blue.team_id;
  const cases = {
    unknownScope: r => { r.snapshot.scope = "UNKNOWN"; },
    missingContext: r => { delete r.snapshot.mixed; },
    scopeWithoutMixed: r => { delete r.snapshot.scope; },
    wrongCard: r => { r.snapshot.mixed.cards[0].card_id = "0".repeat(64); },
    extraCard: r => { r.snapshot.mixed.cards.push({ ...r.snapshot.mixed.cards[0] }); },
    noCard: r => { r.snapshot.mixed.cards = []; },
    currentMismatch: r => { r.snapshot.draft.roster.teams[red.team_id].MID = r.snapshot.draft.roster.teams[red.team_id].JUNGLE; },
    seasonSlotFilled: r => { r.snapshot.draft.roster.teams[blueId].TOP = r.snapshot.draft.roster.teams[blueId].JUNGLE; },
    cutoffMismatch: r => { r.snapshot.cutoff = "2099-01-01T00:00:00Z"; },
    badDigest: r => { r.snapshot.mixed.context.context_key = "XYZ"; },
    missingRole: r => { delete r.snapshot.roles[blueId].MID; },
  };
  for (const [name, mutate] of Object.entries(cases)) {
    const r = editable(mixed); mutate(r);
    const out = text(r);
    assert.equal(out.ok, false, name);
  }
});

test("only the in-page trusted mixed run is accepted (Codex #172 finding 1): copies, JSON round trips and edits refuse", async () => {
  const { mixed, current } = await runs();
  assert.equal(X.isTrustedRun(mixed), true);
  assert.equal(text(mixed).ok, true);
  assert.equal(text(structuredClone(mixed)).ok, false, "an unmodified copy is not the run");
  assert.equal(text(JSON.parse(JSON.stringify(mixed))).ok, false);
  const tampered = structuredClone(mixed);
  tampered.snapshot.mixed.cards[0].season = 2099;
  tampered.snapshot.mixed.context.catalog_provenance_digest = "0".repeat(64);
  assert.equal(text(tampered).ok, false);
  // Current-only keeps its existing acceptance (copies of current-only runs are still formatted as before).
  assert.equal(T.buildExperimentResultText(structuredClone(current), current.endMinute).ok, true);
});

test("display names in a trusted mixed run are cleaned; IDs stay whole", async () => {
  // Build everything from a report whose current player name contains bidi/newline characters.
  const myReport = structuredClone(report);
  const redTeam = myReport.opponent_prep.teams.find(t => t.team_id === red.team_id);
  const profile = redTeam.player_profiles.find(p => p.role === "MID") ?? redTeam.player_profiles[0];
  const realName = profile.player_name;
  profile.player_name = `${realName}‮\n가짜`;
  const index = R.buildRosterIndex(myReport.opponent_prep.teams);
  const rosters = R.observedRosters(myReport.opponent_prep.teams, teamIds, index);
  rosters[blue.team_id].TOP = null;
  const lineups = { [blue.team_id]: { ...P.emptySeasonSlots(), TOP: { catalog_id: catalog.catalog_id, card_id: nuguri.id, player_id: nuguri.player_id } }, [red.team_id]: P.emptySeasonSlots() };
  const slots = OS.observationSlotsOf(teamIds, rosters, lineups, catalog.catalog_id);
  const built = await O.buildRosterObservationContext({ report: myReport, catalog, analysis_as_of: AS_OF(), teams: slots.teams });
  assert.equal(built.ok, true, built.message);
  const [myBlue, myRed] = [myReport.opponent_prep.teams.find(t => t.team_id === blue.team_id), redTeam];
  const snap = await M.buildMixedSimulationInput({ confirmed: true, report: myReport, blueTeam: myBlue, redTeam: myRed, selections, games: [], firstPickSide: "BLUE",
    roster: { basis: R.rosterBasis(myReport), teamIds, rosters }, seasonLineups: lineups, preparation: { context: built.context, catalog }, roles });
  assert.equal(snap.ok, true, snap.message);
  const run = X.buildExperimentRun(7, snap.snapshot, "4242", drafts());
  const out = text(run.run);
  assert.equal(out.ok, true, out.reason);
  assert.ok(!/‮/.test(out.text));
  const line = out.text.split("\n").find(l => l.includes(`${realName} 가짜`));
  assert.ok(line, "name cleaned onto one line");
  const slot = run.run.snapshot.mixed.context.teams[red.team_id];
  const player = Object.values(slot).find(x => x.kind === "CURRENT" && line.includes(x.player_id));
  assert.ok(player, "the whole player ID is on the same line");
});

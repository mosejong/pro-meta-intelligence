import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { before, after, test } from "node:test";
import { createServer } from "./vite-server.mjs";

// LM29: the mock draft opens with custom '블루 팀' vs '레드 팀'; pro teams come from '프로팀 불러오기'.
let vite, custom, types, session, share, agent, defaults, assets, feed;
before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, publicDir: false,
    server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  custom = await vite.ssrLoadModule("/app/custom-teams.ts");
  types = await vite.ssrLoadModule("/app/radar-types.ts");
  session = await vite.ssrLoadModule("/app/draft-session.ts");
  share = await vite.ssrLoadModule("/app/draft-share.ts");
  agent = await vite.ssrLoadModule("/app/draft-agent.ts");
  defaults = await vite.ssrLoadModule("/app/team-defaults.ts");
  assets = await vite.ssrLoadModule("/app/champion-assets.ts");
  feed = JSON.parse(await readFile(new URL("../public/feed/current.json", import.meta.url), "utf8"));
});
after(async () => { await vite?.close(); });

/**
 * One draft step that must move the draft forward. `applyDraftSelection` returns the same list for a refused
 * (locked or empty) champion, so a draft loop would spin forever in one synchronous call, where `--test-timeout`
 * cannot stop it. This fails the test instead; draft loops below are also capped at the 20 draft turns.
 */
function advance(selections, championId) {
  assert.ok(selections.length < 20, "a draft has at most 20 turns");
  assert.equal(typeof championId, "string", "the loop has a champion to select");
  const next = agent.applyDraftSelection(selections, championId, [], "BLUE");
  assert.equal(next.length, selections.length + 1, `${championId} was accepted (turn ${selections.length + 1})`);
  return next;
}

test("withCustomTeams adds both custom teams first, keeps team_count, and stays a valid report", () => {
  const before = structuredClone(feed);
  const report = custom.withCustomTeams(feed);
  assert.deepEqual(feed, before, "input is never mutated");
  const teams = report.opponent_prep.teams;
  assert.deepEqual(teams.slice(0, 2).map(team => [team.team_id, team.team_name]),
    [[custom.CUSTOM_BLUE_TEAM_ID, "블루 팀"], [custom.CUSTOM_RED_TEAM_ID, "레드 팀"]]);
  assert.deepEqual(teams.slice(2), feed.opponent_prep.teams);
  assert.equal(report.opponent_prep.team_count, teams.length);
  assert.equal(new Set(teams.map(team => team.team_id)).size, teams.length);
  assert.equal(types.isRadarReport(report), true);
  for (const team of teams.slice(0, 2)) {
    assert.equal(team.game_count, 0);
    assert.deepEqual(team.player_profiles, [], "no player records");
    assert.deepEqual(team.evidence.match_ids, []);
  }
});

test("withCustomTeams is idempotent and stable per input object", () => {
  const once = custom.withCustomTeams(feed);
  assert.equal(custom.withCustomTeams(feed), once, "same input object → same output object");
  assert.equal(custom.withCustomTeams(once), once, "already injected → returned as is");
  const copy = structuredClone(once);
  assert.equal(custom.withCustomTeams(copy), copy, "a saved copy with both teams is not injected twice");
  assert.equal(copy.opponent_prep.teams.length, once.opponent_prep.teams.length);
});

test("withCustomTeams leaves reports it cannot extend safely unchanged", () => {
  const noPrep = structuredClone(feed); delete noPrep.opponent_prep;
  assert.equal(custom.withCustomTeams(noPrep), noPrep);
  const notArray = structuredClone(feed); notArray.opponent_prep.teams = null;
  assert.equal(custom.withCustomTeams(notArray), notArray);
  const empty = structuredClone(feed); empty.opponent_prep.teams = []; empty.opponent_prep.team_count = 0;
  const extended = custom.withCustomTeams(empty);
  assert.deepEqual(extended.opponent_prep.teams.map(team => team.team_id), [...custom.CUSTOM_TEAM_IDS]);
  // A feed team already using one custom ID would create duplicate IDs (invalid saves): no injection.
  const clash = structuredClone(feed); clash.opponent_prep.teams[0].team_id = custom.CUSTOM_RED_TEAM_ID;
  assert.equal(custom.withCustomTeams(clash), clash);
  assert.equal(custom.defaultCustomMatchup(clash.opponent_prep.teams), null, "then the studio falls back to the pro default");
});

test("isCustomTeamId, proTeams and the default matchups", () => {
  for (const value of [custom.CUSTOM_BLUE_TEAM_ID, custom.CUSTOM_RED_TEAM_ID]) assert.equal(custom.isCustomTeamId(value), true);
  for (const value of [undefined, null, "", 0, NaN, {}, [custom.CUSTOM_BLUE_TEAM_ID], feed.opponent_prep.teams[0].team_id]) assert.equal(custom.isCustomTeamId(value), false);
  const teams = custom.withCustomTeams(feed).opponent_prep.teams;
  assert.deepEqual(custom.proTeams(teams), feed.opponent_prep.teams);
  const matchup = custom.defaultCustomMatchup(teams);
  assert.deepEqual([matchup.blue.team_name, matchup.red.team_name], ["블루 팀", "레드 팀"]);
  assert.equal(custom.defaultCustomMatchup(feed.opponent_prep.teams), null);
  // '프로팀 불러오기' loads exactly the earlier pro default (custom teams never take part).
  const pro = defaults.defaultDraftMatchup(custom.proTeams(teams));
  assert.deepEqual([pro.blue.team_id, pro.red.team_id],
    [defaults.defaultDraftMatchup(feed.opponent_prep.teams).blue.team_id, defaults.defaultDraftMatchup(feed.opponent_prep.teams).red.team_id]);
  assert.notEqual(custom.customTeamFor("BLUE"), custom.customTeamFor("BLUE"), "fresh copies, no shared mutable constant");
  assert.equal(custom.CUSTOM_TEAM_NOTE.includes("\n"), false, "the note is one line");
});

test("a custom-team board saves, restores and shares like a pro board", () => {
  const report = custom.withCustomTeams(feed);
  const [blue, red] = report.opponent_prep.teams;
  const champions = ["Ahri", "Vi", "Azir", "Orianna"];
  let selections = [];
  for (const id of champions) selections = agent.applyDraftSelection(selections, id, [], "BLUE");
  assert.equal(selections.length, champions.length);
  const text = agent.serializeDraftScenario(report, blue, red, selections, [], null, "BLUE");
  const parsed = session.parseDraftSession(text);
  assert.equal(parsed.ok, true, parsed.error);
  assert.equal(parsed.session.blueTeamId, custom.CUSTOM_BLUE_TEAM_ID);
  assert.equal(parsed.session.redTeamId, custom.CUSTOM_RED_TEAM_ID);
  assert.deepEqual(parsed.session.selections, selections);
  // The receiver's studio report also carries the custom teams, so the link opens there.
  const url = share.createDraftShareUrl("https://example.org/app/", parsed.session);
  const received = share.parseDraftShareUrl(url, custom.withCustomTeams(structuredClone(feed)));
  assert.equal(received.blueTeamId, custom.CUSTOM_BLUE_TEAM_ID);
  assert.deepEqual(received.selections, selections);
  // A plain feed report (no custom teams) still rejects it with the existing message.
  assert.throws(() => share.parseDraftShareUrl(url, feed), /서로 다른 두 팀/);
});

test("cross-review 1 (F10): a save written before LM29 (raw feed, pro teams) still restores with its pro teams", () => {
  const [blue, red] = feed.opponent_prep.teams;
  let selections = [];
  for (const id of ["Ahri", "Vi"]) selections = agent.applyDraftSelection(selections, id, [], "BLUE");
  const old = agent.serializeDraftScenario(feed, blue, red, selections, [], null, "BLUE");
  const parsed = session.parseDraftSession(old);
  assert.equal(parsed.ok, true, parsed.error);
  assert.deepEqual([parsed.session.blueTeamId, parsed.session.redTeamId], [blue.team_id, red.team_id]);
  assert.deepEqual(parsed.session.selections, selections);
  // The studio's report for it gains the custom teams without moving the saved pro teams.
  const studio = custom.withCustomTeams(parsed.session.report);
  assert.ok(studio.opponent_prep.teams.some(team => team.team_id === blue.team_id));
  assert.ok(studio.opponent_prep.teams.some(team => team.team_id === red.team_id));
  // Re-saving after LM29 (custom teams injected) still parses with the same pro teams and picks.
  const again = session.parseDraftSession(agent.serializeDraftScenario(studio, blue, red, selections, [], null, "BLUE"));
  assert.equal(again.ok, true, again.error);
  assert.deepEqual([again.session.blueTeamId, again.session.redTeamId], [blue.team_id, red.team_id]);
});

test("test run 1: the draft agent still offers 안전안·압박안·실험안 on a custom board (safe option from the global radar)", () => {
  const report = custom.withCustomTeams(feed);
  const [blue, red] = report.opponent_prep.teams;
  const proBlue = feed.opponent_prep.teams.find(team => team.priority_picks.length);
  const lanes = frame => frame.options.map(option => option.lane);
  // Blue ban (observes red), then blue pick after the ban phase (observes blue): both custom → three radar options.
  let selections = [];
  for (const kind of ["BAN", "PICK"]) {
    while (agent.nextDraftTurn(selections, "BLUE")?.kind !== kind || agent.nextDraftTurn(selections, "BLUE")?.side !== "BLUE") {
      const frame = agent.buildDraftAgentFrame(report, blue, red, selections, [], "BLUE");
      selections = advance(selections, frame.options.at(-1)?.champion_id);
    }
    const frame = agent.buildDraftAgentFrame(report, blue, red, selections, [], "BLUE");
    assert.equal(frame.status, "ACTIVE");
    assert.deepEqual(lanes(frame), ["SAFE", "PRESSURE", "EXPERIMENT"], kind);
    assert.equal(new Set(frame.options.map(option => option.champion_id)).size, 3, "three distinct champions");
    for (const option of frame.options) {
      assert.equal(option.confidence, "LOW", "no team record → low sample");
      assert.deepEqual(option.team_evidence_ids, []);
      assert.match(option.observation, /글로벌 레이더/, "grounded in the global radar");
      assert.ok(!selections.some(selection => selection.champion_id === option.champion_id), "never a locked champion");
    }
  }
  // A pro team's safe option is unchanged: it still comes from that team's own picks.
  // Blue's first ban observes red, so with the same pro red team the safe option is the same as on a pro board.
  const proRed = feed.opponent_prep.teams.find(team => team !== proBlue && team.priority_picks.length);
  const proFrame = agent.buildDraftAgentFrame(feed, proBlue, proRed, [], [], "BLUE");
  const mixed = agent.buildDraftAgentFrame(report, blue, proRed, [], [], "BLUE");
  const safeOf = frame => frame.options.find(option => option.lane === "SAFE");
  assert.ok(safeOf(proFrame), "the pro board has a safe option");
  assert.equal(safeOf(mixed).champion_id, safeOf(proFrame).champion_id);
  assert.equal(safeOf(mixed).evidence_team_name, proRed.team_name);
  // Champions locked by an earlier series game (previousPicks) are never offered either.
  const first = agent.buildDraftAgentFrame(report, blue, red, [], [], "BLUE").options.map(option => option.champion_id);
  const series = agent.buildDraftAgentFrame(report, blue, red, [], first, "BLUE");
  assert.equal(series.options.length, 3);
  assert.ok(series.options.every(option => !first.includes(option.champion_id)), "earlier-game picks stay locked");
  // A feed with no radar entry at all: no invented options (the panel shows its existing 'NO GROUNDED OPTION').
  const empty = agent.buildDraftAgentFrame({ ...report, entries: [] }, blue, red, [], [], "BLUE");
  assert.equal(empty.status, "ACTIVE");
  assert.deepEqual(empty.options, []);
  // Same-team / missing team guards are unchanged.
  assert.equal(agent.buildDraftAgentFrame(report, blue, blue, [], [], "BLUE").status, "UNAVAILABLE");
  assert.equal(agent.buildDraftAgentFrame(report, null, red, [], [], "BLUE").status, "UNAVAILABLE");
});

// A small-sample option's radar evidence is exactly the chosen entry's own (the rank in its text names that entry).
function assertOwnRadarEvidence(report, option) {
  const key = id => assets.championAssetId(id).toLocaleLowerCase("en-US");
  const rank = Number(option.observation.match(/글로벌 레이더 #(\d+)/)?.[1]);
  const entry = report.entries.find(item => !item.eligible_for_review && item.rank === rank && key(item.champion_id) === key(option.champion_id) &&
    JSON.stringify([...new Set(item.evidence_event_ids)].sort()) === JSON.stringify(option.global_evidence_ids));
  assert.ok(entry, `${option.champion_id}: global evidence is its own small-sample radar entry (#${rank})`);
}

test("test run 2: with only two reviewable radar entries a custom board still offers all three lanes", () => {
  // The published SSR feed had exactly two review-eligible radar entries: SAFE and PRESSURE took both, EXPERIMENT was empty.
  const key = id => assets.championAssetId(id).toLocaleLowerCase("en-US");
  const report = custom.withCustomTeams(feed);
  const [blue, red] = report.opponent_prep.teams;
  const champions = new Set(report.entries.map(entry => key(entry.champion_id)));
  assert.ok(champions.size >= 4, "the feed has enough radar champions for this test");
  // Keep exactly two reviewable champions (the two best ranked; every other entry becomes a small sample).
  const eligible = [];
  for (const entry of [...report.entries].sort((a, b) => a.rank - b.rank)) {
    if (eligible.length < 2 && !eligible.includes(key(entry.champion_id))) eligible.push(key(entry.champion_id));
  }
  assert.equal(eligible.length, 2);
  const short = { ...report, entries: report.entries.map(entry => ({ ...entry, eligible_for_review: eligible.includes(key(entry.champion_id)) })) };
  const lanes = frame => frame.options.map(option => option.lane);
  const frame = agent.buildDraftAgentFrame(short, blue, red, [], [], "BLUE");
  assert.deepEqual(lanes(frame), ["SAFE", "PRESSURE", "EXPERIMENT"]);
  const [safe, pressure, experiment] = frame.options;
  assert.deepEqual([safe.champion_id, pressure.champion_id].map(key).sort(), [...eligible].sort(), "reviewable entries come first");
  assert.ok(!eligible.includes(key(experiment.champion_id)), "the third lane comes from a small-sample radar entry");
  assert.match(experiment.observation, /글로벌 레이더 #\d+ 후보 · 표본 부족/);
  assert.equal(experiment.confidence, "LOW");
  assertOwnRadarEvidence(short, experiment);
  for (const option of [safe, pressure]) assert.doesNotMatch(option.observation, /표본 부족/);
  // A whole custom draft on that short feed: three distinct, unlocked options on every turn while three champions remain.
  let selections = [];
  while (agent.nextDraftTurn(selections, "BLUE")) {
    const current = agent.buildDraftAgentFrame(short, blue, red, selections, [], "BLUE");
    const remaining = [...champions].filter(id => !selections.some(selection => key(selection.champion_id) === id)).length;
    if (remaining < 3) break;
    assert.deepEqual(lanes(current), ["SAFE", "PRESSURE", "EXPERIMENT"], `turn ${selections.length + 1}`);
    assert.equal(new Set(current.options.map(option => key(option.champion_id))).size, 3);
    for (const option of current.options) assert.ok(!selections.some(selection => key(selection.champion_id) === key(option.champion_id)), "never a locked champion");
    selections = advance(selections, current.options[0].champion_id);
  }
  assert.ok(selections.length >= Math.min(20, champions.size - 2), "the draft advanced through the agent's options");
  // A pro-only board never uses small-sample entries, even on the short feed: every option is a team pick or reviewable.
  const pros = feed.opponent_prep.teams;
  const teamPicks = new Set([...pros[0].priority_picks, ...pros[1].priority_picks].map(pick => key(pick.champion_id)));
  for (const option of agent.buildDraftAgentFrame(short, pros[0], pros[1], [], [], "BLUE").options) {
    assert.doesNotMatch(option.observation, /표본 부족/);
    assert.ok(teamPicks.has(key(option.champion_id)) || eligible.includes(key(option.champion_id)), option.champion_id);
  }
});

test("cross-review 1 (F6/F15): on a pro vs custom board a small-sample option stays '표본 부족' and LOW even with a strong pro record", () => {
  const key = id => assets.championAssetId(id).toLocaleLowerCase("en-US");
  const report = custom.withCustomTeams(feed);
  const red = report.opponent_prep.teams[1];
  // Every radar entry is a small sample; the pro blue team has strong records of the two best-ranked radar champions.
  const short = { ...report, entries: report.entries.map(entry => ({ ...entry, eligible_for_review: false })) };
  const ranked = [];
  for (const entry of [...short.entries].sort((a, b) => a.rank - b.rank)) if (!ranked.includes(key(entry.champion_id))) ranked.push(key(entry.champion_id));
  assert.ok(ranked.length >= 9, "enough radar champions for six bans and three options");
  const [first, second] = ranked.map(id => short.entries.find(entry => key(entry.champion_id) === id).champion_id);
  const proSource = feed.opponent_prep.teams.find(team => team.priority_picks.length);
  const strongPick = championId => ({ ...structuredClone(proSource.priority_picks[0]), champion_id: championId,
    game_rate: 0.5, phase_1_count: 4, evidence_event_ids: ["lm29-e1", "lm29-e2", "lm29-e3"] });
  const blue = { ...structuredClone(proSource), game_count: 10, priority_picks: [strongPick(first), strongPick(second)] };
  assert.equal(custom.isCustomTeamId(blue.team_id), false);
  // Six bans on other champions, then blue's first pick observes blue (the pro team).
  const bans = ranked.slice(2).map(id => short.entries.find(entry => key(entry.champion_id) === id).champion_id);
  let selections = [];
  while (!(agent.nextDraftTurn(selections, "BLUE").kind === "PICK" && agent.nextDraftTurn(selections, "BLUE").side === "BLUE")) {
    selections = advance(selections, bans.shift());
  }
  const frame = agent.buildDraftAgentFrame(short, blue, red, selections, [], "BLUE");
  assert.deepEqual(frame.options.map(option => option.lane), ["SAFE", "PRESSURE", "EXPERIMENT"]);
  const [safe, pressure] = frame.options;
  // SAFE is blue's own record (not a radar backup): unchanged wording and the record's own confidence.
  assert.ok([first, second].map(key).includes(key(safe.champion_id)));
  assert.doesNotMatch(safe.observation, /표본 부족/);
  assert.equal(safe.confidence, "HIGH");
  // PRESSURE came from the small-sample radar backup although blue has a strong record of it.
  assert.ok([first, second].map(key).includes(key(pressure.champion_id)));
  assert.notEqual(key(pressure.champion_id), key(safe.champion_id));
  assert.match(pressure.observation, /공개 경기에서 50% 픽 · 1페이즈 4회 · 글로벌 레이더 #\d+ 표본 부족/);
  assert.equal(pressure.confidence, "LOW", "a small-sample backup is never more than LOW");
  // Team and radar evidence stay separate: the team's own records, and exactly the chosen radar entry's evidence.
  assert.deepEqual(pressure.team_evidence_ids, ["lm29-e1", "lm29-e2", "lm29-e3"]);
  assertOwnRadarEvidence(short, pressure);
  assert.deepEqual(pressure.evidence_ids, [...new Set([...pressure.team_evidence_ids, ...pressure.global_evidence_ids])].sort(), "evidence_ids is the union, as before");
  for (const option of frame.options.filter(option => /표본 부족/.test(option.observation))) assert.equal(option.confidence, "LOW");
});

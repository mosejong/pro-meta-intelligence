import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "./vite-server.mjs";

// LM20a: draft → default assumption suggestion (authored rules).
// LM20b: screen wiring (suggestion panel, result-kind boundary) and the draft-strategy A/B path.
test("LM20a draft assumption suggestion rules", async (t) => {
  const vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
    publicDir: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try {
    const G = await vite.ssrLoadModule("/app/draft-assumption-suggestion.ts");
    const E = await vite.ssrLoadModule("/app/experiment-replay.ts");
    const S = await vite.ssrLoadModule("/app/simulation-scenario.ts");
    const R = await vite.ssrLoadModule("/app/roster-scenario.ts");
    const D = await vite.ssrLoadModule("/app/draft-agent.ts");
    const C = await vite.ssrLoadModule("/app/draft-comparison.ts");
    const X = await vite.ssrLoadModule("/app/experiment-comparison.ts");
    const { ExperimentReplayPanel } = await vite.ssrLoadModule("/app/experiment-replay-panel.tsx");
    const { DraftChangeBasis } = await vite.ssrLoadModule("/app/experiment-comparison-panel.tsx");
    const P = await vite.ssrLoadModule("/app/draft-assumption-suggestion-panel.tsx");
    const baseReport = JSON.parse(await readFile(new URL("../public/feed/current.json", import.meta.url), "utf8"));
    const ROLES = R.ROSTER_ROLES;
    const pp = (champion_id, role, game_count) => ({ champion_id, role, game_count, game_rate: 0.1, phase_1_count: 0, phase_2_count: 0, evidence_event_ids: [] });

    /** Report copy with controlled priority picks and roster-player champions (only fields the rules read). */
    function reportOf({ extraRedPriority = [] } = {}) {
      const report = structuredClone(baseReport);
      const [tA, tB] = report.opponent_prep.teams;
      tA.priority_picks = [pp("Gnar", "TOP", 3), pp("Jarvan IV", "JUNGLE", 3), pp("Azir", "MID", 2), pp("Kalista", "BOTTOM", 2)];
      tB.priority_picks = [pp("Ahri", "MID", 4), pp("Vi", "JUNGLE", 3), pp("Rell", "SUPPORT", 2), ...extraRedPriority];
      const players = [...R.buildRosterIndex(report.opponent_prep.teams).players.values()];
      const profileOf = (p) => report.opponent_prep.teams.find((team) => team.team_id === p.source_team_id).player_profiles.find((x) => x.player_id === p.player_id);
      const slots = Object.fromEntries([tA.team_id, tB.team_id].map((id, n) => [id, Object.fromEntries(ROLES.map((role, r) => [role, players[n * 5 + r]]))]));
      for (const p of players.slice(0, 10)) profileOf(p).champions = [];
      const champ = (champion_id, game_count) => ({ champion_id, game_count, game_rate: 0.1, evidence_event_ids: [] });
      profileOf(slots[tA.team_id].TOP).champions = [champ("Gnar", 4)];
      profileOf(slots[tA.team_id].MID).champions = [champ("Orianna", 2)];
      profileOf(slots[tB.team_id].JUNGLE).champions = [champ("Vi", 5)];
      return { report, tA, tB, slots };
    }

    function selectionsOf(plan) {
      const queues = { BLUE: { BAN: [...plan.BLUE.BAN], PICK: [...plan.BLUE.PICK] }, RED: { BAN: [...plan.RED.BAN], PICK: [...plan.RED.PICK] } };
      let selections = [];
      for (const turn of D.draftSequence("BLUE")) selections = D.applyDraftSelection(selections, queues[turn.side][turn.kind].shift(), [], "BLUE");
      assert.equal(selections.length, 20);
      return selections;
    }
    const draft1 = {
      BLUE: { PICK: ["Gnar", "Jarvan IV", "Orianna", "Kalista", "Nautilus"], BAN: ["Ahri", "Rell", "Zed", "Yone", "Kindred"] },
      RED: { PICK: ["Vi", "Syndra", "Rumble", "Varus", "Braum"], BAN: ["Azir", "Lulu", "Sylas", "Ezreal", "Poppy"] },
    };
    const draft2 = {
      BLUE: { PICK: ["Renekton", "Jarvan IV", "Orianna", "Kalista", "Nautilus"], BAN: ["Ahri", "Rell", "Zed", "Yone", "Vi"] },
      RED: { PICK: ["Sejuani", "Syndra", "Rumble", "Varus", "Braum"], BAN: ["Azir", "Lulu", "Sylas", "Ezreal", "Poppy"] },
    };
    const rolesOf = (plan) => ({
      BLUE: Object.fromEntries(ROLES.map((role, i) => [role, plan.BLUE.PICK[i]])),
      RED: { TOP: plan.RED.PICK[2], JUNGLE: plan.RED.PICK[0], MID: plan.RED.PICK[1], BOTTOM: plan.RED.PICK[3], SUPPORT: plan.RED.PICK[4] },
    });

    /** `rosterShift` swaps team A's SUPPORT for a player outside the ten slots (roster-only difference). */
    function snapshotOf(ctx, plan, { rosterShift = 0 } = {}) {
      const { report, tA, tB, slots } = ctx;
      const players = [...R.buildRosterIndex(report.opponent_prep.teams).players.values()];
      if (rosterShift) assert.ok(players.length > 10 + rosterShift, "the feed has a player outside the ten slots");
      const rosters = Object.fromEntries([tA.team_id, tB.team_id].map((id) => [id, Object.fromEntries(ROLES.map((role) => {
        const p = rosterShift && id === tA.team_id && role === "SUPPORT" ? players[10 + rosterShift] : slots[id][role];
        return [role, { source_team_id: p.source_team_id, player_id: p.player_id }];
      }))]));
      const roles = rolesOf(plan);
      const result = S.buildSimulationReadiness({ report, blueTeam: tA, redTeam: tB, selections: selectionsOf(plan), games: [], firstPickSide: "BLUE",
        roster: { basis: R.rosterBasis(report), teamIds: [tA.team_id, tB.team_id].sort(), rosters }, roles: { [tA.team_id]: roles.BLUE, [tB.team_id]: roles.RED } });
      assert.equal(result.ok, true, JSON.stringify(result.issues));
      return result.snapshot;
    }

    const ctx = reportOf();
    const s1 = snapshotOf(ctx, draft1);
    const s2 = snapshotOf(ctx, draft2);
    const A = ctx.tA.team_id, B = ctx.tB.team_id;
    const rules = (team) => team.reasons.map((r) => [r.rule, r.delta, r.items.map((i) => i.champion)]);

    await t.test("draft 1: suggested values and one reason per rule, keyed by source team ID", () => {
      const s = G.suggestAssumptions(ctx.report, s1);
      assert.equal(s.ok, true, s.message);
      assert.equal(s.rules, G.SUGGESTION_RULES_VERSION);
      assert.deepEqual(Object.keys(s.teams).sort(), [A, B].sort());
      assert.deepEqual(s.teams[A].assumptions, { lane: 0.2, tempo: 0.2, teamfight: 0.1 });
      assert.deepEqual(rules(s.teams[A]), [
        ["PLAYER_OBSERVED", 0.2, ["Gnar", "Orianna"]],
        ["OWN_PRIORITY_PICKED", 0.3, ["Gnar", "JarvanIV", "Kalista"]],
        ["OWN_PRIORITY_BANNED", -0.1, ["Azir"]],
        ["OPPONENT_PRIORITY_BANNED", 0.2, ["Ahri", "Rell"]],
        ["OPPONENT_PRIORITY_PICKED", -0.1, ["Vi"]],
      ]);
      assert.deepEqual(s.teams[B].assumptions, { lane: 0.1, tempo: -0.1, teamfight: -0.2 });
      assert.deepEqual(s.teams[A].reasons[0].items.map((i) => i.role), ["TOP", "MID"]);
      const text = s.teams[A].reasons.map((r) => r.text).join("\n");
      assert.match(text, /배정 선수가 분석 자료에서 쓴 기록이 있는 챔피언 2개 \(탑 Gnar — .+ 관측 4경기, 미드 Orianna — .+ 관측 2경기\) → 라인 가정 \+0\.2/);
      assert.match(text, /팀 우선 픽 3개 확보 \(Gnar — 팀 기록 3경기, JarvanIV — 팀 기록 3경기, Kalista — 팀 기록 2경기\) → 운영 가정 \+0\.3/);
      assert.match(text, /팀 우선 픽 1개가 .+ 밴에 막힘 \(Azir — 팀 기록 2경기\) → 운영 가정 −0\.1/);
      assert.match(text, /우선 픽 2개를 밴 \(Ahri — 팀 기록 4경기, Rell — 팀 기록 2경기\) → 한타 가정 \+0\.2/);
      assert.match(text, /쪽이 자기 우선 픽 1개 확보 \(Vi — 팀 기록 3경기\) → 한타 가정 −0\.1/);
      for (const team of Object.values(s.teams)) for (const v of Object.values(team.assumptions)) {
        assert.ok(Number.isFinite(v) && Math.abs(v) <= 1 && Math.abs(v * 10 - Math.round(v * 10)) < 1e-9, `one-decimal value in [-1, 1]: ${v}`);
      }
    });

    await t.test("rule table and notes: authored steps of 0.1 with caps, not measured", () => {
      assert.deepEqual(Object.keys(G.SUGGESTION_RULE_TABLE), ["PLAYER_OBSERVED", "OWN_PRIORITY_PICKED", "OWN_PRIORITY_BANNED", "OPPONENT_PRIORITY_BANNED", "OPPONENT_PRIORITY_PICKED"]);
      assert.ok(Object.isFrozen(G.SUGGESTION_RULE_TABLE) && Object.isFrozen(G.SUGGESTION_RULE_TABLE.PLAYER_OBSERVED));
      assert.match(G.SUGGESTION_COEFFICIENT_NOTE, /작성 규칙.*실제 경기에서 측정하지 않았습니다/);
      assert.equal(G.VERIFIED_PREDICTION_NOTE, "실제 경기에서 검증된 예측값: 검증된 예측 없음");
    });

    await t.test("display names come from nameOf; the suggestion values do not depend on it", () => {
      const named = G.suggestAssumptions(ctx.report, s1, (id) => `이름:${id}`);
      const plain = G.suggestAssumptions(ctx.report, s1);
      assert.match(named.teams[A].reasons[1].text, /이름:Gnar/);
      for (const id of [A, B]) assert.deepEqual(named.teams[id].assumptions, plain.teams[id].assumptions);
      for (const bad of [() => 42, () => "", () => null, "not a function"]) {
        const broken = G.suggestAssumptions(ctx.report, s1, bad);
        assert.equal(broken.ok, true);
        assert.match(broken.teams[A].reasons[1].text, /Gnar/, "a non-string or empty name falls back to the id");
      }
      const throwing = G.suggestAssumptions(ctx.report, s1, () => { throw new Error("boom"); });
      assert.equal(throwing.ok, false, "a throwing name function is refused, not thrown");
    });

    await t.test("deterministic: same report + snapshot → identical result; inputs are not mutated", () => {
      const before = [JSON.stringify(s1), JSON.stringify(ctx.report.opponent_prep.teams[0])];
      const first = JSON.stringify(G.suggestAssumptions(ctx.report, s1));
      for (let i = 0; i < 3; i++) assert.equal(JSON.stringify(G.suggestAssumptions(ctx.report, structuredClone(s1))), first);
      assert.deepEqual([JSON.stringify(s1), JSON.stringify(ctx.report.opponent_prep.teams[0])], before);
      assert.equal(JSON.stringify(G.suggestAssumptions(structuredClone(ctx.report), s1)), first, "an equal report copy gives the same suggestion");
    });

    await t.test("draft 2: changed picks and bans change the suggestion (per champion and role)", () => {
      const s = G.suggestAssumptions(ctx.report, s2);
      assert.deepEqual(s.teams[A].assumptions, { lane: 0.1, tempo: 0.1, teamfight: 0.3 });
      assert.deepEqual(s.teams[B].assumptions, { lane: 0, tempo: -0.3, teamfight: -0.1 });
      assert.deepEqual(rules(s.teams[A]), [
        ["PLAYER_OBSERVED", 0.1, ["Orianna"]],
        ["OWN_PRIORITY_PICKED", 0.2, ["JarvanIV", "Kalista"]],
        ["OWN_PRIORITY_BANNED", -0.1, ["Azir"]],
        ["OPPONENT_PRIORITY_BANNED", 0.3, ["Ahri", "Rell", "Vi"]],
      ]);
      assert.deepEqual(rules(s.teams[B]).map(([rule]) => rule), ["OWN_PRIORITY_BANNED", "OPPONENT_PRIORITY_BANNED", "OPPONENT_PRIORITY_PICKED"]);
      assert.ok(Object.is(s.teams[B].assumptions.lane, 0), "no -0");
      assert.notDeepEqual(G.suggestAssumptions(ctx.report, s1).teams[A].assumptions, s.teams[A].assumptions);
    });

    await t.test("caps: more matches than the cap apply only the cap and say so", () => {
      const capped = reportOf({ extraRedPriority: [pp("Zed", "MID", 2), pp("Yone", "TOP", 2)] });
      const s = G.suggestAssumptions(capped.report, snapshotOf(capped, draft1));
      const ban = s.teams[capped.tA.team_id].reasons.find((r) => r.rule === "OPPONENT_PRIORITY_BANNED");
      assert.deepEqual([ban.count, ban.delta, ban.capped], [4, 0.3, true]);
      assert.match(ban.text, /한타 가정 \+0\.3 \(최대 0\.3까지만 반영\)/);
      assert.equal(G.SUGGESTION_RULE_TABLE.OPPONENT_PRIORITY_BANNED.cap, 3);
    });

    await t.test("refused without guessing: other report, missing or malformed input; never throws", () => {
      const other = structuredClone(ctx.report); other.cutoff = "2000-01-01T00:00:00Z";
      for (const [report, snapshot] of [[other, s1], [null, s1], [ctx.report, null], [undefined, undefined], [ctx.report, {}], [ctx.report, "x"], [ctx.report, []], [42, s1], ["report", s1]]) {
        const s = G.suggestAssumptions(report, snapshot);
        assert.equal(s.ok, false);
        assert.equal(typeof s.message, "string");
      }
      assert.match(G.suggestAssumptions(other, s1).message, /고정된 자료와 달라/);
      const noRoles = structuredClone(s1); delete noRoles.roles;
      assert.equal(G.suggestAssumptions(ctx.report, noRoles).ok, false);
      const scope = structuredClone(s1); scope.scope = "OTHER";
      assert.equal(G.suggestAssumptions(ctx.report, scope).ok, false);
      const sameTeam = structuredClone(s1); sameTeam.draft.teams.RED.id = sameTeam.draft.teams.BLUE.id;
      assert.equal(G.suggestAssumptions(ctx.report, sameTeam).ok, false);
    });

    await t.test("contradictory drafts and role assignments are refused (re-validated, not just serialized)", () => {
      const refused = (snapshot) => {
        const s = G.suggestAssumptions(ctx.report, snapshot);
        assert.equal(s.ok, false, JSON.stringify(s.ok ? s.teams : null));
        assert.match(s.message, /밴픽·역할 배정이 규칙에 맞지 않아/);
      };
      const noSelections = structuredClone(s1); noSelections.draft.selections = [];
      refused(noSelections);
      const dropped = structuredClone(s1); dropped.draft.selections.pop();
      refused(dropped);
      const duplicate = structuredClone(s1);
      const firstPick = duplicate.draft.selections.findIndex((item) => item.kind === "PICK");
      const firstBan = duplicate.draft.selections.find((item) => item.kind === "BAN");
      duplicate.draft.selections[firstPick].champion_id = firstBan.champion_id; // a banned champion picked
      refused(duplicate);
      const duplicateRole = structuredClone(s1); duplicateRole.roles[A].MID = duplicateRole.roles[A].TOP;
      refused(duplicateRole);
      const notOwnPick = structuredClone(s1); notOwnPick.roles[A].MID = "Syndra"; // the other team's pick
      refused(notOwnPick);
      const bannedRole = structuredClone(s1); bannedRole.roles[A].SUPPORT = "Kindred"; // a ban, not a pick
      refused(bannedRole);
      const badSide = structuredClone(s1); badSide.draft.firstPickSide = "GREEN";
      refused(badSide);
    });

    await t.test("in-place edits of the fixed report object are detected (no stale cached identity)", () => {
      const own = reportOf();
      const snapshot = snapshotOf(own, draft1); // caches the identity of `own.report`
      assert.equal(G.suggestAssumptions(own.report, snapshot).ok, true);
      own.tA.priority_picks.push(pp("Nautilus", "SUPPORT", 9));
      const edited = G.suggestAssumptions(own.report, snapshot);
      assert.equal(edited.ok, false);
      assert.match(edited.message, /고정된 자료와 달라/);
      own.tA.priority_picks.pop();
      assert.equal(G.suggestAssumptions(own.report, snapshot).ok, true, "restored content matches again");
      const profile = own.report.opponent_prep.teams.find((team) => team.team_id === own.slots[A].TOP.source_team_id)
        .player_profiles.find((x) => x.player_id === own.slots[A].TOP.player_id);
      profile.champions[0].game_count = 40;
      assert.equal(G.suggestAssumptions(own.report, snapshot).ok, false, "a player record edit is detected too");
    });

    await t.test("a report without the two teams is refused, not suggested as neutral", () => {
      for (const teams of [[], [ctx.report.opponent_prep.teams[0]], "x", null]) {
        const report = structuredClone(ctx.report); report.opponent_prep.teams = teams;
        const snapshot = structuredClone(s1); snapshot.evidenceIdentity = C.evidenceIdentityOf(report);
        const s = G.suggestAssumptions(report, snapshot);
        assert.equal(s.ok, false, JSON.stringify(teams)?.slice(0, 40));
        assert.equal(typeof s.message, "string");
      }
    });

    await t.test("malformed report rows are skipped (NaN, infinite, negative, fractional, non-string, huge ids)", () => {
      // The snapshot is fixed to the noisy report's identity directly, so only the rule reader sees the bad rows.
      const noisy = structuredClone(ctx.report);
      const [nA, nB] = noisy.opponent_prep.teams;
      nA.priority_picks.push(pp("Nautilus", "SUPPORT", Number.NaN), pp("Nautilus", "SUPPORT", Infinity), pp("Nautilus", "SUPPORT", -2),
        pp("Nautilus", "SUPPORT", 1.5), pp("Nautilus", "SUPPORT", "3"), pp("Nautilus", "SUPPORT", 2 ** 60), { champion_id: 7, game_count: 3 }, null,
        pp("N".repeat(81), "SUPPORT", 3), pp("Gnar", "TOP", 99));
      (nB.player_profiles ??= []).push(null, { player_id: 5, champions: [] }, { player_id: "x", champions: "not a list" });
      const snapshot = structuredClone(s1);
      snapshot.evidenceIdentity = C.evidenceIdentityOf(noisy);
      const s = G.suggestAssumptions(noisy, snapshot);
      assert.equal(s.ok, true, s.message);
      assert.deepEqual(s.teams[A].assumptions, { lane: 0.2, tempo: 0.2, teamfight: 0.1 });
      assert.match(s.teams[A].reasons[1].text, /Gnar — 팀 기록 3경기/, "a later duplicate priority row does not replace the first");
    });

    await t.test("input texts: suggestion fills the existing assumption inputs and runs deterministically", () => {
      const sg1 = G.suggestAssumptions(ctx.report, s1), sg2 = G.suggestAssumptions(ctx.report, s2);
      assert.deepEqual(G.suggestionDraft(sg1.teams[B]), { lane: "0.1", tempo: "-0.1", teamfight: "-0.2" });
      assert.equal(G.suggestionValuesText(sg1.teams[B]), "라인 +0.1 · 운영 −0.1 · 한타 −0.2");
      assert.equal(G.suggestionValuesText(sg2.teams[B]), "라인 0 · 운영 −0.3 · 한타 −0.1");
      assert.equal(G.matchesSuggestion(G.suggestionDraft(sg1.teams[A]), sg1.teams[A]), true);
      assert.equal(G.matchesSuggestion({ lane: " 0.20 ", tempo: "0.2", teamfight: ".1" }, sg1.teams[A]), true);
      for (const bad of [undefined, null, "0.2", { lane: "0.2", tempo: "0.2" }, { lane: "", tempo: "0.2", teamfight: "0.1" }, { lane: "0.3", tempo: "0.2", teamfight: "0.1" }]) {
        assert.equal(G.matchesSuggestion(bad, sg1.teams[A]), false, JSON.stringify(bad));
      }
      const draftsOf = (sg) => ({ [A]: G.suggestionDraft(sg.teams[A]), [B]: G.suggestionDraft(sg.teams[B]) });
      const runOf = (snap, drafts) => { const r = E.buildExperimentRun(1, snap, "7", drafts); assert.equal(r.ok, true, JSON.stringify(r.issues)); return r.run; };
      const r1 = runOf(s1, draftsOf(sg1)), again = runOf(s1, draftsOf(sg1)), r2 = runOf(s2, draftsOf(sg2));
      const assumptionsOf = (run) => run.input.teams.map((team) => team.assumptions);
      assert.deepEqual(assumptionsOf(r1), [sg1.teams[[A, B].sort()[0]].assumptions, sg1.teams[[A, B].sort()[1]].assumptions]);
      assert.deepEqual(r1.result, again.result, "same draft + same seed → same model result");
      assert.notDeepEqual(assumptionsOf(r1), assumptionsOf(r2), "a different draft reaches the model through different assumptions");
    });

    // ---- LM20b ----
    const sg1 = G.suggestAssumptions(ctx.report, s1), sg2 = G.suggestAssumptions(ctx.report, s2);
    const draftsOf = (sg) => ({ [A]: G.suggestionDraft(sg.teams[A]), [B]: G.suggestionDraft(sg.teams[B]) });
    let counter = 0;
    const run = (snap, seed, drafts) => { const r = E.buildExperimentRun(++counter, snap, seed, drafts); assert.equal(r.ok, true, JSON.stringify(r.issues)); return r.run; };

    await t.test("LM20b draft-strategy A/B: strict by default, allowed only with the option; result follows assumptions only", () => {
      const a = run(s1, "7", draftsOf(sg1)), b = run(s2, "7", draftsOf(sg2));
      const strict = X.compareExperimentRuns(a, b, b.endMinute);
      assert.equal(strict.ok, false);
      assert.ok(strict.refusals.some((r) => r.code === "DRAFT"));
      assert.equal("draftChange" in strict, false);
      const c = X.compareExperimentRuns(a, b, b.endMinute, { allowDraftChange: true });
      assert.equal(c.ok, true, JSON.stringify(c.refusals));
      assert.notEqual(c.outcome, null);
      assert.equal(c.changeKind, "MULTIPLE");
      assert.deepEqual(c.changes.map((x) => [x.sourceId, x.field, x.a, x.b]).sort(), [
        [A, "lane", 0.2, 0.1], [A, "tempo", 0.2, 0.1], [A, "teamfight", 0.1, 0.3],
        [B, "lane", 0.1, 0], [B, "tempo", -0.1, -0.3], [B, "teamfight", -0.2, -0.1],
      ].sort());
      const team = (id) => c.draftChange.teams.find((x) => x.sourceId === id);
      assert.deepEqual([team(A).picksAdded, team(A).picksRemoved, team(A).bansAdded, team(A).bansRemoved], [["Renekton"], ["Gnar"], ["Vi"], ["Kindred"]]);
      assert.deepEqual(team(A).roles, [["TOP", "Gnar", "Renekton"]]);
      assert.deepEqual(team(B).roles, [["JUNGLE", "Vi", "Sejuani"]]);
      assert.deepEqual([team(B).picksAdded, team(B).picksRemoved, team(B).bansAdded, team(B).bansRemoved], [["Sejuani"], ["Vi"], [], []]);
      assert.deepEqual([c.draftChange.firstPickChanged, c.draftChange.previousGamesChanged], [false, false]);
      // Same draft with the option: no draft change, same numbers as the strict comparison.
      const same = run(s1, "7", draftsOf(sg1));
      const sameAllowed = X.compareExperimentRuns(a, same, same.endMinute, { allowDraftChange: true });
      assert.equal(sameAllowed.draftChange, null);
      const { draftChange: _d, ...rest } = sameAllowed; void _d;
      assert.deepEqual(rest, X.compareExperimentRuns(a, same, same.endMinute));
      // The draft alone never moves the model: neutral assumptions on both drafts → zero difference.
      const neutral = { [A]: { ...E.NEUTRAL_DRAFT }, [B]: { ...E.NEUTRAL_DRAFT } };
      const n = X.compareExperimentRuns(run(s1, "7", neutral), run(s2, "7", neutral), 999, { allowDraftChange: true });
      assert.equal(n.ok, true, JSON.stringify(n.refusals));
      assert.equal(n.changeKind, "NONE");
      assert.notEqual(n.draftChange, null);
      for (const row of n.outcome.teams) for (const stat of X.OUTCOME_STATS) assert.equal(row.delta[stat], 0);
      // Other conditions stay strict on this path.
      assert.deepEqual(X.compareExperimentRuns(a, run(s2, "8", draftsOf(sg2)), 999, { allowDraftChange: true }).refusals.map((r) => r.code), ["SEED"]);
      const rosterChanged = run(snapshotOf(ctx, draft2, { rosterShift: 1 }), "7", draftsOf(sg2));
      assert.deepEqual(X.compareExperimentRuns(a, rosterChanged, 999, { allowDraftChange: true }).refusals.map((r) => r.code), ["ROSTER"]);
      // Only the literal `true` opens the path; anything else (including an inherited flag) is a no.
      for (const bad of [null, 1, "yes", [], { allowDraftChange: "true" }, { allowDraftChange: 1 }, Object.create({ allowDraftChange: true })]) {
        assert.equal(X.compareExperimentRuns(a, b, 999, bad).ok, false, `option ${JSON.stringify(bad)} is not a yes`);
      }
      // Untrusted copies are still refused with the option.
      assert.deepEqual(X.compareExperimentRuns(structuredClone(a), b, 999, { allowDraftChange: true }).refusals.map((r) => r.code), ["UNTRUSTED"]);
    });

    await t.test("LM20b panel: inputs start from the suggestion, with reasons and the result-kind boundary", () => {
      const html = renderToStaticMarkup(createElement(ExperimentReplayPanel, { readyInput: s1, blocked: false, nameOf: (id) => id, report: ctx.report }));
      const text = html.replaceAll("<!-- -->", "");
      const valueOf = (team, field) => html.match(new RegExp(`id="experiment-${field}-${team.replace(/[^A-Za-z0-9_-]/g, "_")}"[^>]*value="([^"]*)"`))?.[1];
      assert.deepEqual([valueOf(A, "lane"), valueOf(A, "tempo"), valueOf(A, "teamfight")], ["0.2", "0.2", "0.1"]);
      assert.deepEqual([valueOf(B, "lane"), valueOf(B, "tempo"), valueOf(B, "teamfight")], ["0.1", "-0.1", "-0.2"]);
      assert.match(text, /계수는 작성 규칙이며 실제 경기에서 측정하지 않았습니다/);
      assert.match(text, /실제 경기에서 검증된 예측값: 검증된 예측 없음 · 아래 실행 결과는 사용자 가정 기반 결과입니다/);
      assert.match(text, /draft-assumption-rules-v1/);
      assert.match(text, /밴픽 제안:<\/b> 라인 \+0\.2 · 운영 \+0\.2 · 한타 \+0\.1 <small>\(입력값 = 제안값\)/);
      assert.equal((html.match(/class="draft-suggestion" data-source-id=/g) ?? []).length, 2);
      assert.match(text, /<summary>제안 이유 \(작성 규칙, 실제 경기에서 측정하지 않음\)<\/summary>/);
      assert.match(text, /data-rule="OWN_PRIORITY_PICKED"/);
      assert.doesNotMatch(text, /현재 밴픽 제안값으로 채우기/, "nothing to restore while inputs equal the suggestion");
      assert.doesNotMatch(text, /추천 픽|이 픽을 하(라|세요)|승률 \d|확률 \d/);
      assert.doesNotMatch(html, /aria-label="가상 경기 재생"/, "no run on render");
      // Draft 2 gives other start values (the draft reaches the inputs only through the suggestion).
      const html2 = renderToStaticMarkup(createElement(ExperimentReplayPanel, { readyInput: s2, blocked: false, nameOf: (id) => id, report: ctx.report }));
      const valueOf2 = (team, field) => html2.match(new RegExp(`id="experiment-${field}-${team.replace(/[^A-Za-z0-9_-]/g, "_")}"[^>]*value="([^"]*)"`))?.[1];
      assert.deepEqual([valueOf2(A, "lane"), valueOf2(A, "tempo"), valueOf2(A, "teamfight")], ["0.1", "0.1", "0.3"]);
      // A report that is not the fixed one, or no report: no suggestion, neutral inputs; the reason is shown when known.
      const other = structuredClone(ctx.report); other.cutoff = "2000-01-01T00:00:00Z";
      const refused = renderToStaticMarkup(createElement(ExperimentReplayPanel, { readyInput: s1, blocked: false, nameOf: (id) => id, report: other }));
      assert.match(refused, /현재 분석 자료가 이 입력에 고정된 자료와 달라 가정값을 제안하지 않습니다/);
      assert.match(refused, /입력란은 0\(중립\)에서 시작합니다/);
      assert.doesNotMatch(refused, /class="draft-suggestion"/);
      assert.equal((refused.match(/value="0"/g) ?? []).length, 6);
      // The fallback note follows the inputs: edited teams keep their values, only unedited ones use 0.
      const why = "자료가 다릅니다.";
      assert.equal(P.suggestionUnavailableNote(why, 0), "자료가 다릅니다. 입력란은 0(중립)에서 시작합니다.");
      assert.equal(P.suggestionUnavailableNote(why, 1), "자료가 다릅니다. 직접 고친 입력값은 그대로 두고, 고치지 않은 팀은 0(중립)을 씁니다.");
      assert.equal(P.suggestionUnavailableNote(why, 2), "자료가 다릅니다. 직접 고친 입력값은 그대로 둡니다.");
      for (const bad of [-1, 1.5, Number.NaN, Infinity, "1", null, undefined]) {
        assert.equal(P.suggestionUnavailableNote(why, bad), "자료가 다릅니다. 입력란은 0(중립)에서 시작합니다.", String(bad));
      }
      assert.equal(P.suggestionUnavailableNote("", 0), "입력란은 0(중립)에서 시작합니다.");
      assert.equal(P.suggestionUnavailableNote(undefined, 2), "직접 고친 입력값은 그대로 둡니다.");
      const noReport = renderToStaticMarkup(createElement(ExperimentReplayPanel, { readyInput: s1, blocked: false, nameOf: (id) => id }));
      assert.doesNotMatch(noReport, /class="draft-suggestion"|draft-suggestion-unavailable/);
      assert.equal((noReport.match(/value="0"/g) ?? []).length, 6);
    });

    await t.test("LM20b comparison basis: draft difference and suggestion change per team (champion·role → assumptions)", () => {
      const a = run(s1, "7", draftsOf(sg1));
      const edited = draftsOf(sg2); edited[B] = { ...edited[B], lane: "0.5" };
      const b = run(s2, "7", edited);
      const c = X.compareExperimentRuns(a, b, b.endMinute, { allowDraftChange: true });
      assert.equal(c.ok, true, JSON.stringify(c.refusals));
      const props = { change: c.draftChange, baseline: a, run: b, nameOf: (id) => `이름:${id}`, label: (id) => `팀:${id}` };
      const text = renderToStaticMarkup(createElement(DraftChangeBasis, { ...props, report: ctx.report })).replaceAll("<!-- -->", "");
      assert.match(text, /<h5>밴픽 차이 \(A → B\)<\/h5>/);
      assert.match(text, /픽 추가 이름:Renekton · 픽 제외 이름:Gnar · 밴 추가 이름:Vi · 밴 제외 이름:Kindred · 역할 변경 탑 이름:Gnar → 이름:Renekton/);
      assert.match(text, /밴 추가 없음 · 밴 제외 없음 · 역할 변경 정글 이름:Vi → 이름:Sejuani/);
      assert.match(text, new RegExp(`팀:${A.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</b> 제안 A 라인 \\+0\\.2 · 운영 \\+0\\.2 · 한타 \\+0\\.1 → B 라인 \\+0\\.1 · 운영 \\+0\\.1 · 한타 \\+0\\.3 <small>\\(실행 A 제안값 그대로 · 실행 B 제안값 그대로\\)`));
      assert.match(text, /실행 A 제안값 그대로 · 실행 B 사용자가 고친 값/, "an edited value is labelled as the user's");
      assert.match(text, /data-rule="OPPONENT_PRIORITY_BANNED"/);
      assert.doesNotMatch(text, /선픽 진영도 다릅니다|이전 세트 기록도 다릅니다/);
      // No report (or another one): the difference stays, the basis is not guessed.
      for (const report of [null, Object.assign(structuredClone(ctx.report), { cutoff: "2000-01-01T00:00:00Z" })]) {
        const fallback = renderToStaticMarkup(createElement(DraftChangeBasis, { ...props, report })).replaceAll("<!-- -->", "");
        assert.match(fallback, /픽 추가 이름:Renekton/);
        assert.match(fallback, /두 실행의 가정값 제안 근거를 다시 만들 수 없어 근거를 표시하지 않습니다/);
        assert.doesNotMatch(fallback, /제안값 그대로|사용자가 고친 값/);
      }
    });
  } finally {
    await vite.close();
  }
});

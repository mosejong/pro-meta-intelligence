import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { before, after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "./vite-server.mjs";

// "실행에 고정한 입력 보기": the run's own snapshot only — ten fixed players (name, ID, observed source team), role
// champions and the data basis. Nothing is filled from a current report/roster; missing values say "미기록".
let vite, S, R, V, agent, report, teamA, teamB, snapshot;
before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, publicDir: false,
    server: { middlewareMode: true, watch: null }, appType: "custom", logLevel: "silent" });
  S = await vite.ssrLoadModule("/app/simulation-scenario.ts");
  R = await vite.ssrLoadModule("/app/roster-scenario.ts");
  V = await vite.ssrLoadModule("/app/experiment-fixed-input.tsx");
  agent = await vite.ssrLoadModule("/app/draft-agent.ts");
  report = JSON.parse(await readFile(new URL("../public/feed/current.json", import.meta.url), "utf8"));
  [teamA, teamB] = report.opponent_prep.teams;
  const index = R.buildRosterIndex(report.opponent_prep.teams);
  const players = [...index.players.values()];
  const ids = [teamA.team_id, teamB.team_id];
  const rosters = Object.fromEntries(ids.map((id, t) => [id, Object.fromEntries(R.ROSTER_ROLES.map((role, r) => {
    const p = players[t * 5 + r]; return [role, { source_team_id: p.source_team_id, player_id: p.player_id }];
  }))]));
  const selections = Array.from({ length: 20 }, (_, i) => i).reduce((all, i) => agent.applyDraftSelection(all, `champ${i}`, [], "BLUE"), []);
  const roles = Object.fromEntries([["BLUE", teamA], ["RED", teamB]].map(([side, team]) => [team.team_id,
    Object.fromEntries(R.ROSTER_ROLES.map((role, i) => [role, S.teamPicks(selections, side)[i]]))]));
  const result = S.buildSimulationReadiness({ report, blueTeam: teamA, redTeam: teamB, selections, games: [], firstPickSide: "BLUE",
    roster: { basis: R.rosterBasis(report), teamIds: ids.slice().sort(), rosters }, roles });
  assert.equal(result.ok, true, JSON.stringify(result.issues));
  snapshot = result.snapshot;
});
after(async () => { await vite?.close(); });
const render = value => renderToStaticMarkup(createElement(V.ExperimentFixedInput, { snapshot: value, nameOf: id => `이름:${id}` }));
const text = html => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("shows all ten fixed players with ID and source team, role champions and the data basis from the snapshot", () => {
  const html = render(snapshot), plain = text(html);
  for (const team of [teamA, teamB]) {
    for (const role of R.ROSTER_ROLES) {
      const slot = snapshot.draft.roster.teams[team.team_id][role];
      assert.ok(html.includes(`data-player-id="${slot.player_id}"`), `${team.team_id} ${role} player ID`);
      assert.ok(plain.includes(slot.player_name));
      assert.ok(plain.includes(`이름:${snapshot.roles[team.team_id][role]}`));
    }
  }
  assert.equal((html.match(/data-player-id=/g) ?? []).length, 10);
  assert.ok(plain.includes(snapshot.patch)); assert.ok(plain.includes(snapshot.cutoff)); assert.ok(plain.includes(snapshot.model));
  for (const source of snapshot.sourceVersions) assert.ok(plain.includes(source));
  assert.ok(plain.includes("실제 승률을 계산하지 않습니다"));
});

test("equal display names stay distinguishable by ID; missing values are 미기록, never filled from elsewhere", () => {
  const copy = structuredClone(snapshot);
  const blue = copy.draft.teams.BLUE.id;
  copy.draft.roster.teams[blue].JUNGLE = { ...copy.draft.roster.teams[blue].JUNGLE, player_name: copy.draft.roster.teams[blue].TOP.player_name };
  copy.draft.roster.teams[blue].MID = null;
  delete copy.roles[blue].SUPPORT;
  copy.sourceVersions = [];
  const html = render(copy), plain = text(html);
  const top = copy.draft.roster.teams[blue].TOP, jungle = copy.draft.roster.teams[blue].JUNGLE;
  assert.notEqual(top.player_id, jungle.player_id);
  assert.ok(html.includes(`data-player-id="${top.player_id}"`) && html.includes(`data-player-id="${jungle.player_id}"`));
  assert.equal((html.match(/data-player-id=/g) ?? []).length, 9);
  assert.ok((plain.match(/미기록/g) ?? []).length >= 4, "missing player (name + source), missing role champion and source versions");
  // Rendering reads only the snapshot: it does not change it.
  const before = JSON.stringify(snapshot);
  render(snapshot);
  assert.equal(JSON.stringify(snapshot), before);
});

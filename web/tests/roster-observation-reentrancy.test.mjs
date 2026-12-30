// Codex reproduction (PR #170, comment 7242826839), copied unchanged: a READY onStatus callback that disposes or
// invalidates the session must never let that preparation be published.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { before, after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "./vite-server.mjs";

let vite, sessionModule, rosterModule, cardsModule, report, catalog;
before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
    publicDir: false, server: { middlewareMode: true, watch: null }, appType: "custom", logLevel: "silent" });
  sessionModule = await vite.ssrLoadModule("/app/roster-observation-session.ts");
  rosterModule = await vite.ssrLoadModule("/app/roster-scenario.ts");
  cardsModule = await vite.ssrLoadModule("/app/season-player-cards.ts");
  report = JSON.parse(await readFile(new URL("../public/feed/current.json", import.meta.url), "utf8"));
  catalog = cardsModule.parseSeasonCardCatalog(JSON.parse(await readFile(new URL("../public/history/season-player-cards.json", import.meta.url), "utf8")));
});
after(async () => { await vite?.close(); });
function request() {
  const [blue, red] = report.opponent_prep.teams;
  const teamIds = [blue.team_id, red.team_id].sort();
  const index = rosterModule.buildRosterIndex(report.opponent_prep.teams);
  const rosters = rosterModule.observedRosters(report.opponent_prep.teams, teamIds, index);
  const card = catalog.cards.find(c => c.player_name === "Nuguri" && c.season === 2022 && c.role === "TOP");
  assert.ok(card);
  rosters[blue.team_id].TOP = null;
  const seasonLineups = { [blue.team_id]: { ...cardsModule.emptySeasonSlots(), TOP: {
    catalog_id: catalog.catalog_id, card_id: card.id, player_id: card.player_id,
  } }, [red.team_id]: cardsModule.emptySeasonSlots() };
  const ms = Math.max(Date.parse(report.cutoff), Date.parse(catalog.cutoff));
  return { ownerKey: "codex-reentrancy", report, catalog, teamIds, rosters, seasonLineups,
    analysisAsOf: new Date(Math.ceil(ms / 1000) * 1000 + 3600000).toISOString(), blocked: false };
}
for (const action of ["dispose", "invalidate"]) {
  test(`READY callback ${action} cannot publish the invalidated preparation`, async () => {
    const events = [];
    let session;
    session = sessionModule.createObservationPreparationSession({
      onStatus: status => { if (status.phase === "READY") session[action](); },
      onPublish: value => events.push(value),
    });
    await session.prepare(request());
    assert.equal(session.status().phase, "IDLE");
    assert.equal(events.filter(value => value !== null).length, 0,
      "a callback-invalidated preparation must never escape to the owner");
    session.dispose();
  });
}


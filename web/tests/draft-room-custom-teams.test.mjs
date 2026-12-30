import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { before, after, test } from "node:test";
import { createServer } from "./vite-server.mjs";

// LM29 cross-review 1 (F6·F8·F12·F13): the screen starts on custom '블루 팀'/'레드 팀', so the friend-room
// server must accept such a board when it was started on the plain (raw) feed file.
let vite, http, store, feed, client, share, custom, types, raw, persistenceModule;
before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, publicDir: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  http = await vite.ssrLoadModule("/server/draft-room-http.ts");
  store = await vite.ssrLoadModule("/server/draft-room-store.ts");
  feed = await vite.ssrLoadModule("/server/draft-room-feed.ts");
  persistenceModule = await vite.ssrLoadModule("/server/draft-room-persistence.ts");
  client = await vite.ssrLoadModule("/app/draft-room-client.ts");
  share = await vite.ssrLoadModule("/app/draft-share.ts");
  custom = await vite.ssrLoadModule("/app/custom-teams.ts");
  types = await vite.ssrLoadModule("/app/radar-types.ts");
  raw = JSON.parse(await readFile(new URL("../public/feed/current.json", import.meta.url), "utf8"));
});
after(async () => { await vite?.close(); });

/** The share hash the studio sends when it opens a room on the default custom board. */
const customSetup = report => ({ share: new URL(share.createDraftShareUrl("https://example.test/", { report, blueTeamId: custom.CUSTOM_BLUE_TEAM_ID, redTeamId: custom.CUSTOM_RED_TEAM_ID, selections: [], games: [], stagedChampion: null, firstPickSide: "BLUE" })).hash });
const proSetup = report => {
  const [blue, red] = report.opponent_prep.teams;
  return { share: new URL(share.createDraftShareUrl("https://example.test/", { report, blueTeamId: blue.team_id, redTeamId: red.team_id, selections: [], games: [], stagedChampion: null, firstPickSide: "BLUE" })).hash };
};
const select = (revision, championId, n) => ({ id: `lm29-action-${String(n).padStart(4, "0")}`, revision, kind: "SELECT", championId });
const memoryFile = (text = null) => { let saves = 0; return { get text() { return text; }, get saves() { return saves; }, load: () => text, save: next => { text = next; saves++; } }; };
/** The v1 (single feed, no report bodies) form of a state file written by a store on `report`. */
const asV1 = (text, report) => {
  const state = JSON.parse(text);
  return JSON.stringify({ schema: "draft-room-state", version: 1, feed: persistenceModule.feedIdentity(report), saved_at: state.saved_at,
    rooms: state.rooms.map(room => { const rest = { ...room }; delete rest.report_sha256; delete rest.guest_retry_sha256; return rest; }) });
};
const memoryStore = () => { const values = new Map(), pending = new Map(); let issued = 0; return { get warning() { return false; }, get: id => values.get(id) ?? null, set: c => { values.set(c.id, c); return true; }, delete: id => values.delete(id),
  pendingKey: (endpoint, id) => { const slot = endpoint + " " + id; if (!pending.has(slot)) pending.set(slot, String(++issued).padStart(32, "k")); return pending.get(slot); }, clearPending: (endpoint, id) => pending.delete(endpoint + " " + id) }; };
const until = async (check, ms = 5000) => { const end = Date.now() + ms; while (!check()) { if (Date.now() > end) throw new Error("timed out"); await new Promise(r => setTimeout(r, 10)); } };

test("a store on the raw feed rejects a custom-team board; screenReport makes the room report match the screen", async () => {
  const screen = custom.withCustomTeams(raw);
  const plain = new store.DraftRoomStore(raw);
  assert.throws(() => plain.create(customSetup(screen)), error => error.code === "INVALID_SETUP", "the bug the review found: raw feed has no custom team IDs");
  const report = feed.screenReport(raw);
  assert.equal(types.isRadarReport(report), true);
  assert.deepEqual(report.opponent_prep.teams.slice(0, 2).map(team => team.team_id), [...custom.CUSTOM_TEAM_IDS]);
  assert.equal(feed.screenReport(report), report, "idempotent");
  for (const value of [null, undefined, NaN, -1, "", {}, { patch_id: "x" }]) assert.equal(Object.is(feed.screenReport(value), value), true, "invalid input passes through so the store still rejects it");
  const room = new store.DraftRoomStore(report).create(customSetup(screen));
  assert.equal(room.snapshot.blueTeamId, custom.CUSTOM_BLUE_TEAM_ID);
  assert.equal(room.snapshot.redTeamId, custom.CUSTOM_RED_TEAM_ID);
  assert.equal(room.report_sha256, await client.reportSha256(screen), "same hash as the screen: no extra report download");
  // Pro boards keep working on the same server.
  assert.equal(new store.DraftRoomStore(report).create(proSetup(raw)).snapshot.blueTeamId, raw.opponent_prep.teams[0].team_id);
});

test("over HTTP: create → join → draft → reconnect on a custom-team room, and a raw-feed reload keeps custom teams", async () => {
  const screen = custom.withCustomTeams(raw);
  const app = http.createDraftRoomServer({ report: feed.screenReport(raw), allowedOrigins: ["https://example.test"], maxCreatesPerHour: 10 });
  await new Promise((resolve, reject) => { app.server.once("error", reject); app.server.listen(0, "127.0.0.1", resolve); });
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const headers = (token) => ({ Origin: "https://example.test", "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) });
  const post = (path, body, token) => fetch(base + path, { method: "POST", headers: headers(token), body: JSON.stringify(body) });
  try {
    const created = await post("/v1/rooms", customSetup(screen));
    assert.equal(created.status, 201);
    const host = await created.json();
    const joined = await post(`/v1/rooms/${host.id}/join`, { invite: host.invite });
    assert.equal(joined.status, 200);
    const guest = await joined.json();
    assert.equal(guest.role, "RED");
    const first = await post(`/v1/rooms/${host.id}/actions`, select(guest.snapshot.revision, "Ahri", 1), host.token);
    assert.equal(first.status, 200, "BLUE bans on a custom-team room");
    const afterBlue = (await first.json()).snapshot;
    assert.equal(afterBlue.selections.length, 1);
    const second = await post(`/v1/rooms/${host.id}/actions`, select(afterBlue.revision, "Vi", 2), guest.token);
    assert.equal(second.status, 200, "RED bans next");
    // A screen on the custom-injected report reconnects as RED and as a spectator without downloading another report.
    let reportRequests = 0;
    const request = (url, init = {}) => { if (url.endsWith("/report")) reportRequests++; return fetch(url, { ...init, headers: { ...(init.headers ?? {}), Origin: "https://example.test" } }); };
    const credentials = memoryStore(); credentials.set({ id: host.id, role: "RED", token: guest.token });
    const sessions = [], states = [];
    const red = new client.DraftRoomClient(base, () => screen, s => states.push(s), session => sessions.push(session), credentials, request);
    await red.enter({ v: 1, id: host.id });
    await until(() => sessions.length > 0);
    assert.equal(sessions.at(-1).blueTeamId, custom.CUSTOM_BLUE_TEAM_ID);
    assert.equal(sessions.at(-1).redTeamId, custom.CUSTOM_RED_TEAM_ID);
    assert.equal(sessions.at(-1).selections.length, 2);
    assert.equal(states.at(-1).role, "RED");
    assert.ok(!states.some(s => s.ended));
    assert.equal(reportRequests, 0);
    red.leave();
    // A reload of the raw feed file (feed refresh) still serves custom-team rooms.
    const newer = { ...structuredClone(raw), cutoff: new Date(Date.parse(raw.cutoff) + 3_600_000).toISOString() };
    assert.equal(feed.reloadFeed(app.store, () => JSON.stringify(newer)), "UPDATED");
    assert.equal(feed.reloadFeed(app.store, () => JSON.stringify(newer)), "UNCHANGED", "re-running the same reload changes nothing");
    const next = await post("/v1/rooms", customSetup(custom.withCustomTeams(newer)));
    assert.equal(next.status, 201);
    assert.equal((await next.json()).snapshot.cutoff, newer.cutoff);
  } finally { app.closeStreams(); app.server.closeAllConnections(); await new Promise(resolve => app.server.close(resolve)); }
});

test("persistence: a custom-team room survives a restart, and rooms saved by a pre-LM29 server keep their report", () => {
  // A file written by a pre-LM29 server (raw feed active) with one live pro room.
  const file = memoryFile();
  const old = new store.DraftRoomStore(raw, { persistence: file });
  const proRoom = old.create(proSetup(raw));
  const savedBefore = file.text;
  // Restart on the LM29 entry point (raw feed + custom teams).
  const report = feed.screenReport(raw);
  const first = new store.DraftRoomStore(report, { persistence: file });
  assert.notEqual(file.text, savedBefore, "the new active report is written before the store is used");
  assert.equal(first.read(proRoom.id, proRoom.token).report_sha256, proRoom.report_sha256, "the existing room keeps its own report");
  assert.equal(first.roomReport(proRoom.id, proRoom.token).opponent_prep.teams.some(team => custom.isCustomTeamId(team.team_id)), false);
  const host = first.create(customSetup(custom.withCustomTeams(raw)));
  const guest = first.join(host.id, { invite: host.invite });
  const afterBlue = first.act(host.id, host.token, select(guest.snapshot.revision, "Ahri", 1));
  assert.equal(afterBlue.snapshot.selections.length, 1);
  // Restart again: the custom room is restored with its teams, picks and seats, and the draft continues.
  const second = new store.DraftRoomStore(feed.screenReport(raw), { persistence: file });
  const restored = second.read(host.id, guest.token);
  assert.equal(restored.snapshot.blueTeamId, custom.CUSTOM_BLUE_TEAM_ID);
  assert.equal(restored.snapshot.redTeamId, custom.CUSTOM_RED_TEAM_ID);
  assert.deepEqual(restored.snapshot.selections, afterBlue.snapshot.selections);
  assert.equal(restored.report_sha256, host.report_sha256);
  assert.equal(second.act(host.id, guest.token, select(restored.snapshot.revision, "Vi", 2)).snapshot.selections.length, 2);
  // The same action id again (a retried request) is not applied twice.
  assert.equal(second.act(host.id, guest.token, select(restored.snapshot.revision, "Vi", 2)).snapshot.selections.length, 2);
  assert.equal(second.read(proRoom.id, proRoom.token).report_sha256, proRoom.report_sha256, "the pre-LM29 room is still restorable");
});

test("cross-review 2: a v1 state file written on the raw feed still starts the LM29 server and keeps its rooms", async () => {
  let now = Date.parse("2026-12-18T00:00:00.000Z");
  const clock = () => now;
  // A pre-LM29 server on the raw feed: one room with both seats and one ban.
  const written = memoryFile();
  const old = new store.DraftRoomStore(raw, { persistence: written, clock });
  const host = old.create(proSetup(raw));
  const guest = old.join(host.id, { invite: host.invite });
  const banned = old.act(host.id, host.token, select(guest.snapshot.revision, "Ahri", 1));
  const v1 = asV1(written.text, raw);
  // Without the feed file the derived report cannot vouch for the v1 rooms (the failure the review found).
  assert.throws(() => new store.DraftRoomStore(feed.screenReport(raw), { persistence: memoryFile(v1), clock }), error => error.code === "FEED_MISMATCH");
  // The LM29 entry point passes the unmodified feed file: the server starts and the room keeps seats, picks and hash.
  now += 1000;
  const file = memoryFile(v1);
  const restarted = new store.DraftRoomStore(feed.screenReport(raw), { persistence: file, clock, feedFileReport: raw });
  assert.equal(file.saves, 0, "load alone leaves the v1 file as it was");
  assert.equal(file.text, v1);
  const red = restarted.read(host.id, guest.token);
  assert.equal(red.role, "RED");
  assert.deepEqual(red.snapshot.selections, banned.snapshot.selections);
  assert.equal(red.report_sha256, await client.reportSha256(raw), "the v1 room keeps the raw feed report");
  assert.equal(restarted.roomReport(host.id, host.token).opponent_prep.teams.some(team => custom.isCustomTeamId(team.team_id)), false);
  // New rooms use the custom-team report; the next write upgrades the file and keeps the old room's report.
  const fresh = restarted.create(customSetup(custom.withCustomTeams(raw)));
  assert.equal(fresh.snapshot.blueTeamId, custom.CUSTOM_BLUE_TEAM_ID);
  assert.equal(JSON.parse(file.text).version, 3);
  restarted.act(host.id, guest.token, select(red.snapshot.revision, "Vi", 2));
  const again = new store.DraftRoomStore(feed.screenReport(raw), { persistence: memoryFile(file.text), clock, feedFileReport: raw });
  assert.equal(again.read(host.id, host.token).snapshot.selections.length, 2);
  assert.equal(again.read(fresh.id, fresh.token).snapshot.redTeamId, custom.CUSTOM_RED_TEAM_ID);
  // A v1 file of another feed still fails closed (unchanged rule), and an invalid feed file is ignored, not trusted.
  const other = { ...structuredClone(raw), cutoff: new Date(Date.parse(raw.cutoff) + 3_600_000).toISOString() };
  assert.throws(() => new store.DraftRoomStore(feed.screenReport(other), { persistence: memoryFile(v1), clock, feedFileReport: other }), error => error.code === "FEED_MISMATCH");
  for (const bad of [null, undefined, NaN, -1, "", {}, { patch_id: "x" }]) {
    assert.throws(() => new store.DraftRoomStore(feed.screenReport(raw), { persistence: memoryFile(v1), clock, feedFileReport: bad }), error => error.code === "FEED_MISMATCH");
  }
});

test("cross-review 2: a v1 file whose rooms all expired also starts the LM29 server (validated, then dropped)", () => {
  let now = Date.parse("2026-12-18T00:00:00.000Z");
  const clock = () => now;
  const written = memoryFile();
  const old = new store.DraftRoomStore(raw, { persistence: written, clock, ttlMs: 60_000 });
  const room = old.create(proSetup(raw));
  const v1 = asV1(written.text, raw);
  now += 120_000;
  const file = memoryFile(v1);
  const restarted = new store.DraftRoomStore(feed.screenReport(raw), { persistence: file, clock, ttlMs: 60_000, feedFileReport: raw });
  assert.throws(() => restarted.read(room.id, room.token), error => error.code === "ROOM_NOT_FOUND");
  assert.equal(file.text, v1, "nothing is written by loading");
  assert.equal(restarted.create(customSetup(custom.withCustomTeams(raw))).snapshot.blueTeamId, custom.CUSTOM_BLUE_TEAM_ID);
});

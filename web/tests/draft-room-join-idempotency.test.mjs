import assert from "node:assert/strict";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { before, after, test } from "node:test";
import ts from "typescript";
import { createServer } from "./vite-server.mjs";

// Join retry key contract (raw join abort recovery): only an invite holder presenting the same high-entropy key gets
// the same RED token back, without changing the room; a key alone grants nothing, legacy seats cannot be claimed later,
// the digest (never the key) is persisted as state v3, and v1/v2 files still load with digest = null.
// Credentials are compared with assert.ok(a === b) so a failure never prints a token.
let vite, Store, share, report, directory, client;
before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, publicDir: false,
    server: { middlewareMode: true, watch: null }, appType: "custom", logLevel: "silent" });
  Store = (await vite.ssrLoadModule("/server/draft-room-store.ts")).DraftRoomStore;
  share = await vite.ssrLoadModule("/app/draft-share.ts");
  report = JSON.parse(await readFile(new URL("../public/feed/current.json", import.meta.url), "utf8"));
  directory = await mkdtemp(path.join(tmpdir(), "draft-room-join-idem-"));
  const compiled = new Set();
  async function compile(name) {
    if (compiled.has(name)) return;
    compiled.add(name);
    const source = await readFile(new URL(`../app/${name}.ts`, import.meta.url), "utf8");
    let output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
    for (const dep of [...output.matchAll(/from ["']\.\/([^"']+)["']/g)].map(m => m[1])) await compile(dep);
    await writeFile(path.join(directory, name + ".mjs"), output.replace(/from (["'])\.\/([^"']+)\1/g, 'from "./$2.mjs"'));
  }
  await compile("draft-room-client");
  client = await import(pathToFileURL(path.join(directory, "draft-room-client.mjs")));
});
after(async () => {
  await vite?.close();
  if (directory && path.basename(directory).startsWith("draft-room-join-idem-")) await rm(directory, { recursive: true, force: true });
});

const T0 = Date.parse("2026-11-29T00:00:00.000Z");
const KEY = "K".repeat(16) + "k".repeat(15) + "_", OTHER = "Q".repeat(31) + "-";
const code = c => e => e.code === c;
const status = s => e => e.status === s;
const setup = () => {
  const [blue, red] = report.opponent_prep.teams;
  return { share: new URL(share.createDraftShareUrl("https://example.test/", { report, blueTeamId: blue.team_id, redTeamId: red.team_id, selections: [], games: [], stagedChampion: null, firstPickSide: "BLUE" })).hash };
};
const memory = (text = null) => ({ mode: "file", text, saves: 0, failing: false,
  load() { return this.text; }, save(next) { if (this.failing) throw new Error("disk full"); this.text = next; this.saves++; } });
function room(options = {}) {
  let now = T0;
  const store = new Store(report, { clock: () => now, ...options });
  const host = store.create(setup());
  const notified = [];
  store.subscribe(host.id, host.token, snapshot => notified.push(snapshot));
  notified.length = 0; // subscribing delivers the current snapshot once; count only later notifications
  return { store, host, notified, tick: ms => { now += ms; }, at: ms => { now = ms; } };
}

test("same invite + same key returns the same RED token and current snapshot without revision, expiry or notification change", () => {
  const { store, host, notified, tick } = room();
  const first = store.join(host.id, { invite: host.invite, retryKey: KEY });
  assert.equal(first.role, "RED"); assert.equal(first.snapshot.revision, 1); assert.equal(notified.length, 1);
  assert.deepEqual(Object.keys(first).sort(), ["id", "report_sha256", "role", "snapshot", "token"], "only the RED credential; no host/invite/view");
  // Progress happens, then the lost-response retry arrives.
  store.act(host.id, host.token, { id: "blue-ban-action-1", revision: 1, kind: "SELECT", championId: "Aatrox" });
  tick(60_000);
  const again = store.join(host.id, { invite: host.invite, retryKey: KEY });
  assert.ok(again.token === first.token, "same RED token");
  assert.equal(again.role, "RED"); assert.equal(again.id, host.id); assert.equal(again.report_sha256, first.report_sha256);
  assert.equal(again.snapshot.revision, 2, "current snapshot (after the host's ban), not a replay of the first one");
  assert.equal(again.snapshot.expiresAt, first.snapshot.expiresAt, "retry never extends the room");
  assert.equal(notified.length, 2, "only the join and the ban notified; the retry did not");
  assert.equal(store.read(host.id, again.token).role, "RED");
  const third = store.join(host.id, { invite: host.invite, retryKey: KEY });
  assert.ok(third.token === first.token); assert.equal(third.snapshot.revision, 2); assert.equal(notified.length, 2);
});

test("a taken seat is never handed to a different, missing or legacy key; key alone, wrong invite, view mixing and bad keys are refused", () => {
  const { store, host, notified } = room();
  // Before anyone joins: a key without the invite grants nothing.
  assert.throws(() => store.join(host.id, { retryKey: KEY }), code("INVALID_INVITE"));
  assert.throws(() => store.join(host.id, { invite: "x".repeat(32), retryKey: KEY }), code("INVALID_INVITE"));
  for (const bad of [{ view: host.view, retryKey: KEY }, { invite: host.invite, view: host.view }, { invite: host.invite, view: "z".repeat(32) }]) assert.throws(() => store.join(host.id, bad), status(400));
  for (const retryKey of ["short", KEY + "A", KEY.slice(0, 31) + "=", KEY.slice(0, 31) + "+", 123, null, ["a"], { k: KEY }]) assert.throws(() => store.join(host.id, { invite: host.invite, retryKey }), code("BAD_REQUEST"));
  assert.equal(store.read(host.id, host.token).snapshot.seats.RED, false, "refused requests did not take the seat");
  assert.equal(notified.length, 0);
  const red = store.join(host.id, { invite: host.invite, retryKey: KEY });
  for (const attempt of [{ invite: host.invite }, { invite: host.invite, retryKey: OTHER }]) {
    assert.throws(() => store.join(host.id, attempt), code("SEAT_TAKEN"));
  }
  assert.throws(() => store.join(host.id, { invite: "x".repeat(32), retryKey: KEY }), code("INVALID_INVITE"), "the right key with a wrong invite is still 401");
  assert.throws(() => store.join(host.id, { retryKey: KEY }), code("INVALID_INVITE"));
  // The spectator path stays read-only and never returns a seat token.
  const viewer = store.join(host.id, { view: host.view });
  assert.equal(viewer.role, "SPECTATOR"); assert.ok(viewer.token !== red.token && viewer.token !== host.token);
  assert.equal(notified.length, 1);
  // Errors never reflect the key.
  try { store.join(host.id, { invite: host.invite, retryKey: OTHER }); } catch (error) { assert.ok(!error.message.includes(OTHER)); }
});

test("legacy {invite} seats keep digest null and cannot be claimed by a later key", () => {
  const { store, host } = room();
  const legacy = store.join(host.id, { invite: host.invite });
  assert.equal(legacy.role, "RED");
  assert.throws(() => store.join(host.id, { invite: host.invite, retryKey: KEY }), code("SEAT_TAKEN"));
  assert.throws(() => store.join(host.id, { invite: host.invite }), code("SEAT_TAKEN"));
});

test("the key is bound to its room: another room's invite only acts on that room, and the same key never reveals room A's token", () => {
  let now = T0;
  const store = new Store(report, { clock: () => now });
  const a = store.create(setup()), b = store.create(setup());
  const redA = store.join(a.id, { invite: a.invite, retryKey: KEY });
  assert.throws(() => store.join(a.id, { invite: b.invite, retryKey: KEY }), code("INVALID_INVITE"), "B's invite cannot open A");
  const redB = store.join(b.id, { invite: b.invite, retryKey: KEY });
  assert.ok(redB.token !== redA.token, "same raw key in room B takes B's empty seat with its own token");
  assert.ok(store.join(b.id, { invite: b.invite, retryKey: KEY }).token === redB.token);
  assert.ok(store.join(a.id, { invite: a.invite, retryKey: KEY }).token === redA.token);
});

test("simultaneous same-key joins confirm the seat once; different keys: exactly one wins", async () => {
  const same = room();
  const results = await Promise.allSettled([0, 1, 2].map(() => Promise.resolve().then(() => same.store.join(same.host.id, { invite: same.host.invite, retryKey: KEY }))));
  assert.ok(results.every(r => r.status === "fulfilled"));
  assert.ok(results.every(r => r.value.token === results[0].value.token));
  assert.equal(same.notified.length, 1); assert.equal(same.store.read(same.host.id, same.host.token).snapshot.revision, 1);
  const race = room();
  const raced = await Promise.allSettled([KEY, OTHER].map(retryKey => Promise.resolve().then(() => race.store.join(race.host.id, { invite: race.host.invite, retryKey }))));
  assert.equal(raced.filter(r => r.status === "fulfilled").length, 1);
  assert.equal(raced.find(r => r.status === "rejected").reason.code, "SEAT_TAKEN");
  assert.equal(race.notified.length, 1);
});

test("retry works until the room's own expiry, not after; a reset neither drops the key nor extends the room", () => {
  const { store, host, at } = room({ ttlMs: 60_000 });
  const red = store.join(host.id, { invite: host.invite, retryKey: KEY });
  const expires = Date.parse(red.snapshot.expiresAt);
  store.act(host.id, host.token, { id: "reset-action-1", revision: 1, kind: "RESET" });
  at(expires - 1);
  const late = store.join(host.id, { invite: host.invite, retryKey: KEY });
  assert.ok(late.token === red.token); assert.equal(late.snapshot.expiresAt, red.snapshot.expiresAt);
  at(expires);
  assert.throws(() => store.join(host.id, { invite: host.invite, retryKey: KEY }), code("ROOM_EXPIRED"));
});

test("state v3 persists only the digest; restart restores it; a failed save changes nothing and the same key can retry", () => {
  const backend = memory();
  let now = T0;
  const store = new Store(report, { clock: () => now, persistence: backend });
  const host = store.create(setup());
  backend.failing = true;
  assert.throws(() => store.join(host.id, { invite: host.invite, retryKey: KEY }), code("STORAGE_UNAVAILABLE"));
  const before = backend.text;
  assert.equal(store.read(host.id, host.token).snapshot.seats.RED, false, "seat unchanged after the failed save");
  assert.equal(store.read(host.id, host.token).snapshot.revision, 0);
  backend.failing = false;
  const red = store.join(host.id, { invite: host.invite, retryKey: KEY });
  assert.equal(red.snapshot.revision, 1, "one revision for the one confirmed join");
  assert.notEqual(backend.text, before);
  const saved = JSON.parse(backend.text);
  assert.equal(saved.version, 3);
  assert.ok(!backend.text.includes(KEY), "the raw key is never written");
  assert.match(saved.rooms[0].guest_retry_sha256, /^[0-9a-f]{64}$/);
  const saves = backend.saves;
  assert.ok(store.join(host.id, { invite: host.invite, retryKey: KEY }).token === red.token);
  assert.equal(backend.saves, saves, "a retry does not write");
  now += 1000;
  const restarted = new Store(report, { clock: () => now, persistence: memory(backend.text) });
  assert.ok(restarted.join(host.id, { invite: host.invite, retryKey: KEY }).token === red.token, "digest restored after restart");
  assert.throws(() => restarted.join(host.id, { invite: host.invite, retryKey: OTHER }), code("SEAT_TAKEN"));
  assert.equal(restarted.read(host.id, host.token).snapshot.expiresAt, red.snapshot.expiresAt);
});

test("v2 and v1 files still load (seats become legacy, digest null) without being rewritten; tampered digests fail closed", () => {
  const backend = memory();
  const store = new Store(report, { clock: () => T0, persistence: backend });
  const keyed = store.create(setup()), empty = store.create(setup());
  store.join(keyed.id, { invite: keyed.invite, retryKey: KEY });
  const v3 = JSON.parse(backend.text);
  const v2text = JSON.stringify({ ...v3, version: 2, rooms: v3.rooms.map(r => { const x = { ...r }; delete x.guest_retry_sha256; return x; }) });
  const v2 = memory(v2text);
  const fromV2 = new Store(report, { clock: () => T0 + 1000, persistence: v2 });
  assert.equal(v2.saves, 0); assert.equal(v2.text, v2text, "loading a v2 file on the same active report does not rewrite it");
  assert.equal(fromV2.read(keyed.id, keyed.token).snapshot.seats.RED, true);
  assert.throws(() => fromV2.join(keyed.id, { invite: keyed.invite, retryKey: KEY }), code("SEAT_TAKEN"), "a v2 seat has no digest and cannot be claimed");
  const fresh = fromV2.join(empty.id, { invite: empty.invite, retryKey: KEY });
  assert.equal(JSON.parse(v2.text).version, 3, "the next real mutation writes v3");
  assert.ok(fromV2.join(empty.id, { invite: empty.invite, retryKey: KEY }).token === fresh.token);
  const v1text = JSON.stringify({ schema: "draft-room-state", version: 1, feed: v3.feed, saved_at: v3.saved_at,
    rooms: v3.rooms.map(r => { const x = { ...r }; delete x.guest_retry_sha256; delete x.report_sha256; return x; }) });
  const v1 = memory(v1text);
  const fromV1 = new Store(report, { clock: () => T0 + 1000, persistence: v1 });
  assert.equal(v1.saves, 0);
  assert.throws(() => fromV1.join(keyed.id, { invite: keyed.invite, retryKey: KEY }), code("SEAT_TAKEN"));
  const tamper = [
    ["CREDENTIAL_INVALID", s => { s.rooms[1].guest_retry_sha256 = "a".repeat(64); return s; }], // digest on an empty seat
    ["CREDENTIAL_INVALID", s => { s.rooms[0].guest_retry_sha256 = "A".repeat(64); return s; }],
    ["CREDENTIAL_INVALID", s => { s.rooms[0].guest_retry_sha256 = KEY; return s; }],
    ["STATE_CORRUPT", s => { delete s.rooms[0].guest_retry_sha256; return s; }],
    ["STATE_CORRUPT", s => { s.version = 2; return s; }], // v2 rooms must not carry the v3 field
    ["STATE_SCHEMA", s => { s.version = 4; return s; }],
  ];
  for (const [expected, mutate] of tamper) {
    const text = JSON.stringify(mutate(structuredClone(v3)));
    const backend = memory(text);
    assert.throws(() => new Store(report, { clock: () => T0 + 1000, persistence: backend }), code(expected), expected);
    assert.equal(backend.text, text);
  }
});

function fakeStorage(fail = false) {
  const map = new Map();
  const guard = () => { if (fail) throw new Error("denied"); };
  return { map, get length() { guard(); return map.size; }, key: i => { guard(); return [...map.keys()][i] ?? null; },
    getItem: k => { guard(); return map.has(k) ? map.get(k) : null; }, setItem: (k, v) => { guard(); map.set(k, String(v)); }, removeItem: k => { guard(); map.delete(k); } };
}
const ROOM = "r".repeat(22), EP = "https://rooms.example.test";

test("client join keys: CSPRNG 32-char base64url, stored before use, reused per endpoint+room, cleared only by a stored seat or a closed room", () => {
  const generated = client.createJoinRetryKey();
  assert.match(generated, /^[A-Za-z0-9_-]{32}$/);
  assert.notEqual(client.createJoinRetryKey(), generated);
  assert.equal(client.createJoinRetryKey(bytes => bytes.fill(255)), "_".repeat(32));
  const storage = fakeStorage();
  let issued = 0;
  const keys = client.createCredentialStore(() => storage, () => [KEY, OTHER, "M".repeat(32)][issued++]);
  const first = keys.pendingKey(EP, ROOM);
  assert.equal(first, KEY);
  assert.deepEqual(JSON.parse(storage.map.get("draft-room-join:" + ROOM)), { endpoint: EP, id: ROOM, key: KEY }, "stored before it is returned for the request");
  assert.equal(keys.pendingKey(EP, ROOM), KEY, "retries reuse it");
  // A reload: a new store over the same session storage finds the same key.
  const reloaded = client.createCredentialStore(() => storage, () => { throw new Error("must not mint a new key"); });
  assert.equal(reloaded.pendingKey(EP, ROOM), KEY);
  // Another endpoint never reuses this room's key.
  assert.equal(client.createCredentialStore(() => storage, () => OTHER).pendingKey("https://other.example.test", ROOM), OTHER);
  storage.map.set("draft-room-join:" + ROOM, JSON.stringify({ endpoint: EP, id: ROOM, key: KEY }));
  reloaded.clearPending(EP, ROOM);
  assert.equal(storage.map.has("draft-room-join:" + ROOM), false);
  // A closed room drops both.
  const again = client.createCredentialStore(() => storage, () => KEY);
  again.pendingKey(EP, ROOM);
  again.set({ id: ROOM, role: "RED", token: "t".repeat(32) });
  again.delete(ROOM);
  assert.equal(storage.map.size, 0);
  // Storage denied: memory key, warning shown (a reload cannot recover the seat).
  const denied = client.createCredentialStore(() => fakeStorage(true), () => KEY);
  assert.equal(denied.pendingKey(EP, ROOM), KEY); assert.equal(denied.pendingKey(EP, ROOM), KEY);
  assert.equal(denied.warning, true);
  assert.equal(denied.set({ id: ROOM, role: "RED", token: "t".repeat(32) }), false, "set reports that only memory holds the seat");
});

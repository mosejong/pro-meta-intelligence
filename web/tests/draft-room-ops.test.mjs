// Friend-room operations: the server's configuration is checked before it listens (a public bind must name https
// browser origins, exact proxies and a readable feed; findings never print paths), and the read-only smoke check
// passes against a real server for the site origin and fails for a misconfigured one.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { before, after, test } from "node:test";
import { createServer } from "vite";

const run = promisify(execFile);
const web = fileURLToPath(new URL("../", import.meta.url));
let vite, cfg, http, report, dir;
before(async () => {
  vite = await createServer({ root: web, configFile: false, publicDir: false, server: { middlewareMode: true, watch: null }, appType: "custom", logLevel: "silent" });
  cfg = await vite.ssrLoadModule("/server/draft-room-config.ts");
  http = await vite.ssrLoadModule("/server/draft-room-http.ts");
  report = JSON.parse(await readFile(new URL("../public/feed/current.json", import.meta.url), "utf8"));
  dir = await mkdtemp(join(tmpdir(), "pmi-room-ops-"));
  await mkdir(join(dir, "public/feed"), { recursive: true });
  await writeFile(join(dir, "public/feed/current.json"), JSON.stringify(report));
  await mkdir(join(dir, "state"));
});
after(async () => { await vite?.close(); if (dir) await rm(dir, { recursive: true, force: true }); });

const codes = (list) => list.map((item) => item.code).sort();
const read = (env) => cfg.readRoomConfig(env, dir);

test("loopback keeps the development defaults and is ready", () => {
  const result = read({});
  assert.deepEqual(result.errors, []);
  assert.equal(result.config.public, false);
  assert.equal(result.config.port, 4271);
  assert.deepEqual(result.config.allowedOrigins, cfg.DEVELOPMENT_ORIGINS);
  assert.equal(read({ PORT: "8080" }).config.port, 8080, "hosting PORT is accepted");
  assert.equal(read({ PORT: "8080", DRAFT_ROOM_PORT: "9000" }).config.port, 9000, "the room-specific port wins");
});

test("a public bind refuses development or insecure origins and reports every problem by code", () => {
  assert.deepEqual(codes(read({ DRAFT_ROOM_HOST: "0.0.0.0" }).errors), ["ORIGINS_REQUIRED", "ORIGIN_LOOPBACK", "ORIGIN_LOOPBACK", "ORIGIN_LOOPBACK", "ORIGIN_LOOPBACK"]);
  assert.deepEqual(codes(read({ DRAFT_ROOM_HOST: "0.0.0.0", DRAFT_ROOM_ALLOWED_ORIGINS: "http://example.com" }).errors), ["ORIGIN_NOT_HTTPS"]);
  assert.deepEqual(codes(read({ DRAFT_ROOM_HOST: "0.0.0.0", DRAFT_ROOM_ALLOWED_ORIGINS: "*" }).errors), ["ORIGIN_INVALID"]);
  assert.deepEqual(codes(read({ DRAFT_ROOM_HOST: "0.0.0.0", DRAFT_ROOM_ALLOWED_ORIGINS: "https://mosejong.github.io/pro-meta-intelligence" }).errors), ["ORIGIN_INVALID"]);
  assert.deepEqual(codes(read({ DRAFT_ROOM_PORT: "70000" }).errors), ["PORT_INVALID"]);
  assert.deepEqual(codes(read({ DRAFT_ROOM_TRUSTED_PROXIES: "10.0.0.0/8" }).errors), ["PROXY_INVALID"]);
  assert.deepEqual(codes(read({ DRAFT_ROOM_FEED_RELOAD_SECONDS: "5" }).errors), ["RELOAD_INVALID"]);
  assert.deepEqual(codes(read({ DRAFT_ROOM_FEED: "missing.json" }).errors), ["FEED_UNREADABLE"]);
});

test("READY means the store accepts the feed: a look-alike report is FEED_INVALID", async () => {
  const fake = join(dir, "fake.json");
  await writeFile(fake, JSON.stringify({ patch_id: "16.20", cutoff: "2026-12-01T00:00:00Z", opponent_prep: {} }));
  assert.deepEqual(codes(read({ DRAFT_ROOM_FEED: "fake.json" }).errors), ["FEED_INVALID"]);
  const noPrep = join(dir, "no-prep.json");
  await writeFile(noPrep, JSON.stringify({ ...report, opponent_prep: undefined }));
  assert.deepEqual(codes(read({ DRAFT_ROOM_FEED: "no-prep.json" }).errors), ["FEED_INVALID"]);
  await writeFile(join(dir, "broken.json"), "{");
  assert.deepEqual(codes(read({ DRAFT_ROOM_FEED: "broken.json" }).errors), ["FEED_INVALID"]);
  // Whatever the check accepts, the real server accepts.
  const ok = read({});
  assert.deepEqual(ok.errors, []);
  assert.doesNotThrow(() => http.createDraftRoomServer({ report: ok.config.report, allowedOrigins: ok.config.allowedOrigins }));
});

test("a correct public configuration is ready, with warnings for memory-only storage and no proxy", () => {
  const ok = read({ DRAFT_ROOM_HOST: "0.0.0.0", PORT: "10000", DRAFT_ROOM_ALLOWED_ORIGINS: "https://mosejong.github.io" });
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.config.public, true);
  assert.deepEqual(codes(ok.warnings), ["PROXY_NONE", "STATE_EPHEMERAL"]);
  const other = read({ DRAFT_ROOM_HOST: "0.0.0.0", DRAFT_ROOM_ALLOWED_ORIGINS: "https://example.com", DRAFT_ROOM_TRUSTED_PROXIES: "10.0.0.2", DRAFT_ROOM_STATE_FILE: "state/rooms.json" });
  assert.deepEqual(codes(other.warnings), ["PAGES_ORIGIN_MISSING"]);
});

test("the state file must live in an existing, writable, server-only folder; paths are never printed", () => {
  assert.deepEqual(codes(read({ DRAFT_ROOM_STATE_FILE: "public/rooms.json" }).errors), ["STATE_PUBLIC_PATH"]);
  assert.deepEqual(codes(read({ DRAFT_ROOM_STATE_FILE: "dist/rooms.json" }).errors), ["STATE_DIR_MISSING", "STATE_PUBLIC_PATH"]);
  assert.deepEqual(codes(read({ DRAFT_ROOM_STATE_FILE: "nowhere/rooms.json" }).errors), ["STATE_DIR_MISSING"]);
  assert.deepEqual(codes(read({ DRAFT_ROOM_PID_FILE: "nowhere/server.pid" }).errors), ["PID_DIR_MISSING"]);
  assert.equal(read({ DRAFT_ROOM_PID_FILE: "state/server.pid" }).config.pidFile, join(dir, "state/server.pid"));
  const secret = "state/very-secret-name.json";
  const lines = cfg.describeRoomConfig(read({ DRAFT_ROOM_STATE_FILE: secret, DRAFT_ROOM_FEED: "public/feed/current.json" })).join("\n");
  assert.match(lines, /storage: file \(path hidden\)/);
  assert.match(lines, /RESULT: READY/);
  assert.ok(!lines.includes("very-secret-name") && !lines.includes(dir), "no paths in the summary");
  assert.match(cfg.describeRoomConfig(read({ DRAFT_ROOM_HOST: "0.0.0.0" })).join("\n"), /RESULT: NOT READY/);
});

async function serve(allowedOrigins) {
  const app = http.createDraftRoomServer({ report, allowedOrigins });
  await new Promise((resolve, reject) => { app.server.once("error", reject); app.server.listen(0, "127.0.0.1", resolve); });
  return { app, url: `http://127.0.0.1:${app.server.address().port}` };
}
async function stop(app) { app.closeStreams(); app.server.closeAllConnections(); await new Promise((resolve) => app.server.close(resolve)); }
const smoke = (...args) => run(process.execPath, ["scripts/room-smoke.mjs", ...args], { cwd: web }).then((r) => ({ code: 0, ...r }), (e) => ({ code: e.code, stdout: e.stdout, stderr: e.stderr }));

test("the read-only smoke check passes for the site origin against a real server and never creates a room", async () => {
  const { app, url } = await serve(["https://mosejong.github.io"]);
  try {
    const out = join(dir, "smoke.json");
    const result = await smoke(url, "--origin", "https://mosejong.github.io", "--json", out);
    assert.equal(result.code, 0, result.stdout + result.stderr);
    const summary = JSON.parse(await readFile(out, "utf8"));
    assert.equal(summary.status, "HEALTHY");
    assert.deepEqual(summary.checks.map((c) => c.id), ["HEALTH", "CORS_PREFLIGHT_SITE", "FOREIGN_ORIGIN_REFUSED", "UNKNOWN_ROOM_JSON_404", "QUERY_SECRETS_REFUSED"]);
    assert.ok(app.store.rooms instanceof Map);
    assert.equal(app.store.rooms.size, 0, "no room was created");
  } finally { await stop(app); }
});

test("a server whose origins miss the site fails the smoke check; bad usage exits 2", async () => {
  const { app, url } = await serve(["http://localhost:5173"]);
  try {
    const result = await smoke(url, "--origin", "https://mosejong.github.io");
    assert.equal(result.code, 1);
    assert.match(result.stdout, /FAIL HEALTH/);
    assert.match(result.stdout, /FAIL CORS_PREFLIGHT_SITE/);
    assert.match(result.stdout, /RESULT: UNHEALTHY/);
  } finally { await stop(app); }
  assert.equal((await smoke("http://example.com", "--origin", "https://mosejong.github.io")).code, 2, "http only for loopback");
  assert.equal((await smoke("https://example.com", "--origin", "https://mosejong.github.io/path")).code, 2);
});

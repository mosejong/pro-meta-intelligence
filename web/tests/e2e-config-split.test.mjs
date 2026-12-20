// LM41c: the friend-room e2e spec belongs to the room config only. The default e2e config serves a plain
// Pages build without VITE_DRAFT_ROOM_ENDPOINT, where the room panel shows only the "preparing" notice.
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const load = async name => (await import(pathToFileURL(join(web, name)).href)).default;
const list = value => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

test("LM41c default e2e config skips the room spec and the room config runs only it", async () => {
  const base = await load("playwright.config.mjs");
  const room = await load("playwright.room.config.mjs");
  assert.deepEqual(list(base.testIgnore), ["draft-room.spec.mjs"]);
  assert.equal(base.testMatch, undefined, "default config keeps collecting every other spec");
  assert.deepEqual(list(room.testIgnore), [], "room config must not inherit the base ignore");
  assert.equal(room.testMatch, "draft-room.spec.mjs");
  assert.equal(room.testDir, base.testDir);
  assert.notEqual(room.use.baseURL, base.use.baseURL, "room spec runs against its own build, not the plain Pages preview");
  assert.ok(Array.isArray(room.webServer) && room.webServer.some(server => /dist-room\/server\.mjs/.test(server.command)),
    "room config starts the real room server");
});

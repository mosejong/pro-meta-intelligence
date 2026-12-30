import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { before, after, test } from "node:test";
import { createServer } from "./vite-server.mjs";

// On-device A/B comparison library: stores exactly the JSON export text, refuses anything that does not replay,
// reopens through the same replay (read-only), keeps existing entries on every refusal or storage failure.
let vite, C, L, agent, R, report, exportText, otherText;
before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, publicDir: false,
    server: { middlewareMode: true, watch: null }, appType: "custom", logLevel: "silent" });
  C = await vite.ssrLoadModule("/app/draft-comparison.ts");
  L = await vite.ssrLoadModule("/app/draft-comparison-library.ts");
  agent = await vite.ssrLoadModule("/app/draft-agent.ts");
  R = await vite.ssrLoadModule("/app/roster-scenario.ts");
  report = JSON.parse(await readFile(new URL("../public/feed/current.json", import.meta.url), "utf8"));
  const [blue, red] = report.opponent_prep.teams;
  const teamIds = [blue.team_id, red.team_id].sort();
  const roster = { basis: R.rosterBasis(report), teamIds, rosters: R.observedRosters(report.opponent_prep.teams, teamIds, R.buildRosterIndex(report.opponent_prep.teams)) };
  const draft = prefix => Array.from({ length: 20 }, (_, i) => i).reduce((all, i) => agent.applyDraftSelection(all, `${prefix}${i}`, [], "BLUE"), []);
  const snap = selections => { const r = C.buildDraftComparisonSnapshot({ report, blueTeam: blue, redTeam: red, selections, games: [], firstPickSide: "BLUE", roster }); assert.equal(r.ok, true, r.message); return r.snapshot; };
  const a = snap(draft("champ")), b = snap(draft("champ").map((s, i) => i === 7 ? { ...s, champion_id: "other7" } : s));
  const built = C.serializeDraftComparison(report, a, b);
  assert.equal(built.ok, true, built.message);
  exportText = built.text;
  const built2 = C.serializeDraftComparison(report, a, snap(draft("champ").map((s, i) => i === 9 ? { ...s, champion_id: "other9" } : s)));
  otherText = built2.text;
});
after(async () => { await vite?.close(); });

function fakeIDB() {
  const databases = new Map();
  const later = fn => setTimeout(fn, 0);
  const factory = { open(name, version) {
    const request = { result: undefined, transaction: { abort() {} } };
    later(() => {
      let db = databases.get(name);
      const upgrade = !db;
      if (!db) { db = { version, stores: new Map() }; databases.set(name, db); }
      request.result = {
        objectStoreNames: { contains: s => db.stores.has(s) },
        createObjectStore(s, o = {}) { db.stores.set(s, { keyPath: o.keyPath ?? null, data: new Map() }); },
        close() {},
        transaction(names, mode) {
          const staged = new Map(names.map(n => [n, new Map([...db.stores.get(n).data].map(([k, v]) => [k, structuredClone(v)]))]));
          const queue = []; let finished = false;
          const tx = { error: null, abort() { finished = true; later(() => tx.onabort?.()); },
            objectStore(s) {
              const { keyPath } = db.stores.get(s);
              const req = run => { const r = {}; queue.push(() => { r.result = run(staged.get(s)); r.onsuccess?.(); }); return r; };
              return { get: k => req(t => structuredClone(t.get(k))), getAll: () => req(t => [...t.values()].map(v => structuredClone(v))),
                delete: k => req(t => { t.delete(k); }), add: (v, k) => req(t => { if (factory.failAdd) throw Object.assign(new Error("quota"), { name: "QuotaExceededError" }); t.set(keyPath ? v[keyPath] : k, structuredClone(v)); }),
                put: (v, k) => req(t => { t.set(keyPath ? v[keyPath] : k, structuredClone(v)); }) };
            } };
          later(function step() {
            if (finished) return;
            const next = queue.shift();
            if (!next) { finished = true; if (mode === "readwrite") for (const [n, d] of staged) db.stores.get(n).data = d; tx.oncomplete?.(); return; }
            try { next(); } catch (error) {
              finished = true;
              if (factory.bubbleErrors) {
                // Like real IndexedDB: the request error reaches tx.onerror first (tx.error not yet set), then abort.
                tx.error = null;
                later(() => { tx.onerror?.({ target: { error } }); tx.error = error; later(() => tx.onabort?.()); });
              } else { tx.error = error; later(() => tx.onabort?.()); }
              return;
            }
            later(step);
          });
          return tx;
        },
      };
      if (upgrade) request.onupgradeneeded?.();
      request.onsuccess?.();
    });
    return request;
  } };
  return { factory, databases };
}
let seq = 0;
async function textWithTeamName(name) {
  const R2 = R, A = agent;
  const custom = structuredClone(report);
  const [blue, red] = custom.opponent_prep.teams;
  blue.team_name = name;
  const teamIds = [blue.team_id, red.team_id].sort();
  const roster = { basis: R2.rosterBasis(custom), teamIds, rosters: R2.observedRosters(custom.opponent_prep.teams, teamIds, R2.buildRosterIndex(custom.opponent_prep.teams)) };
  const draft = prefix => Array.from({ length: 20 }, (_, i) => i).reduce((all, i) => A.applyDraftSelection(all, `${prefix}${i}`, [], "BLUE"), []);
  const snap = selections => { const r = C.buildDraftComparisonSnapshot({ report: custom, blueTeam: blue, redTeam: red, selections, games: [], firstPickSide: "BLUE", roster }); assert.equal(r.ok, true, r.message); return r.snapshot; };
  const built = C.serializeDraftComparison(custom, snap(draft("champ")), snap(draft("champ").map((x, i) => i === 7 ? { ...x, champion_id: "other7" } : x)));
  assert.equal(built.ok, true, built.message);
  assert.equal(C.replayDraftComparison(built.text).ok, true, "the existing replay accepts this file");
  return built.text;
}
const make = idb => L.createComparisonLibrary({ indexedDB: () => idb.factory, timeoutMs: 500,
  newId: () => `cmp-${String(++seq).padStart(6, "0")}`, now: () => new Date(Date.UTC(2026, 10, 29, 1, 0, seq)) });
const code = c => e => e instanceof L.ComparisonLibraryError && e.code === c;
const db = idb => idb.databases.get(L.COMPARISON_DB_NAME);

test("save → list → reopen (fresh library = reload) replays to the same read-only result; the body is the export text", async () => {
  const idb = fakeIDB();
  const saved = await make(idb).save("  첫 비교  ", exportText);
  assert.equal(saved.name, "첫 비교");
  assert.equal(db(idb).stores.get("bodies").data.get(saved.id), exportText, "exactly the JSON export text");
  const reloaded = make(idb);
  const listed = await reloaded.list();
  assert.deepEqual(listed.entries.map(e => e.name), ["첫 비교"]); assert.deepEqual(listed.damaged, []);
  const opened = await reloaded.open(saved.id);
  const direct = C.replayDraftComparison(exportText);
  assert.equal(opened.replay.ok, true);
  assert.deepEqual(opened.replay.comparison, direct.comparison);
  assert.deepEqual(opened.replay.a, direct.a); assert.deepEqual(opened.replay.b, direct.b);
  assert.equal(opened.entry.summary.patch_id, report.patch_id);
  assert.equal(opened.entry.summary.comparison_schema, C.DRAFT_COMPARISON_SCHEMA);
});

test("refusals write nothing: invalid text, bad names, duplicates (NFC/case/trim), limit 5", async () => {
  const idb = fakeIDB(); const lib = make(idb);
  await assert.rejects(lib.save("x", "{}"), code("INVALID"));
  await assert.rejects(lib.save("x", exportText.replace('"comparison"', '"comparisonX"')), code("INVALID"));
  for (const [name, c] of [["", "NAME_EMPTY"], ["   ", "NAME_EMPTY"], ["a".repeat(51), "NAME_TOO_LONG"], ["a‮b", "NAME_INVALID_CHARS"]]) await assert.rejects(lib.save(name, exportText), code(c));
  assert.equal((await lib.list()).entries.length, 0);
  await lib.save("Alpha", exportText);
  await assert.rejects(lib.save(" alpha ", otherText), code("NAME_DUPLICATE"));
  for (let i = 2; i <= 5; i++) await lib.save(`비교 ${i}`, i % 2 ? exportText : otherText);
  await assert.rejects(lib.save("여섯", exportText), code("LIMIT"));
  assert.equal((await lib.list()).entries.length, 5);
});

test("a storage failure (quota) keeps every existing entry", async () => {
  const idb = fakeIDB(); const lib = make(idb);
  const kept = await lib.save("남는 비교", exportText);
  idb.factory.failAdd = true;
  await assert.rejects(lib.save("실패", otherText), code("QUOTA"));
  idb.factory.failAdd = false;
  const listed = await lib.list();
  assert.deepEqual(listed.entries.map(e => e.id), [kept.id]);
  assert.equal(db(idb).stores.get("bodies").data.size, 1);
  assert.equal((await lib.open(kept.id)).entry.name, "남는 비교");
});

test("damaged entries and tampered bodies are never opened; they stay listed until deleted and take a slot", async () => {
  const idb = fakeIDB(); const lib = make(idb);
  const good = await lib.save("정상", exportText);
  const tampered = await lib.save("변조", otherText);
  const bodies = db(idb).stores.get("bodies").data, entries = db(idb).stores.get("entries").data;
  bodies.set(tampered.id, otherText.replace('"other9"', '"other8"'));
  await assert.rejects(lib.open(tampered.id), code("CORRUPT"));
  // An entry whose summary no longer matches its replayed body stays listed but is never opened.
  entries.set(good.id, { ...entries.get(good.id), summary: { ...entries.get(good.id).summary, blue: "다른 팀" } });
  await assert.rejects(lib.open(good.id), code("CORRUPT"));
  entries.set("broken-0001", { id: "broken-0001", name: 3 });
  const listed = await lib.list();
  assert.deepEqual(listed.damaged, ["broken-0001"]);
  assert.deepEqual(listed.entries.map(e => e.id).sort(), [good.id, tampered.id].sort());
  await lib.remove("broken-0001");
  await lib.remove(tampered.id);
  assert.equal(db(idb).stores.get("bodies").data.has(tampered.id), false, "entry and body are deleted together");
  assert.equal(db(idb).stores.get("entries").data.has(tampered.id), false);
  await assert.rejects(lib.open("missing-0001"), code("NOT_FOUND"));
});

test("a quota error reported through tx.onerror before the abort is classified as QUOTA (Codex finding 3)", async () => {
  const idb = fakeIDB(); const lib = make(idb);
  const kept = await lib.save("기존", exportText);
  idb.factory.failAdd = true; idb.factory.bubbleErrors = true;
  await assert.rejects(lib.save("용량 초과", otherText), code("QUOTA"));
  idb.factory.failAdd = false; idb.factory.bubbleErrors = false;
  assert.deepEqual((await lib.list()).entries.map(e => e.id), [kept.id]);
});

test("whatever save writes, list/open accept; summaries the reader would refuse are refused before writing (Codex finding 4)", async () => {
  const idb = fakeIDB(); const lib = make(idb);
  const long = "L".repeat(201);
  const saved = await lib.save("긴 팀 이름", await textWithTeamName(long));
  assert.equal(saved.summary.blue, long);
  const listed = await lib.list();
  assert.deepEqual(listed.damaged, []); assert.deepEqual(listed.entries.map(e => e.id), [saved.id]);
  assert.equal((await lib.open(saved.id)).replay.a.teams.BLUE.name, long);
  const tooLong = await textWithTeamName("T".repeat(L.SUMMARY_TEXT_MAX + 1));
  await assert.rejects(lib.save("너무 긴 이름", tooLong), code("INVALID"));
  assert.equal((await lib.list()).entries.length, 1, "nothing written for the refused save");
  assert.equal(db(idb).stores.get("bodies").data.size, 1);
});

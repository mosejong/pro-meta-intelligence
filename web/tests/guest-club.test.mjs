import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "./vite-server.mjs";
let vite, C, R;
before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, publicDir: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  C = await vite.ssrLoadModule("/app/guest-club.ts"); R = await vite.ssrLoadModule("/app/roster-scenario.ts");
});
after(async () => { await vite?.close(); });
const basis = { patch_id: "16.20", cutoff: "2026-11-14T00:00:00Z", fixture_only: false, source_versions: ["oe@2026#hash"] };
function fixture() {
  const teams = ["blue", "red"].map(team_id => ({ team_id, team_name: team_id, player_profiles: R.ROSTER_ROLES.map(role => ({ player_id: `${team_id}-${role}`, player_name: role, role, roster_status: "CURRENT", game_count: 3 })) }));
  const index = R.buildRosterIndex(teams), state = R.observedRosters(teams, ["blue", "red"], index);
  const club = { id: "12345678-1234-4234-8234-123456789abc", revision: 1, name: "드림팀", headCoach: "우리 감독", assistantCoach: "", baseTeamId: "blue", basis, slots: structuredClone(state.blue), createdAt: "2026-11-18T00:00:00Z", updatedAt: "2026-11-18T00:00:00Z" };
  const data = new Map();
  const storage = { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  return { index, state, club, data, storage };
}
test("save preserves a single club's five roles, empty slots, coaches and detached metadata", () => {
  const { club, storage } = fixture(); club.slots.TOP = null;
  const saved = C.saveGuestClub(storage, club);
  club.name = "changed"; club.slots.MID = null;
  assert.equal(saved.clubs[0].name, "드림팀"); assert.equal(saved.clubs[0].slots.TOP, null); assert.ok(saved.clubs[0].slots.MID);
  assert.equal(C.parseClubLibrary(storage.getItem(C.CLUB_STORAGE_KEY)).clubs[0].headCoach, "우리 감독");
});
test("load restores empty slots without mutating saved club or opponent", () => {
  const { club, state, index } = fixture(); club.slots.TOP = null;
  const before = JSON.stringify({ club, state });
  const next = C.applyGuestClub(club, "blue", state, basis, index);
  assert.equal(next.blue.TOP, null); assert.deepEqual(next.red, state.red); assert.equal(JSON.stringify({ club, state }), before);
  next.blue.MID = null; assert.ok(club.slots.MID);
});
test("opponent duplicate, unknown player and changed snapshot refuse atomically", () => {
  const { club, state, index } = fixture(); const before = JSON.stringify(state);
  club.slots.TOP = structuredClone(state.red.TOP);
  assert.throws(() => C.applyGuestClub(club, "blue", state, basis, index), /상대/);
  club.slots.TOP = { source_team_id: "missing", player_id: "missing" };
  assert.throws(() => C.applyGuestClub(club, "blue", state, basis, index), /확인할 수 없는/);
  assert.throws(() => C.applyGuestClub(club, "blue", state, { ...basis, cutoff: "2026-11-15T00:00:00Z" }, index), /자료 기준/);
  assert.equal(JSON.stringify(state), before);
});
test("old snapshot clubs remain stored and deletable even when they cannot be applied", () => {
  const { club, storage } = fixture(); club.basis = { ...basis, patch_id: "old" };
  C.saveGuestClub(storage, club); assert.equal(C.parseClubLibrary(storage.getItem(C.CLUB_STORAGE_KEY)).clubs.length, 1);
  assert.equal(C.deleteGuestClub(storage, club.id).clubs.length, 0);
});
test("corrupt, future and duplicate player libraries never get overwritten", () => {
  const { club, storage, data } = fixture();
  const envelope = { artifact_type: "guest-clubs", schema_version: 1, clubs: [club] };
  for (const raw of ["broken", JSON.stringify({ ...envelope, schema_version: 3 }), JSON.stringify({ ...envelope, clubs: [{ ...club, slots: { ...club.slots, TOP: club.slots.MID } }] })]) {
    data.set(C.CLUB_STORAGE_KEY, raw);
    assert.throws(() => C.saveGuestClub(storage, club)); assert.throws(() => C.deleteGuestClub(storage, club.id));
    assert.equal(data.get(C.CLUB_STORAGE_KEY), raw);
  }
});
test("full or denied storage does not report a phantom successful save or deletion", () => {
  const { club, storage, data } = fixture(); C.saveGuestClub(storage, club); const before = data.get(C.CLUB_STORAGE_KEY);
  const denied = { getItem: storage.getItem, setItem: () => { throw new Error("quota"); } };
  assert.throws(() => C.saveGuestClub(denied, { ...club, id: "22345678-1234-4234-8234-123456789abc" }), /quota/);
  assert.throws(() => C.deleteGuestClub(denied, club.id), /quota/); assert.equal(data.get(C.CLUB_STORAGE_KEY), before);
});
test("ten-club cap preserves all existing saves and duplicate ids are rejected", () => {
  const { club, storage } = fixture();
  for (let i = 0; i < 10; i++) C.saveGuestClub(storage, { ...club, id: `${String(i).repeat(8)}-1234-4234-8234-123456789abc` });
  const before = storage.getItem(C.CLUB_STORAGE_KEY);
  assert.throws(() => C.saveGuestClub(storage, club), /최대/);
  assert.throws(() => C.saveGuestClub(storage, { ...club, id: "00000000-1234-4234-8234-123456789abc" }), /이미/);
  assert.equal(storage.getItem(C.CLUB_STORAGE_KEY), before);
});
// LM41d: each tab reads localStorage from its own copy that another tab's write reaches late.
const SECOND_ID = "22345678-1234-4234-8234-123456789abc";
function mutex() {
  let tail = Promise.resolve();
  return { request(_name, callback) { const run = tail.then(() => callback()); tail = run.catch(() => undefined); return run; } };
}
function lateCopyTab(browser) {
  let copy = browser.value;
  return {
    storage: { getItem: () => copy, setItem: (_k, v) => { copy = v; browser.value = v; }, removeItem: () => { copy = null; browser.value = null; } },
    catchUp() { copy = browser.value; },
  };
}
function memoryCommits(initial) {
  const box = { value: initial, log: [], failWhen: null };
  box.read = async () => box.value;
  box.onWrite = null;
  box.write = async (commit) => { box.log.push(commit); box.onWrite?.(commit); if (box.failWhen?.(commit)) throw new Error("idb down"); box.value = structuredClone(commit); };
  return box;
}
const THIRD_ID = "32345678-1234-4234-8234-123456789abc";
const lib = (...clubs) => JSON.stringify({ artifact_type: "guest-clubs", schema_version: 2, clubs });
const names = raw => C.parseClubLibrary(raw).clubs.map(c => c.name);
const saveIn = club => storage => C.saveGuestClub(storage, club);
const HELD = /저장을 보류했습니다/;
test("LM41d two tabs: a late localStorage copy waits for the committed library and keeps both clubs", async () => {
  const { club } = fixture(); const second = { ...club, id: SECOND_ID, name: "둘째 구단" };
  // Control (models the suspected cause): with no commit record the late copy drops the first club.
  {
    const browser = { value: null }, locks = mutex(), a = lateCopyTab(browser), b = lateCopyTab(browser);
    const none = { read: async () => undefined, write: async () => undefined };
    await C.withClubWriteLock(saveIn(club), { locks, storage: a.storage, commits: none, sleep: async () => b.catchUp() });
    await C.withClubWriteLock(saveIn(second), { locks, storage: b.storage, commits: none, sleep: async () => b.catchUp() });
    assert.deepEqual(names(browser.value), ["둘째 구단"]);
  }
  const browser = { value: null }, locks = mutex(), commits = memoryCommits(undefined), a = lateCopyTab(browser), b = lateCopyTab(browser);
  let sleeps = 0; const sleep = async () => { sleeps += 1; if (sleeps === 3) b.catchUp(); };
  const [first, saved] = await Promise.all([
    C.withClubWriteLock(saveIn(club), { locks, storage: a.storage, commits, sleep }),
    C.withClubWriteLock(saveIn(second), { locks, storage: b.storage, commits, sleep }),
  ]);
  assert.equal(first.clubs.length, 1); assert.equal(sleeps, 3);
  assert.deepEqual(saved.clubs.map(c => c.name), ["드림팀", "둘째 구단"]);
  assert.deepEqual(commits.value, { raw: browser.value });
  assert.deepEqual(commits.log.map(c => Object.hasOwn(c, "next")), [true, false, true, false], "intent before each write, done after");
});
test("LM41d a copy that never matches the record is refused and writes nothing; wait bounds are checked", async () => {
  const { club } = fixture();
  const other = lib({ ...club, id: SECOND_ID, name: "기록 밖 구단" });
  const recorded = lib(club);
  const browser = { value: other }, tab = lateCopyTab(browser), commits = memoryCommits({ raw: recorded });
  let sleeps = 0, ran = 0;
  await assert.rejects(C.withClubWriteLock(storage => { ran += 1; return C.saveGuestClub(storage, club); }, { locks: mutex(), storage: tab.storage, commits, waitMs: 100, sleep: async () => { sleeps += 1; } }), /반영되지 않아 저장하지 않았습니다/);
  assert.equal(sleeps, 5); assert.equal(ran, 0);
  assert.equal(browser.value, other); assert.deepEqual(commits.value, { raw: recorded }); assert.equal(commits.log.length, 0);
  for (const [waitMs, expected] of [[0, 0], [NaN, 150], [-1, 150], [Infinity, 150], ["20", 150]]) {
    let count = 0; const stuck = lateCopyTab({ value: "x" });
    await assert.rejects(C.withClubWriteLock(() => "same", { locks: mutex(), storage: stuck.storage, commits: memoryCommits({ raw: recorded }), waitMs, sleep: async () => { count += 1; } }), /반영되지 않아/);
    assert.equal(count, expected, `waitMs=${String(waitMs)}`);
  }
});
test("LM41d2 a leftover intent is kept when this tab shows the new text and held (nothing written) when it shows the old text", async () => {
  const { club } = fixture(); const second = { ...club, id: SECOND_ID, name: "중단된 구단" }, third = { ...club, id: THIRD_ID, name: "다음 구단" };
  const old = lib(club), next = lib(club, second);
  // New text shown (closed after localStorage, before "done"): the change is kept and recorded.
  {
    const browser = { value: next }, tab = lateCopyTab(browser), commits = memoryCommits({ raw: old, next });
    let seen; const saved = await C.withClubWriteLock(s => { seen = browser.value; return C.saveGuestClub(s, third); }, { locks: mutex(), storage: tab.storage, commits, waitMs: 0 });
    assert.equal(seen, next, "localStorage untouched before the action");
    assert.deepEqual(saved.clubs.map(c => c.name), ["드림팀", "중단된 구단", "다음 구단"]);
    assert.deepEqual(commits.log[0], { raw: next }, "settled to the new text");
    assert.deepEqual(commits.value, { raw: browser.value });
  }
  // Old text shown: held — no record write, no localStorage write, the action never runs.
  {
    const browser = { value: old }, tab = lateCopyTab(browser), commits = memoryCommits({ raw: old, next });
    let ran = 0, sleeps = 0;
    await assert.rejects(C.withClubWriteLock(s => { ran += 1; return C.saveGuestClub(s, third); }, { locks: mutex(), storage: tab.storage, commits, waitMs: 40, sleep: async () => { sleeps += 1; } }), HELD);
    assert.equal(ran, 0); assert.equal(sleeps, 2, "waited for the new text before holding");
    assert.equal(browser.value, old); assert.deepEqual(commits.value, { raw: old, next }, "intent kept"); assert.equal(commits.log.length, 0);
  }
  // Old text shown first, the late copy then receives the new text within the wait: kept, not held.
  {
    const browser = { value: old }, tab = lateCopyTab(browser), commits = memoryCommits({ raw: old, next });
    browser.value = next; // another tab wrote `next`; this tab's copy still shows `old`
    let sleeps = 0;
    const saved = await C.withClubWriteLock(saveIn(third), { locks: mutex(), storage: tab.storage, commits, waitMs: 100, sleep: async () => { sleeps += 1; tab.catchUp(); } });
    assert.equal(sleeps, 1);
    assert.deepEqual(saved.clubs.map(c => c.name), ["드림팀", "중단된 구단", "다음 구단"]); assert.deepEqual(commits.value, { raw: browser.value });
  }
  // "Done" could not be recorded: no success is reported; a late tab still showing the old text holds
  // (it does not drop the saved club), and a tab that shows the new text finishes it.
  {
    const browser = { value: old }, tab = lateCopyTab(browser), late = lateCopyTab(browser), commits = memoryCommits({ raw: old });
    commits.failWhen = c => !Object.hasOwn(c, "next") && c.raw !== old;
    await assert.rejects(C.withClubWriteLock(saveIn(second), { locks: mutex(), storage: tab.storage, commits }), /마무리하지 못했습니다/);
    assert.deepEqual(names(browser.value), ["드림팀", "중단된 구단"]); const intent = { raw: old, next: browser.value }; assert.deepEqual(commits.value, intent);
    commits.failWhen = null; const logged = commits.log.length;
    await assert.rejects(C.withClubWriteLock(saveIn(third), { locks: mutex(), storage: late.storage, commits, waitMs: 0 }), HELD);
    assert.deepEqual(names(browser.value), ["드림팀", "중단된 구단"], "the saved club is not dropped"); assert.deepEqual(commits.value, intent); assert.equal(commits.log.length, logged);
    const after = await C.withClubWriteLock(saveIn(third), { locks: mutex(), storage: tab.storage, commits, waitMs: 0 });
    assert.deepEqual(after.clubs.map(c => c.name), ["드림팀", "중단된 구단", "다음 구단"]); assert.deepEqual(commits.value, { raw: browser.value });
  }
  // A copy showing neither text waits and then refuses; finishing that cannot be recorded refuses too.
  {
    const browser = { value: "older" }, tab = lateCopyTab(browser), commits = memoryCommits({ raw: old, next });
    await assert.rejects(C.withClubWriteLock(saveIn(third), { locks: mutex(), storage: tab.storage, commits, waitMs: 40, sleep: async () => undefined }), /반영되지 않아/);
    assert.equal(browser.value, "older"); assert.equal(commits.log.length, 0);
    browser.value = next; tab.catchUp(); commits.failWhen = () => true; let ran = 0;
    await assert.rejects(C.withClubWriteLock(s => { ran += 1; return C.saveGuestClub(s, third); }, { locks: mutex(), storage: tab.storage, commits }), /마무리하지 못해/);
    assert.equal(ran, 0); assert.deepEqual(commits.value, { raw: old, next }, "intent kept for the next try");
  }
});
test("LM41d failed steps keep the stored library: intent not recorded, localStorage denied, undo not recorded", async () => {
  const { club } = fixture(); const second = { ...club, id: SECOND_ID }; const old = lib(club);
  {
    const browser = { value: old }, tab = lateCopyTab(browser), commits = memoryCommits({ raw: old }); commits.failWhen = () => true;
    await assert.rejects(C.withClubWriteLock(saveIn(second), { locks: mutex(), storage: tab.storage, commits }), /기록하지 못해 저장하지 않았습니다/);
    assert.equal(browser.value, old); assert.deepEqual(commits.value, { raw: old });
  }
  const denied = box => ({ getItem: () => box.value, setItem: () => { throw new Error("quota"); }, removeItem: () => { throw new Error("quota"); } });
  {
    const browser = { value: null }, commits = memoryCommits(undefined);
    await assert.rejects(C.withClubWriteLock(saveIn(club), { locks: mutex(), storage: denied(browser), commits }), /quota/);
    assert.equal(browser.value, null); assert.deepEqual(commits.value, { raw: null }, "intent undone");
  }
  {
    const browser = { value: old }, commits = memoryCommits({ raw: old }); commits.failWhen = c => !Object.hasOwn(c, "next");
    await assert.rejects(C.withClubWriteLock(saveIn(second), { locks: mutex(), storage: denied(browser), commits }), /이번 변경은 나중에도 적용되지 않/);
    assert.equal(browser.value, old); assert.equal(Object.hasOwn(commits.value, "next"), true, "intent left behind");
    // LM41d2: the next save sees the old text next to the intent — held, not settled; nothing written.
    commits.failWhen = null; const third = { ...club, id: THIRD_ID, name: "다음 구단" }; const intent = structuredClone(commits.value), logged = commits.log.length;
    await assert.rejects(C.withClubWriteLock(saveIn(third), { locks: mutex(), storage: lateCopyTab(browser).storage, commits, waitMs: 0 }), HELD);
    assert.equal(browser.value, old); assert.deepEqual(commits.value, intent, "intent kept"); assert.equal(commits.log.length, logged);
    assert.deepEqual(C.parseClubLibrary(browser.value).clubs.map(c => c.id), [club.id], "the refused change is not applied");
  }
});
test("LM41d a change made while the intent is being recorded is kept, and the refused change is never applied later in any tab", async () => {
  const { club } = fixture(); const second = { ...club, id: SECOND_ID, name: "둘째 구단" }, third = { ...club, id: THIRD_ID, name: "셋째 구단" };
  const editedClub = { ...third, name: "직접 편집 구단" }, fourth = { ...club, id: "42345678-1234-4234-8234-123456789abc", name: "넷째 구단" };
  const old = lib(club), edited = lib(club, editedClub);
  const editDuringIntent = (browser, tab) => c => { if (Object.hasOwn(c, "next")) { browser.value = edited; tab.catchUp(); } };
  const refusedNeverShown = browser => assert.equal(names(browser.value).includes("둘째 구단"), false, "the refused change is never applied");
  // Recording works: the edit becomes the record — this tab builds on it, a tab without it waits and refuses.
  {
    const browser = { value: old }, tab = lateCopyTab(browser), stale = lateCopyTab(browser), commits = memoryCommits({ raw: old });
    commits.onWrite = editDuringIntent(browser, tab);
    await assert.rejects(C.withClubWriteLock(saveIn(second), { locks: mutex(), storage: tab.storage, commits }), /다른 곳에서 바뀌어 저장하지 않았습니다/);
    commits.onWrite = null;
    assert.equal(browser.value, edited); assert.deepEqual(commits.value, { raw: edited });
    await assert.rejects(C.withClubWriteLock(saveIn(fourth), { locks: mutex(), storage: stale.storage, commits, waitMs: 0 }), /반영되지 않아/);
    assert.equal(browser.value, edited, "a tab whose copy lacks the edit does not overwrite it");
    const saved = await C.withClubWriteLock(saveIn(fourth), { locks: mutex(), storage: tab.storage, commits, waitMs: 0 });
    assert.deepEqual(saved.clubs.map(c => c.name), ["드림팀", "직접 편집 구단", "넷째 구단"]); refusedNeverShown(browser);
  }
  // An edited text that is not a valid library is not recorded; the record goes back to the old text.
  {
    const browser = { value: old }, tab = lateCopyTab(browser), commits = memoryCommits({ raw: old });
    commits.onWrite = c => { if (Object.hasOwn(c, "next")) { browser.value = "broken"; tab.catchUp(); } };
    await assert.rejects(C.withClubWriteLock(saveIn(second), { locks: mutex(), storage: tab.storage, commits }), /다른 곳에서 바뀌어/);
    assert.equal(browser.value, "broken"); assert.deepEqual(commits.value, { raw: old });
  }
  // Recording fails: the intent stays. This tab (shows the edit) waits and refuses; a tab with the old
  // copy and this tab after the list went back to the old text show `raw` next to the intent and are
  // held (LM41d2). No retry writes the record or localStorage, and the refused change never appears.
  for (const retry of ["edited tab", "stale tab", "reverted"]) {
    const browser = { value: old }, tab = lateCopyTab(browser), stale = lateCopyTab(browser), commits = memoryCommits({ raw: old });
    commits.onWrite = editDuringIntent(browser, tab); commits.failWhen = c => !Object.hasOwn(c, "next");
    await assert.rejects(C.withClubWriteLock(saveIn(second), { locks: mutex(), storage: tab.storage, commits }), /이번 변경은 나중에도 적용되지 않습니다/);
    commits.onWrite = null; commits.failWhen = null;
    assert.equal(browser.value, edited); assert.equal(commits.value.raw, old); assert.deepEqual(names(commits.value.next), ["드림팀", "둘째 구단"], "intent left behind");
    const intent = structuredClone(commits.value), logged = commits.log.length;
    if (retry === "edited tab") {
      await assert.rejects(C.withClubWriteLock(saveIn(fourth), { locks: mutex(), storage: tab.storage, commits, waitMs: 0 }), /반영되지 않아/);
      assert.equal(browser.value, edited, "the edit is kept");
    } else if (retry === "stale tab") {
      // The stale tab cannot see the unrecorded edit; with the intent left it holds instead of saving.
      await assert.rejects(C.withClubWriteLock(saveIn(fourth), { locks: mutex(), storage: stale.storage, commits, waitMs: 0 }), HELD);
      assert.equal(browser.value, edited, "the edited list is kept");
      assert.deepEqual(names(browser.value), ["드림팀", "직접 편집 구단"]);
    } else {
      browser.value = old; tab.catchUp();
      await assert.rejects(C.withClubWriteLock(saveIn(fourth), { locks: mutex(), storage: tab.storage, commits, waitMs: 0 }), HELD);
      assert.equal(browser.value, old);
    }
    assert.deepEqual(commits.value, intent, `${retry}: the intent is kept`); assert.equal(commits.log.length, logged, `${retry}: no record write`);
    refusedNeverShown(browser);
  }
});
test("LM41d refusals write nothing: damaged record, no lock API, unreadable record, failing action, other key", async () => {
  const { club } = fixture(); const box = { value: null }, tab = lateCopyTab(box);
  let ran = 0; const action = storage => { ran += 1; return C.saveGuestClub(storage, club); };
  const good = lib(club), future = JSON.stringify({ artifact_type: "guest-clubs", schema_version: 3, clubs: [] });
  // Shape damage and text damage: bad JSON, wrong schema, oversize, empty text — in `raw` or in `next`.
  const damagedRecords = [null, 42, "text", [], {}, { raw: 5 }, { raw: good, next: 5 }, { raw: good, extra: 1 },
    { raw: "broken" }, { raw: "" }, { raw: future }, { raw: " ".repeat(800000) }, { raw: good, next: "broken" }, { raw: null, next: future }];
  for (const damaged of damagedRecords) {
    const shown = { value: damaged?.raw === good ? good : null }, here = lateCopyTab(shown), commits = memoryCommits(damaged);
    const before = shown.value;
    await assert.rejects(C.withClubWriteLock(action, { locks: mutex(), storage: here.storage, commits }), /손상되어 저장하지 않았습니다/, JSON.stringify(damaged)?.slice(0, 80));
    assert.equal(commits.log.length, 0); assert.deepEqual(commits.value, damaged); assert.equal(shown.value, before, "localStorage kept");
  }
  assert.deepEqual(C.parseClubCommit({ raw: good, next: undefined }), { raw: good });
  assert.deepEqual(C.parseClubCommit({ raw: null, next: good }), { raw: null, next: good });
  assert.equal(C.parseClubCommit(undefined), undefined);
  await assert.rejects(C.withClubWriteLock(action, { locks: null, storage: tab.storage, commits: memoryCommits(undefined) }), /지원하지 않습니다/);
  await assert.rejects(C.withClubWriteLock(action, { locks: {}, storage: tab.storage, commits: memoryCommits(undefined) }), /지원하지 않습니다/);
  await assert.rejects(C.withClubWriteLock(action, { locks: mutex(), storage: tab.storage, commits: { read: async () => { throw new Error("idb read"); }, write: async () => undefined } }), /idb read/);
  assert.equal(ran, 0); assert.equal(box.value, null);
  const commits = memoryCommits(undefined);
  await assert.rejects(C.withClubWriteLock(storage => C.deleteGuestClub(storage, club.id), { locks: mutex(), storage: tab.storage, commits }), /이미 삭제/);
  await assert.rejects(C.withClubWriteLock(storage => storage.setItem("other", "x"), { locks: mutex(), storage: tab.storage, commits }), /다른 저장 항목/);
  assert.equal(commits.log.length, 0); assert.equal(box.value, null);
});
test("limits reject huge libraries, invalid ids, control names and malformed role slots", () => {
  const { club } = fixture();
  assert.throws(() => C.parseClubLibrary(" ".repeat(800000)), /너무 큽/);
  for (const patch of [{ id: "not-uuid" }, { name: "\n" }, { name: "a".repeat(41) }, { slots: {} }, { revision: 0 }]) {
    assert.throws(() => C.parseClubLibrary(JSON.stringify({ artifact_type: "guest-clubs", schema_version: 1, clubs: [{ ...club, ...patch }] })));
  }
});

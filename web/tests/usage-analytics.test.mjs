import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { before, after, beforeEach, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "./vite-server.mjs";

// LM22: launch usage-stats adapter. Site code empty = nothing sent; opt-out = nothing sent;
// only pathname, an allowlisted ref and four bare events ever leave the browser.
const webRoot = fileURLToPath(new URL("../", import.meta.url));
const appFile = (name) => fileURLToPath(new URL(`../app/${name}`, import.meta.url));
let vite, ua, settings;
before(async () => {
  vite = await createServer({ root: webRoot, configFile: false, publicDir: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  ua = await vite.ssrLoadModule("/app/usage-analytics.ts");
  settings = await vite.ssrLoadModule("/app/usage-stats-settings.tsx");
});
after(async () => { await vite?.close(); });

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { map, getItem: (k) => map.has(k) ? map.get(k) : null, setItem: (k, v) => { map.set(k, String(v)); }, removeItem: (k) => { map.delete(k); } };
}
const BOARD_HASH = "#draft=QUJDREVGR0hJSktMTU5PUA";
const ROOM_HASH = "#room=eyJyb29tIjoiYWJjIiwic2VhdCI6IkJMVUUifQ";
function page({ pathname = "/pro-meta-intelligence/draft/", search = "", hash = "" } = {}) {
  return { pathname, search, hash, href: `https://example.invalid${pathname}${search}${hash}` };
}
function adapter({ siteCode = "pmi-test", storage = memoryStorage(), location = page(), now = () => new Date(2026, 11, 10, 12) } = {}) {
  const sent = [];
  const analytics = ua.createUsageAnalytics({ siteCode, storage, location, send: (url) => sent.push(url), now });
  return { analytics, sent, storage };
}
const query = (url) => Object.fromEntries(new URL(url).searchParams);
const allEvents = (analytics) => { for (const event of ua.USAGE_EVENTS) analytics.track(event); };

beforeEach(() => {
  // Reset any in-memory opt-out fallback left by a previous test.
  ua.setOptOut(memoryStorage(), false);
});

test("no site code (default) = zero requests and nothing stored", () => {
  for (const siteCode of [null, undefined, "", "   ", "Bad Code!", "https://x.goatcounter.com", "a".repeat(80), 42, NaN, Infinity, {}]) {
    const storage = memoryStorage();
    const sent = [];
    // Built directly: the helper's default site code must not replace `undefined` here.
    const analytics = ua.createUsageAnalytics({ siteCode, storage, location: page({ search: "?ref=yt" }), send: (url) => sent.push(url) });
    analytics.pageview();
    allEvents(analytics);
    assert.equal(analytics.active(), false, String(siteCode));
    assert.deepEqual(sent, [], String(siteCode));
    assert.equal(storage.map.size, 0, "no last-visit date without a site code");
  }
  assert.equal(ua.usageSiteCode(""), null);
  assert.equal(ua.usageSiteCode(undefined), null);
  assert.equal(ua.usageSiteCode(" PMI-Launch "), "pmi-launch");
  assert.equal(ua.usageSiteCode("-bad"), null);
});

test("server rendering: the shared adapter is inert and the settings show the 'not connected' note", () => {
  const shared = ua.usageAnalytics();
  assert.equal(shared.active(), false);
  shared.pageview(); shared.track("draft_completed");
  const html = renderToStaticMarkup(createElement(settings.UsageStatsSettings, { siteCode: null }));
  assert.match(html, /<label><input type="checkbox"\/><span>이용 통계 보내지 않기<\/span><\/label>/);
  assert.ok(html.includes(settings.USAGE_STATS_OFF_NOTE));
  assert.ok(!html.includes(settings.USAGE_STATS_SENT_NOTE));
  assert.equal(renderToStaticMarkup(createElement(settings.UsagePageview)), "");
});

test("opt-out = zero requests (draft behaviour itself is covered by the existing draft tests)", () => {
  const storage = memoryStorage();
  ua.setOptOut(storage, true);
  assert.equal(storage.getItem(ua.OPT_OUT_STORAGE), "1");
  const { analytics, sent } = adapter({ storage });
  analytics.pageview();
  allEvents(analytics);
  assert.deepEqual(sent, []);
  assert.equal(storage.getItem(ua.LAST_VISIT_STORAGE), null);
  // Turning it back on lets later sends through (live check, no reload needed).
  ua.setOptOut(storage, false);
  analytics.track("draft_completed");
  assert.equal(sent.length, 1);
});

test("opting out forgets the stored last visit date", () => {
  const storage = memoryStorage({ [ua.LAST_VISIT_STORAGE]: "2026-12-09" });
  ua.setOptOut(storage, true);
  assert.equal(storage.getItem(ua.LAST_VISIT_STORAGE), null);
});

test("storage that cannot be read fails closed; unwritable storage keeps the choice in memory", () => {
  const broken = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); }, removeItem() { throw new Error("denied"); } };
  const { analytics, sent } = adapter({ storage: broken });
  analytics.pageview(); allEvents(analytics);
  assert.deepEqual(sent, []);
  assert.equal(ua.readOptOut(null), true, "no storage → treated as opted out");
  ua.setOptOut(broken, false);
  assert.equal(ua.readOptOut(broken), false, "explicit choice held in memory");
  ua.setOptOut(broken, true);
  assert.equal(ua.readOptOut(broken), true);
});

test("page view sends pathname only: no search string, no hash, no board/room/team data", () => {
  const location = page({ search: "?team=T1&opponent=GEN&view=FULL&ref=yt", hash: BOARD_HASH });
  const { analytics, sent } = adapter({ location });
  analytics.pageview();
  analytics.pageview();
  assert.equal(sent.length, 1, "one page view per page load");
  const url = new URL(sent[0]);
  assert.equal(url.origin + url.pathname, "https://pmi-test.goatcounter.com/count");
  assert.equal(url.hash, "");
  assert.deepEqual(query(sent[0]), { p: "/pro-meta-intelligence/draft/", r: "yt" });
  for (const leaked of ["team", "opponent", "view", "T1", "GEN", "FULL", "draft=", "#", "QUJD"]) assert.ok(!sent[0].includes(leaked), leaked);
  const room = adapter({ location: page({ hash: ROOM_HASH }) });
  room.analytics.pageview();
  assert.ok(!room.sent[0].includes("room=") && !room.sent[0].includes("eyJ"), "room hash never sent");
});

test("only fixed page paths are sent; names, ids and free strings become /(other)", () => {
  for (const pathname of ["/draft/alice", "/room/abc123", "/pro-meta-intelligence/draft/alice", "/pro-meta-intelligence/team/T1", "/teams/",
    "/alice", "/pro-meta-intelligence/me@example.com", "/draft/%EB%82%B4%20%ED%8C%80", "/draft/a b", "/DRAFT/", "/draftindex.html",
    "/" + "x".repeat(300), "", "draft", "/pro-meta-intelligence", null, 7, NaN]) {
    assert.equal(ua.usagePath(pathname), ua.OTHER_PATH, String(pathname));
  }
  const canonical = [["/", "/"], ["/index.html", "/"], ["/draft", "/draft/"], ["/draft/", "/draft/"],
    ["/pro-meta-intelligence/", "/pro-meta-intelligence/"], ["/pro-meta-intelligence/index.html", "/pro-meta-intelligence/"],
    ["/pro-meta-intelligence/team/", "/pro-meta-intelligence/team/"], ["/pro-meta-intelligence/draft/index.html", "/pro-meta-intelligence/draft/"],
    ["/pro-meta-intelligence/t1/", "/pro-meta-intelligence/t1/"], ["/pro-meta-intelligence/proof", "/pro-meta-intelligence/proof/"]];
  for (const [pathname, expected] of canonical) assert.equal(ua.usagePath(pathname), expected, pathname);
  const { analytics, sent } = adapter({ location: page({ pathname: "/pro-meta-intelligence/draft/alice" }) });
  analytics.pageview();
  assert.deepEqual(query(sent[0]), { p: ua.OTHER_PATH });
});

test("draft_completed: only when the confirmed 20th selection lands on the same 19, never on restore/import", () => {
  const sel = (n, offset = 0) => Array.from({ length: n }, (_, i) => ({ turn: i + 1, side: i % 2 ? "RED" : "BLUE", kind: i < 6 ? "BAN" : "PICK", champion_id: `C${i + offset}` }));
  const nineteen = sel(19);
  // Confirmed on this board → COUNT.
  assert.equal(ua.draftCompletionStep(nineteen, sel(20)), "COUNT");
  // Room: still waiting for the server with the same 19 → KEEP.
  assert.equal(ua.draftCompletionStep(nineteen, sel(19)), "KEEP");
  // No confirmation pending (restore / import / shared link / pick-change backup) → never counted.
  assert.equal(ua.draftCompletionStep(null, sel(20)), "CLEAR");
  // A confirmation was pending but a different finished board was loaded instead → not counted.
  assert.equal(ua.draftCompletionStep(nineteen, sel(20, 100)), "CLEAR");
  const otherSide = sel(20).map((s, i) => i === 3 ? { ...s, side: "BLUE" } : s);
  assert.equal(ua.draftCompletionStep(nineteen, otherSide), "CLEAR");
  // Undo / reset / anything not 19 → 20.
  for (const next of [sel(18), [], sel(21)]) assert.equal(ua.draftCompletionStep(nineteen, next), "CLEAR");
  assert.equal(ua.draftCompletionStep(sel(18), sel(19)), "CLEAR", "only the 20th selection completes");
  assert.equal(ua.draftCompletionStep(nineteen, null), "CLEAR");
});

test("transport: cookie-less, referrer-less fetch only; no usable fetcher → zero calls (no image fallback, no real network)", () => {
  // Any accidental use of the global fetch in this test is counted and never reaches the network.
  const realFetch = globalThis.fetch;
  let globalCalls = 0;
  globalThis.fetch = () => { globalCalls += 1; return Promise.resolve(); };
  try {
    const url = "https://pmi-test.invalid/count?p=%2F";
    const calls = [];
    ua.beacon(url, (target, init) => { calls.push([target, init]); return Promise.resolve(); });
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], url);
    assert.equal(calls[0][1].credentials, "omit");
    assert.equal(calls[0][1].referrerPolicy, "no-referrer");
    assert.equal(calls[0][1].method, "GET");
    for (const missing of [undefined, null, "fetch", {}, 0, NaN]) {
      assert.doesNotThrow(() => ua.beacon(url, missing));
    }
    assert.equal(globalCalls, 0, "a missing fetcher never falls back to the global fetch");
    assert.doesNotThrow(() => ua.beacon(url, () => { throw new Error("blocked"); }));
    assert.doesNotThrow(() => ua.beacon(url, () => Promise.reject(new Error("offline"))));
    assert.equal(globalCalls, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("ref allowlist: yt·ig·tt·inven·etc only, anything else → etc, none → no r", () => {
  const cases = [["?ref=yt", "yt"], ["?ref=IG", "ig"], ["?ref=%20tt%20", "tt"], ["?ref=inven", "inven"], ["?ref=etc", "etc"],
    ["?ref=facebook", "etc"], ["?ref=", "etc"], ["?ref=yt&ref=ig", "yt"], ["?ref=me@example.com", "etc"], ["?ref=" + "y".repeat(5000), "etc"]];
  for (const [search, expected] of cases) {
    assert.equal(ua.usageRef(search), expected, search);
    const { analytics, sent } = adapter({ location: page({ search }) });
    analytics.pageview();
    assert.equal(query(sent[0]).r, expected, search);
    assert.ok(ua.REF_ALLOWLIST.includes(query(sent[0]).r));
  }
  for (const search of ["", "?team=T1", null, 5]) {
    assert.equal(ua.usageRef(search), null);
  }
  const { analytics, sent } = adapter({ location: page({ search: "?team=T1" }) });
  analytics.pageview();
  assert.deepEqual(Object.keys(query(sent[0])), ["p"], "no ref → no referrer at all");
});

test("only the four events, each with no other property", () => {
  const { analytics, sent } = adapter();
  allEvents(analytics);
  for (const junk of ["draft_started", "page_view", "", "draft_completed?team=T1", null]) analytics.track(junk);
  assert.equal(sent.length, 4);
  assert.deepEqual(sent.map(query), ua.USAGE_EVENTS.map((p) => ({ p, e: "true" })));
});

test("repeated presses are capped per page load", () => {
  const { analytics, sent } = adapter();
  for (let i = 0; i < ua.MAX_SENDS_PER_EVENT + 10; i += 1) analytics.track("share_link_created");
  assert.equal(sent.length, ua.MAX_SENDS_PER_EVENT);
});

test("return_7d: once for a revisit 1–7 days later, stored value is only the date", () => {
  const at = (d) => () => new Date(2026, 11, d, 9);
  const storage = memoryStorage();
  // First visit: no return event, date stored.
  let run = adapter({ storage, now: at(1) });
  run.analytics.pageview();
  assert.deepEqual(run.sent.map((u) => query(u).p), ["/pro-meta-intelligence/draft/"]);
  assert.deepEqual([...storage.map.entries()], [[ua.LAST_VISIT_STORAGE, "2026-12-01"]]);
  // Same day, another page load: none.
  run = adapter({ storage, now: at(1) }); run.analytics.pageview();
  assert.ok(!run.sent.some((u) => query(u).p === "return_7d"));
  // 3 days later: exactly one, even with repeated page views in that load and another load the same day.
  run = adapter({ storage, now: at(4) }); run.analytics.pageview(); run.analytics.pageview();
  assert.equal(run.sent.filter((u) => query(u).p === "return_7d").length, 1);
  run = adapter({ storage, now: at(4) }); run.analytics.pageview();
  assert.equal(run.sent.filter((u) => query(u).p === "return_7d").length, 0);
  // 8 days later: outside the window.
  run = adapter({ storage, now: at(12) }); run.analytics.pageview();
  assert.equal(run.sent.filter((u) => query(u).p === "return_7d").length, 0);
  // Exactly 7 days: inside.
  run = adapter({ storage, now: at(19) }); run.analytics.pageview();
  assert.equal(run.sent.filter((u) => query(u).p === "return_7d").length, 1);
  assert.equal(storage.getItem(ua.LAST_VISIT_STORAGE), "2026-12-19");
});

test("return_7d ignores broken or future stored dates and invalid clocks", () => {
  for (const stored of ["garbage", "2026-02-30", "2026-12-11", "2026-12-09T00:00", "", "9".repeat(400)]) {
    const storage = memoryStorage({ [ua.LAST_VISIT_STORAGE]: stored });
    const { analytics, sent } = adapter({ storage, now: () => new Date(2026, 11, 10, 9) });
    analytics.pageview();
    assert.equal(sent.filter((u) => query(u).p === "return_7d").length, 0, stored);
    assert.equal(storage.getItem(ua.LAST_VISIT_STORAGE), "2026-12-10");
  }
  const storage = memoryStorage({ [ua.LAST_VISIT_STORAGE]: "2026-12-09" });
  const { analytics, sent } = adapter({ storage, now: () => new Date(NaN) });
  analytics.pageview();
  assert.equal(sent.length, 1, "page view only");
  assert.equal(storage.getItem(ua.LAST_VISIT_STORAGE), "2026-12-09");
  assert.equal(ua.daysBetween("2026-12-31", "2027-01-01"), 1);
  assert.equal(ua.daysBetween("2026-03-07", "2026-03-09"), 2);
});

test("a throwing transport never breaks the page", () => {
  const analytics = ua.createUsageAnalytics({ siteCode: "pmi-test", storage: memoryStorage(), location: page(), send: () => { throw new Error("offline"); } });
  assert.doesNotThrow(() => { analytics.pageview(); analytics.track("draft_completed"); });
});

test("no script insertion and no fingerprint inputs in the adapter source; hooks are wired", async () => {
  const source = await readFile(appFile("usage-analytics.ts"), "utf8");
  for (const banned of [/createElement\(\s*["']script/, /count\.js/, /new Image\b/, /sendBeacon/, /document\.referrer/, /navigator\.(userAgent|language|platform|hardwareConcurrency)/, /screen\./, /document\.title/, /location\.(hash|href)\b/]) {
    assert.doesNotMatch(source.replace(/^\s*(\*|\/\/).*$/gm, ""), banned, String(banned));
  }
  // The real fetch is passed only by the browser wiring; beacon itself has no default transport.
  assert.match(source, /export function beacon\(url: string, fetcher: unknown\): void/);
  assert.equal((source.match(/typeof fetch === "function" \? fetch : undefined/g) ?? []).length, 1);
  const lab = await readFile(appFile("draft-lab.tsx"), "utf8");
  assert.match(lab, /const step = draftCompletionStep\(finishing\.current, selections\);/);
  assert.match(lab, /if \(step === "COUNT"\) usageAnalytics\(\)\.track\("draft_completed"\)/);
  // Set only in the two confirmation paths (manual/room confirm and the automatic opponent), nowhere else.
  assert.equal((lab.match(/finishing\.current = selections\.length === 19 \? selections : null;/g) ?? []).length, 2);
  assert.equal((lab.match(/finishing\.current = /g) ?? []).length, 3, "two confirmation paths + the effect's clear");
  assert.match(lab, /finishing\.current = selections\.length === 19 \? selections : null;\s*if \(room\.active\) \{ room\.action\("SELECT"/);
  assert.match(lab, /<UsageStatsSettings \/>/);
  assert.match(await readFile(appFile("draft-share-panel.tsx"), "utf8"), /usageAnalytics\(\)\.track\("share_link_created"\)/);
  assert.match(await readFile(appFile("draft-result-panel.tsx"), "utf8"), /usageAnalytics\(\)\.track\("share_link_created"\)/);
  assert.match(await readFile(appFile("experiment-comparison-panel.tsx"), "utf8"), /usageAnalytics\(\)\.track\("scenario_compared"\)/);
  assert.match(await readFile(appFile("radar-dashboard.tsx"), "utf8"), /<UsagePageview \/>/);
});

test("privacy policy slot exists as a placeholder (wording is the owner's decision)", () => {
  const html = renderToStaticMarkup(createElement(settings.UsageStatsSettings, { siteCode: "pmi-test" }));
  assert.match(html, /<details class="privacy-policy"><summary>개인정보 처리방침<\/summary><p data-privacy-policy="placeholder">/);
  assert.ok(html.includes(settings.USAGE_STATS_SENT_NOTE));
  // The note reads the same way as the checkbox: checked = not sent.
  assert.match(settings.USAGE_STATS_SENT_NOTE, /^체크하면 이용 통계를 보내지 않습니다\. 체크하지 않으면 /);
  assert.doesNotMatch(settings.USAGE_STATS_SENT_NOTE, /켜 두면|꺼도/);
});

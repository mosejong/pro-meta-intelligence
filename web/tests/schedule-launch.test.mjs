import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "./vite-server.mjs";

// LM24: official schedule build switch (VITE_SCHEDULE_ENABLED, default off).
const SCHEDULE_ON = process.env.VITE_SCHEDULE_ENABLED?.trim().toLowerCase() === "true";

async function withVite(run) {
  const vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
    publicDir: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try { return await run(vite); } finally { await vite.close(); }
}

test("scheduleEnabled turns on only for the exact text 'true'", async () => {
  await withVite(async (vite) => {
    const { scheduleEnabled, SCHEDULE_ENABLED, SCHEDULE_ENV_NAME } = await vite.ssrLoadModule("/app/schedule-launch.ts");
    assert.equal(SCHEDULE_ENV_NAME, "VITE_SCHEDULE_ENABLED");
    for (const on of ["true", "TRUE", " True ", "true\n"]) assert.equal(scheduleEnabled(on), true, JSON.stringify(on));
    for (const off of [undefined, null, "", " ", "false", "0", "1", "yes", "on", "enabled", "truee", "t rue", "true;", true, 1, Number.NaN,
      Number.POSITIVE_INFINITY, 10 ** 308, {}, [], ["true"], { toString: () => "true" }, "x".repeat(100_000)]) {
      assert.equal(scheduleEnabled(off), false, String(off).slice(0, 40));
    }
    // Pure judgment: no argument never falls back to the environment.
    assert.equal(scheduleEnabled(), false);
    // The module-level switch follows the build environment (unset in the default test run → off).
    assert.equal(SCHEDULE_ENABLED, SCHEDULE_ON);
  });
});

test("DataTrustBar with the schedule switched off has no schedule signal, sentence or source link", async () => {
  await withVite(async (vite) => {
    const { DataTrustBar } = await vite.ssrLoadModule("/app/data-trust-bar.tsx");
    const base = {
      dataCutoff: "2026-08-25T03:00:00Z",
      checkedAt: "2026-08-25T04:00:00Z",
      feedKind: "published",
      scheduleRetrievedAt: "2026-08-20T00:00:00Z",
      scheduleSourceUrl: "https://example.com/schedule",
      collectionStatus: null,
    };
    // Even an old/unavailable schedule state must not leak into the off build.
    for (const scheduleState of ["connecting", "connected", "stale", "unavailable"]) {
      const off = renderToStaticMarkup(createElement(DataTrustBar, { ...base, scheduleState, scheduleEnabled: false }));
      assert.match(off, /class="data-trust-bar no-schedule"/, scheduleState);
      assert.doesNotMatch(off, /일정/, `${scheduleState}: no schedule wording`);
      assert.doesNotMatch(off, /example\.com\/schedule/, `${scheduleState}: no schedule source link`);
      assert.match(off, /분석 데이터/);
      assert.match(off, /자동 보호/);
    }
    // Fresh analysis data alone is enough for the guard when the schedule is off.
    const ready = renderToStaticMarkup(createElement(DataTrustBar, { ...base, scheduleState: "unavailable", scheduleEnabled: false }));
    assert.match(ready, /사용 가능/);
    // Omitting the prop keeps the previous behaviour (schedule shown).
    const shown = renderToStaticMarkup(createElement(DataTrustBar, { ...base, scheduleState: "stale" }));
    assert.match(shown, /공식 일정/);
    assert.match(shown, /일정 보호/);
  });
});

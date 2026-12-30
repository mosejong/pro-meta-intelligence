import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "./vite-server.mjs";

// LM23: creator feature build switch (VITE_CREATOR_ENABLED, default off).
const CREATOR_ON = process.env.VITE_CREATOR_ENABLED?.trim().toLowerCase() === "true";

async function withVite(run) {
  const vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
    publicDir: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try { return await run(vite); } finally { await vite.close(); }
}

test("creatorEnabled turns on only for the exact text 'true'", async () => {
  await withVite(async (vite) => {
    const { creatorEnabled, CREATOR_ENABLED, CREATOR_ENV_NAME } = await vite.ssrLoadModule("/app/creator-launch.ts");
    assert.equal(CREATOR_ENV_NAME, "VITE_CREATOR_ENABLED");
    for (const on of ["true", "TRUE", " True ", "true\n"]) assert.equal(creatorEnabled(on), true, JSON.stringify(on));
    for (const off of [undefined, null, "", " ", "false", "0", "1", "yes", "on", "enabled", "truee", "t rue", "true;", true, 1, Number.NaN,
      Number.POSITIVE_INFINITY, 10 ** 308, {}, [], ["true"], { toString: () => "true" }, "x".repeat(100_000)]) {
      assert.equal(creatorEnabled(off), false, String(off).slice(0, 40));
    }
    // Pure judgment: no argument never falls back to the environment (safe whether the build is on or off).
    assert.equal(creatorEnabled(), false);
    // The module-level switch follows the build environment (unset in the default test run → off).
    assert.equal(CREATOR_ENABLED, CREATOR_ON);
  });
});

test("default build: the bottom menu has no creator entry; switched on it lists the creator page", async () => {
  await withVite(async (vite) => {
    const { AppNavigation } = await vite.ssrLoadModule("/app/app-navigation.tsx");
    const { LocaleProvider } = await vite.ssrLoadModule("/app/locale.tsx");
    for (const space of ["ONBOARDING", "DRAFT", "TEAM", "RADAR", "PROOF", "CREATOR"]) {
      const html = renderToStaticMarkup(createElement(LocaleProvider, { initialLocale: "ko" }, createElement(AppNavigation, { currentSpace: space })));
      const links = [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
      assert.equal(links.some((href) => /creator\/$/.test(href)), CREATOR_ON, `${space}: creator link`);
      assert.equal(html.includes("크리에이터"), CREATOR_ON, `${space}: creator label`);
    }
  });
});

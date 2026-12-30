import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test, { after, before } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "./vite-server.mjs";

// LM30: proof (검증 상태) page build switch (VITE_PROOF_ENABLED, default off).
const PROOF_ON = process.env.VITE_PROOF_ENABLED?.trim().toLowerCase() === "true";

// One Vite server for both tests in this file (avoids a second server start; time saved not measured).
let vite;
before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
    publicDir: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
});
after(async () => { await vite?.close(); });

test("proofEnabled turns on only for the text 'true' (case and surrounding spaces ignored)", async () => {
  const { proofEnabled, PROOF_ENABLED, PROOF_ENV_NAME } = await vite.ssrLoadModule("/app/proof-launch.ts");
  assert.equal(PROOF_ENV_NAME, "VITE_PROOF_ENABLED");
  for (const on of ["true", "TRUE", " True ", "true\n"]) assert.equal(proofEnabled(on), true, JSON.stringify(on));
  for (const off of [undefined, null, "", " ", "false", "0", "1", "-1", "yes", "on", "enabled", "truee", "t rue", "true;", true, 1, -1,
    Number.NaN, Number.POSITIVE_INFINITY, 10 ** 308, {}, [], ["true"], { toString: () => "true" }, "x".repeat(100_000)]) {
    assert.equal(proofEnabled(off), false, String(off).slice(0, 40));
  }
  // Pure judgment: no argument never falls back to the environment (safe whether the build is on or off).
  assert.equal(proofEnabled(), false);
  // The module-level switch follows the build environment (unset in the default test run → off).
  assert.equal(PROOF_ENABLED, PROOF_ON);
});

test("default build: the bottom menu has no proof entry; switched on it lists the proof page", async () => {
  const { AppNavigation } = await vite.ssrLoadModule("/app/app-navigation.tsx");
  const { LocaleProvider } = await vite.ssrLoadModule("/app/locale.tsx");
  const { MESSAGES } = await vite.ssrLoadModule("/app/locale-messages.ts");
  for (const locale of ["ko", "zh-CN"]) {
    for (const space of ["ONBOARDING", "DRAFT", "TEAM", "T1", "RADAR", "PROOF", "CREATOR"]) {
      const html = renderToStaticMarkup(createElement(LocaleProvider, { initialLocale: locale }, createElement(AppNavigation, { currentSpace: space })));
      const links = [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
      assert.equal(links.some((href) => /proof\/$/.test(href)), PROOF_ON, `${locale} ${space}: proof link`);
      assert.equal(html.includes(MESSAGES[locale]["space.PROOF"]), PROOF_ON, `${locale} ${space}: proof label`);
      // The other entries stay: team and radar are always listed.
      for (const kept of ["team/", "radar/"]) assert.ok(links.some((href) => href.endsWith(kept)), `${locale} ${space}: ${kept} kept`);
    }
  }
});

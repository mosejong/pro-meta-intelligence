import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "./vite-server.mjs";

// LM23: Vite exposes VITE_* from the process environment, so this mirrors app/creator-launch.ts.
const CREATOR_ON = process.env.VITE_CREATOR_ENABLED?.trim().toLowerCase() === "true";
// LM30: same for the proof (검증 상태) page (app/proof-launch.ts).
const PROOF_ON = process.env.VITE_PROOF_ENABLED?.trim().toLowerCase() === "true";
const RESOURCES = ["TEAM", "RADAR", ...(CREATOR_ON ? ["CREATOR"] : []), ...(PROOF_ON ? ["PROOF"] : [])];

test("shared header SSR preserves routes, locale, active resources and the main return link", async () => {
  const vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
    publicDir: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try {
    const { WorkspaceHeader } = await vite.ssrLoadModule("/app/workspace-header.tsx");
    const { LocaleProvider } = await vite.ssrLoadModule("/app/locale.tsx");
    const { MESSAGES } = await vite.ssrLoadModule("/app/locale-messages.ts");
    const render = (space, locale = "ko") => renderToStaticMarkup(createElement(LocaleProvider, { initialLocale: locale },
      createElement(WorkspaceHeader, { currentSpace: space }, createElement("button", { type: "button" }, "Refresh report"))));
    for (const space of ["ONBOARDING", "DRAFT", "TEAM", "RADAR", "CREATOR", "PROOF", "T1"]) {
      for (const locale of ["ko", "zh-CN"]) {
        const html = render(space, locale);
        const m = MESSAGES[locale];
        const base = space === "ONBOARDING" ? "https://example.test/nested/" : `https://example.test/nested/${space.toLowerCase()}/`;
        assert.match(html, /class="workspace-header"/);
        assert.ok(html.includes(`aria-label="${m["draft.pagesLabel"]}"`));
        assert.ok(html.includes(`lang="${locale}"`));
        assert.match(html, /<details class="workspace-resources"[^>]*>/);
        assert.doesNotMatch(html, /<details[^>]*\sopen(?:[ =>])/);
        assert.match(html, /<button type="button">Refresh report<\/button>/);
        const main = html.match(/<a class="workspace-primary"[^>]*>([^<]+)<\/a>/)?.[0];
        assert.ok(main?.includes(m["space.DRAFT"]), "clear localized main return link outside details");
        const mainHref = main.match(/href="([^"]+)"/)[1];
        assert.equal(new URL(mainHref, base).pathname, space === "ONBOARDING" ? "/nested/" : "/nested/draft/");
        const rootBase = space === "ONBOARDING" ? "https://example.test/" : `https://example.test/${space.toLowerCase()}/`;
        assert.equal(new URL(mainHref, rootBase).pathname, space === "ONBOARDING" ? "/" : "/draft/");
        assert.equal(main.includes('aria-current="page"'), ["ONBOARDING", "DRAFT"].includes(space));
        const menu = html.match(/<div class="workspace-resource-menu">([\s\S]*?)<\/div>/)[1];
        if (!CREATOR_ON) assert.doesNotMatch(menu, /creator\//, `${space}: creator link hidden while the feature is off`);
        if (!PROOF_ON) {
          assert.doesNotMatch(menu, /proof\//, `${space}: proof link hidden while the page is off`);
          assert.ok(!menu.includes(`>${m["space.PROOF"]}</a>`), `${space}: proof label hidden while the page is off`);
        }
        assert.equal(menu.match(/<a /g)?.length, RESOURCES.length, `${space}: resource link count`);
        for (const resource of RESOURCES) {
          const link = menu.match(new RegExp(`<a href="([^"]+)"([^>]*)>${m[`space.${resource}`]}</a>`));
          assert.ok(link, `${space}: ${resource} is server-rendered`);
          assert.equal(new URL(link[1], base).pathname, `/nested/${resource.toLowerCase()}/`);
          assert.equal(new URL(link[1], rootBase).pathname, `/${resource.toLowerCase()}/`);
          assert.equal(link[2].includes('aria-current="page"'), (space === "T1" ? "TEAM" : space) === resource);
        }
        if (!["ONBOARDING", "DRAFT"].includes(space)) {
          assert.match(html, /data-active="true"/);
          assert.ok(html.match(/<summary>([\s\S]*?)<\/summary>/)[1].includes(m[`space.${space === "T1" ? "TEAM" : space}`]));
        }
        // LM25: same markup in every locale (word mark + short name slot); only the short name text is
        // localized (ko: Korean reading, others: no Hangul).
        assert.ok(html.includes(`<strong>BANPIX</strong><small>${m["draft.brandShortName"]}</small>`), `${locale}: brand short name`);
        if (locale === "ko") {
          assert.match(html, /연구 자료[\s\S]*상대 분석·메타·검증 자료/);
          assert.match(html, /<strong>BANPIX<\/strong><small>밴픽스<\/small>/);
        } else {
          assert.doesNotMatch(html, /[가-힣]/);
          assert.match(html, /<strong>BANPIX<\/strong><small>Banpix<\/small>/);
        }
      }
    }
  } finally { await vite.close(); }
});

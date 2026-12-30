import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "./vite-server.mjs";

// LM25: the Banpix brand comes from one module (app/brand.ts); the retired name must not remain on
// screens, page metadata, the manifest or the favicon. Legal notice wording is checked in legal-notice.test.mjs.
const webRoot = new URL("../", import.meta.url);
const RETIRED = /Pro Meta Intelligence|PRO META|>PM</;

async function withVite(run) {
  const vite = await createServer({ root: fileURLToPath(webRoot), configFile: false,
    publicDir: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try { return await run(vite); } finally { await vite.close(); }
}

/** Regular files under `dir` (relative to web/) with one of `extensions`; symbolic links are not followed. */
function filesUnder(dir, extensions) {
  const found = [];
  const walk = (url) => {
    for (const entry of readdirSync(url, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const child = new URL(entry.isDirectory() ? `${entry.name}/` : entry.name, url);
      if (entry.isDirectory()) walk(child);
      else if (entry.isFile() && extensions.some((ext) => entry.name.endsWith(ext))) found.push(child);
    }
  };
  walk(new URL(dir, webRoot));
  return found;
}

test("LM25: brand constants hold the approved name and slogan", async () => {
  await withVite(async (vite) => {
    const brand = await vite.ssrLoadModule("/app/brand.ts");
    assert.equal(brand.BRAND_NAME, "Banpix");
    assert.equal(brand.BRAND_NAME_KO, "밴픽스");
    assert.equal(brand.BRAND_WORDMARK, "BANPIX");
    assert.equal(brand.BRAND_SLOGAN_KO, "밴픽, 결과까지 미리 본다");
    assert.equal(brand.BRAND_SLOGAN_EN, "Draft it. See it play out.");
    assert.equal(brand.RETIRED_BRAND_NAME, "Pro Meta Intelligence");
    assert.equal(brand.BRAND_INTRO_KO, "Banpix(밴픽스)는 프로 경기 기록으로 밴픽을 다시 짜 보고, 선택마다 결과가 어떻게 달라지는지 비교하는 무료 분석 도구입니다.");
    assert.equal(brand.BRAND_MARK_FILE, "icon-192.png");
    assert.equal("BRAND_TEXT_MARK" in brand, false, "the temporary text mark is gone");
  });
});

test("LM25: short intro sentences are the approved paragraph verbatim and only the verified ones are shown", async () => {
  await withVite(async (vite) => {
    const brand = await vite.ssrLoadModule("/app/brand.ts");
    const s = brand.BRAND_INTRO_SHORT_SENTENCES;
    const decision = readFileSync(new URL("../docs/brand/BANPIX_BRAND_DECISION.md", webRoot), "utf8");
    // The four sentences joined with spaces are exactly the approved quoted paragraph (no rewording).
    assert.ok(decision.includes(`> ${s.HOOK} ${s.LOAD_PRO} ${s.COMPARE} ${s.FREE}`), "matches decision §6 paragraph");
    assert.equal(brand.BRAND_INTRO_SHORT_SHOWN_KO, `${s.COMPARE} ${s.FREE}`);
    assert.ok(!brand.BRAND_INTRO_SHORT_SHOWN_KO.includes(s.LOAD_PRO), "unverified load sentence is not shown");
    // Forbidden expressions of decision §6 do not appear in what is shown.
    assert.doesNotMatch(brand.BRAND_INTRO_SHORT_SHOWN_KO, /예측|확률|공식|제휴/);
  });
});

test("LM25: brandMarkSrc joins the page root and falls back to the site root for empty input", async () => {
  await withVite(async (vite) => {
    const { brandMarkSrc } = await vite.ssrLoadModule("/app/brand.ts");
    assert.equal(brandMarkSrc("./"), "./icon-192.png");
    assert.equal(brandMarkSrc("../"), "../icon-192.png");
    assert.equal(brandMarkSrc("/pro-meta-intelligence"), "/pro-meta-intelligence/icon-192.png");
    for (const empty of [undefined, null, "", "   ", 0, Number.NaN, {}]) {
      assert.equal(brandMarkSrc(empty), "/icon-192.png", String(empty));
    }
  });
});

test("LM25: the brand colour table reuses the existing tokens (no new colours)", () => {
  // BANPIX_BRAND_DECISION.md §3: Ink, Pick Blue, Ban Red, Paper, Signal Lime, app icon background/theme colour.
  const css = readFileSync(new URL("app/globals.css", webRoot), "utf8");
  const root = css.match(/:root\s*\{([^}]*)\}/)?.[1] ?? "";
  for (const [token, value] of [["--ink", "#172b49"], ["--violet", "#245be9"], ["--danger", "#b93851"], ["--paper", "#f4f7fc"]]) {
    assert.match(root, new RegExp(`${token}:\\s*${value};`), token);
  }
  assert.match(css, /#e9ffab/i, "Signal Lime");
  const manifest = JSON.parse(readFileSync(new URL("public/manifest.webmanifest", webRoot), "utf8"));
  assert.equal(manifest.theme_color, "#111214");
  assert.equal(manifest.background_color, "#111214");
});

test("LM25: brandTitle joins a page name and falls back to the bare name for empty input", async () => {
  await withVite(async (vite) => {
    const { brandTitle } = await vite.ssrLoadModule("/app/brand.ts");
    assert.equal(brandTitle("모의 밴픽"), "모의 밴픽 · Banpix");
    assert.equal(brandTitle("  팀 분석  "), "팀 분석 · Banpix");
    for (const empty of [undefined, null, "", "   ", 0, Number.NaN, {}]) {
      assert.equal(brandTitle(empty), "Banpix", String(empty));
    }
  });
});

// Text search only. Published icons are byte copies of docs/brand/banpix_v2 (app-icons.test.mjs,
// pages-build.test.mjs). public/og.png still shows the old name in its picture; it is kept in the repository
// but removed from the publish allowlist (app-icons.test.mjs, pages-build.test.mjs check it is not published).
test("LM25: the retired name is gone from text files (app code, entry pages, manifest)", () => {
  const files = [
    ...filesUnder("app/", [".ts", ".tsx", ".css"]),
    ...filesUnder("static-site/", [".html"]),
    new URL("public/manifest.webmanifest", webRoot),
  ];
  assert.ok(files.length > 20, "scan covers the app");
  const brandModule = new URL("app/brand.ts", webRoot).href;
  for (const file of files) {
    if (file.href === brandModule) continue; // holds RETIRED_BRAND_NAME on purpose
    assert.doesNotMatch(readFileSync(file, "utf8"), RETIRED, fileURLToPath(file));
  }
});

test("LM25: strings that cannot import brand.ts (locale labels, static pages, manifest) match its constants", async () => {
  await withVite(async (vite) => {
    const brand = await vite.ssrLoadModule("/app/brand.ts");
    const { MESSAGES } = await vite.ssrLoadModule("/app/locale-messages.ts");
    assert.equal(brand.BRAND_SITE_TITLE, `${brand.BRAND_NAME} · ${brand.BRAND_SLOGAN_KO}`);
    assert.equal(MESSAGES.ko["draft.brandLabel"], `${brand.BRAND_NAME} 홈`);
    assert.equal(MESSAGES["zh-CN"]["draft.brandLabel"], `${brand.BRAND_NAME} 首页`);
    assert.equal(MESSAGES.ko["draft.brandShortName"], brand.BRAND_NAME_KO);
    assert.equal(MESSAGES["zh-CN"]["draft.brandShortName"], brand.BRAND_NAME, "no approved Chinese name: Latin name");
    const manifest = JSON.parse(readFileSync(new URL("public/manifest.webmanifest", webRoot), "utf8"));
    assert.equal(manifest.name, brand.BRAND_SITE_TITLE);
    assert.equal(manifest.short_name, brand.BRAND_NAME);
    assert.equal(manifest.description, brand.BRAND_INTRO_KO);
    const home = readFileSync(new URL("static-site/index.html", webRoot), "utf8");
    for (const name of ['name="description"', 'property="og:description"', 'name="twitter:description"']) {
      const content = home.match(new RegExp(`${name}\\s+content="([^"]+)"`))?.[1];
      assert.equal(content, brand.BRAND_INTRO_KO, `static home ${name}`);
    }
    assert.ok(home.includes(`<title>${brand.BRAND_SITE_TITLE}</title>`), "static home title");
    assert.ok(home.includes(`property="og:title" content="${brand.BRAND_SITE_TITLE}"`), "static home og:title");
    assert.ok(home.includes(`name="twitter:title" content="${brand.BRAND_SITE_TITLE}"`), "static home twitter:title");
  });
});

test("LM25: each static entry page uses the same page title for <title>, og:title and twitter:title", () => {
  // og:title is required on every entry page. twitter:title is absent only on these two pages (as before LM25).
  const noTwitterCard = new Set(["static-site/draft/index.html", "static-site/proof/index.html"]);
  const pages = filesUnder("static-site/", [".html"]).filter((file) => file.href.endsWith("index.html"));
  assert.ok(pages.length >= 7, "seven entry pages");
  for (const file of pages) {
    const relative = file.href.slice(webRoot.href.length);
    const html = readFileSync(file, "utf8");
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
    assert.ok(title?.includes("Banpix"), relative);
    const og = html.match(/property="og:title"\s+content="([^"]+)"/)?.[1];
    assert.equal(og, title, `${relative} og:title`);
    const twitter = html.match(/name="twitter:title"\s+content="([^"]+)"/)?.[1];
    if (noTwitterCard.has(relative)) assert.equal(twitter, undefined, `${relative} has no twitter:title`);
    else assert.equal(twitter, title, `${relative} twitter:title`);
  }
});

test("LM25: manifest name and short name use the brand", () => {
  const manifest = JSON.parse(readFileSync(new URL("public/manifest.webmanifest", webRoot), "utf8"));
  assert.equal(manifest.name, "Banpix · 밴픽, 결과까지 미리 본다");
  assert.equal(manifest.short_name, "Banpix");
  // The deployed path is a deployment identifier (LM10), not renamed here.
  assert.equal(manifest.start_url, "/pro-meta-intelligence/");
});

// ProductHome is not mounted by the current routes (the home renders DraftLab); this checks the component's own
// markup only. The real home footer is checked in rendered-html.test.mjs (LM25 test).
test("LM25: the home header shows the slot mark image, word mark, Korean name and both slogans", async () => {
  await withVite(async (vite) => {
    const { ProductHome } = await vite.ssrLoadModule("/app/product-home.tsx");
    const html = renderToStaticMarkup(createElement(ProductHome, {
      currentSpace: "ONBOARDING", patchId: "16.16", teamCount: 0, reviewCount: 0,
      fixtureTitle: "일정 없음", fixtureDetail: "", feedLabel: "DEMO", feedKind: "demo",
      dataCutoff: "2026-12-01T00:00:00Z", checkedAt: null, scheduleRetrievedAt: null, scheduleState: "unavailable",
      scheduleSourceUrl: null, collectionStatus: null, aiValidation: null, t1Focus: null, metaFocus: null,
    })).replaceAll("<!-- -->", "");
    assert.match(html, /aria-label="Banpix 홈"/);
    assert.match(html, /<strong>BANPIX<\/strong><small>밴픽스<\/small>/);
    assert.match(html, /<span class="brand-mark brand-logo-mark" aria-hidden="true"><img src="\.\/icon-192\.png" alt=""/);
    assert.match(html, /BANPIX · 밴픽, 결과까지 미리 본다 · <span lang="en">Draft it\. See it play out\.<\/span>/);
    assert.doesNotMatch(html, RETIRED);
    // Notices keep their wording; only the name slot reads Banpix.
    assert.match(html, /Banpix isn&#x27;t endorsed by Riot Games/);
    assert.match(html, /경기 자료: Oracle&#x27;s Elixir/);
  });
});

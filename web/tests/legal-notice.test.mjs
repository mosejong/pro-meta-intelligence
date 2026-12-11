import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

// LM26: the bottom legal notice comes from one module (app/legal-notice.tsx) on all three screens.
const webRoot = new URL("../", import.meta.url);

// Original templates typed out here on purpose, verbatim from Business-HQ IP_TERMS_REVIEW_2026-12-10.md 3-1
// (copy supplied by the operations session, 2026-12-10). Only the bracketed name slot is filled below.
// LM25: the slot now carries the approved brand name (Banpix); the template wording is unchanged.
const PRODUCT_NAME = "Banpix";
const TEMPLATE_RIOT_NOTICE = "[Your product] isn't endorsed by Riot Games and doesn't reflect the views or opinions of"
  + " Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all"
  + " associated properties are trademarks or registered trademarks of Riot Games, Inc.";
const TEMPLATE_FAN_CONTENT_EN = "[The title of your Project] was created under Riot Games' \"Legal Jibber Jabber\" policy using"
  + " assets owned by Riot Games. Riot Games does not endorse or sponsor this project.";
const TEMPLATE_FAN_CONTENT_KO = "[본인 프로젝트의 이름]은 라이엇 게임즈의 “지식재산 이용 정책”에 따라 라이엇 게임즈 소유의 자산을"
  + " 이용하여 제작되었습니다. 라이엇 게임즈는 이 프로젝트를 지지하거나 후원하지 않습니다.";
const fill = (template) => template.replace(/^\[[^\]]+\]/, PRODUCT_NAME);
const ORIGINAL_RIOT_NOTICE = fill(TEMPLATE_RIOT_NOTICE);
const ORIGINAL_FAN_CONTENT_EN = fill(TEMPLATE_FAN_CONTENT_EN);
const ORIGINAL_FAN_CONTENT_NOTICE = fill(TEMPLATE_FAN_CONTENT_KO);
const SOURCE_LINE = "경기 자료: Oracle's Elixir";

/** React's server escaping for text nodes. */
function escapeHtml(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;").replaceAll("'", "&#x27;");
}

async function withVite(run) {
  const vite = await createServer({ root: fileURLToPath(webRoot), configFile: false,
    publicDir: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try { return await run(vite); } finally { await vite.close(); }
}

test("LM26: notice constants match the original wording, with one product name slot", async () => {
  await withVite(async (vite) => {
    const notice = await vite.ssrLoadModule("/app/legal-notice.tsx");
    assert.equal(notice.LEGAL_PRODUCT_NAME, "Banpix");
    assert.equal(notice.RIOT_NON_AFFILIATION_NOTICE, ORIGINAL_RIOT_NOTICE);
    assert.doesNotMatch(notice.RIOT_NON_AFFILIATION_NOTICE, /League of Legends properties/);
    assert.equal(notice.FAN_CONTENT_NOTICE, ORIGINAL_FAN_CONTENT_NOTICE);
    assert.equal(notice.FAN_CONTENT_NOTICE_EN, ORIGINAL_FAN_CONTENT_EN);
    assert.equal(notice.MATCH_DATA_SOURCE_NOTE, SOURCE_LINE);
    assert.deepEqual([...notice.LEGAL_NOTICE_LINES], [
      `${notice.IMAGE_SOURCE_NOTE} ${ORIGINAL_RIOT_NOTICE}`, ORIGINAL_FAN_CONTENT_NOTICE, SOURCE_LINE,
    ]);
    // The product name appears only through the slot (LM25 changes it in one place).
    for (const line of [notice.RIOT_NON_AFFILIATION_NOTICE, notice.FAN_CONTENT_NOTICE_EN, notice.FAN_CONTENT_NOTICE]) {
      assert.ok(line.startsWith(notice.LEGAL_PRODUCT_NAME), line.slice(0, 40));
      assert.equal(line.split(notice.LEGAL_PRODUCT_NAME).length - 1, 1, line.slice(0, 40));
    }
  });
});

test("LM26: the shared notice renders every line, including fan content notice and data source", async () => {
  await withVite(async (vite) => {
    const notice = await vite.ssrLoadModule("/app/legal-notice.tsx");
    const block = renderToStaticMarkup(createElement(notice.RiotLegalNotice));
    assert.match(block, /^<section class="legal-notice" aria-label="Riot Games 비제휴 고지">/);
    const lines = renderToStaticMarkup(createElement(notice.LegalNoticeLines));
    assert.equal(lines, notice.LEGAL_NOTICE_LINES.map((line) => `<p>${escapeHtml(line)}</p>`).join(""));
    for (const html of [block, lines]) {
      assert.ok(html.includes(escapeHtml(ORIGINAL_RIOT_NOTICE)), "Riot notice");
      assert.ok(html.includes(escapeHtml(ORIGINAL_FAN_CONTENT_NOTICE)), "fan content notice");
      assert.ok(html.includes(escapeHtml(SOURCE_LINE)), "data source");
    }
  });
});

test("LM26: the home component (ProductHome) renders the shared notice block exactly", async () => {
  await withVite(async (vite) => {
    const notice = await vite.ssrLoadModule("/app/legal-notice.tsx");
    const { ProductHome } = await vite.ssrLoadModule("/app/product-home.tsx");
    const html = renderToStaticMarkup(createElement(ProductHome, {
      currentSpace: "ONBOARDING", patchId: "16.16", teamCount: 0, reviewCount: 0,
      fixtureTitle: "일정 없음", fixtureDetail: "", feedLabel: "DEMO", feedKind: "demo",
      dataCutoff: "2026-12-01T00:00:00Z", checkedAt: null, scheduleRetrievedAt: null, scheduleState: "unavailable",
      scheduleSourceUrl: null, collectionStatus: null, aiValidation: null, t1Focus: null, metaFocus: null,
    })).replaceAll("<!-- -->", "");
    const block = renderToStaticMarkup(createElement(notice.RiotLegalNotice));
    assert.ok(html.includes(block), "home shows the shared notice block");
    assert.equal(html.split('class="legal-notice"').length - 1, 1, "one notice block on the home");
    assert.doesNotMatch(html, /League of Legends properties/);
  });
});

test("LM26: Korean screens show Riot's official Korean fan content notice, not the English one", async () => {
  await withVite(async (vite) => {
    const notice = await vite.ssrLoadModule("/app/legal-notice.tsx");
    assert.ok(notice.LEGAL_NOTICE_LINES.includes(ORIGINAL_FAN_CONTENT_NOTICE), "official Korean wording shown");
    assert.ok(!notice.LEGAL_NOTICE_LINES.includes(notice.FAN_CONTENT_NOTICE_EN), "English original not shown");
    // Curly quotes stay as in the original (no straight-quote substitution).
    assert.match(notice.FAN_CONTENT_NOTICE, /“지식재산 이용 정책”/);
    assert.doesNotMatch(notice.FAN_CONTENT_NOTICE, /"/);
  });
});

test("LM26: home, analysis and draft screens take the notice from the shared module only", async () => {
  const uses = {
    "product-home.tsx": /<RiotLegalNotice \/>/,
    "radar-dashboard.tsx": /<RiotLegalNotice \/>/,
    "draft-lab.tsx": /<LegalNoticeLines \/>/,
  };
  for (const [file, use] of Object.entries(uses)) {
    const source = await readFile(new URL(`app/${file}`, webRoot), "utf8");
    assert.match(source, /import \{ (?:RiotLegalNotice|LegalNoticeLines) \} from "\.\/legal-notice";/, file);
    assert.match(source, use, file);
    // No inline copy left that could drift from the constants.
    assert.doesNotMatch(source, /endorsed by Riot Games|League of Legends properties|Legal Jibber Jabber|지식재산 이용 정책|Oracle(?:'|&apos;)s Elixir/, file);
    assert.doesNotMatch(source, /function RiotLegalNotice/, file);
  }
});

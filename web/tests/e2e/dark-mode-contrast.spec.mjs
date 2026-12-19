import { expect, test } from "@playwright/test";
import { AA_BODY_TEXT, VERDICT, compareViewVerdicts, relativeLuminance } from "../color-contrast.mjs";
import { REGIONS, attachCapture, checkRegion, markdownList } from "./dark-contrast-sampler.mjs";
import { enterDraftWorkspace, showPanel } from "./studio-panels.mjs";

// LM36b: the four LM36 dark-mode regions on PC and mobile, judged on colours the browser computed
// (getComputedStyle):
//   - every visible text (and form value / placeholder / selected option) in a region gets 4.5:1
//     (AA_BODY_TEXT, the same criterion as LM36a, for every text size); CSS opacity fades whole groups
//     (background and text) through paintTextOnChain;
//   - text whose background cannot be computed (a picture, gradient or painting ::before/::after under any
//     line of it — any partial overlap, LM36c —, another element's background overlapping it, filters/blend
//     modes, …) is 'unmeasurable': it never counts as a pass and is listed in lm36b-unmeasurable-list.{json,md}
//     for the 대표 to check by eye; a capture that failed is listed as failed, not as a file;
//   - LM36d: a computed ratio counts only when the screen agrees with the computed background: the text of that
//     element alone is hidden and its line boxes are captured; one pixel more than 1 per channel off →
//     'background-not-uniform', a capture that fails → 'background-capture-failed' (both unmeasurable). The
//     ratio itself is still computed from the colours, never from capture pixels; the LM36c ::before/::after
//     extent geometry is gone;
//   - the same region must get the same verdict on PC and mobile, and every item both views have must too.
// The sampler and its guarantees/limits are in dark-contrast-sampler.mjs; its regressions are in
// dark-mode-contrast-sampler.spec.mjs. Started from build/ref/lm36-p1 (LM36 partial work); its stored capture
// medians are not used. Moved into place from build/ref/lm36b-p1 by LM36c and from build/ref/lm36c-p1 by LM36d.
const root = "/pro-meta-intelligence/";
const VIEWS = [
  { name: "pc", viewport: { width: 1440, height: 1000 }, isMobile: false, hasTouch: false },
  { name: "mobile", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
];
const DRAFT_LAB_CHUNK = /\/assets\/draft-lab-[^/]*\.js(?:\?.*)?$/;

test.describe("LM36b dark-mode contrast on PC and mobile", () => {
  test("the four LM36 regions meet 4.5:1 on computed colours with the same verdict on PC and mobile", async ({ browser }, testInfo) => {
    // The test opens both viewports itself; run it once instead of once per project.
    test.skip(testInfo.project.name !== "desktop", "PC·모바일을 한 실행에서 함께 비교한다");
    const baseURL = testInfo.project.use.baseURL;
    const capture = attachCapture(testInfo);
    const views = {};
    const shells = {};
    // checkRegion pushes every judged entry here before it takes any capture.
    const unmeasurable = [];
    try {
      for (const view of VIEWS) {
        const context = await browser.newContext({ baseURL, viewport: view.viewport, isMobile: view.isMobile, hasTouch: view.hasTouch });
        const page = await context.newPage();
        const sink = { regions: (views[view.name] = {}), unmeasurable };
        const run = async (id) => {
          const result = await checkRegion(page, { view, id, sink, capture });
          expect(result.report.found, `${view.name} ${id}: region ${REGIONS[id].scope} not found`).toBeGreaterThan(0);
          return result;
        };
        let release = () => {};
        try {
          // 1. First load: hold the lazy studio chunk so the real Suspense fallback stays on screen.
          const gate = new Promise((resolve) => { release = resolve; });
          let held = false;
          await page.route(DRAFT_LAB_CHUNK, async (route) => { held = true; await gate; await route.continue(); });
          await page.goto(root, { waitUntil: "domcontentloaded" });
          await expect.poll(() => held, { timeout: 30_000, message: `${view.name}: draft-lab chunk request not seen` }).toBe(true);
          await expect(page.locator("main.draft-lab-loading")).toBeVisible();
          await run("first-loading");
          release();
          await page.unroute(DRAFT_LAB_CHUNK);

          // 2. Below the home intro: the footer under the setup step and the page shell around <main>.
          await expect(page.locator(".draft-flow-setup")).toBeVisible({ timeout: 45_000 });
          shells[view.name] = (await run("home-below-intro")).shell;

          // 3–4. The '상세 분석' bar and the '검증 경계' footer, both in the DETAILS panel.
          await enterDraftWorkspace(page);
          await showPanel(page, "DETAILS");
          await run("details-nav");
          await run("boundary");
        } finally {
          release();
          await context.close();
        }
      }
    } finally {
      // Written even when a step above failed. It holds every entry judged so far (pushed before any capture);
      // regions never reached are absent and the region check below fails for them.
      const list = { criterion: AA_BODY_TEXT, count: unmeasurable.length, entries: unmeasurable };
      await testInfo.attach("lm36b-unmeasurable-list.json", { body: JSON.stringify(list, null, 2), contentType: "application/json" });
      await testInfo.attach("lm36b-unmeasurable-list.md", { body: markdownList(unmeasurable), contentType: "text/markdown" });
      await testInfo.attach("lm36b-contrast-report.json", { body: JSON.stringify({ criterion: AA_BODY_TEXT, views, shells }, null, 2), contentType: "application/json" });
    }

    // Every region was judged in both views.
    for (const view of VIEWS) expect(Object.keys(views[view.name]).sort(), `${view.name}: regions`).toEqual(Object.keys(REGIONS).sort());
    // The page shell around <main> (the white area under the home intro in LM36) is dark in both views.
    for (const view of VIEWS) {
      for (const part of ["page", "body"]) {
        const value = relativeLuminance(shells[view.name]?.[part]);
        expect(value !== null && value < 0.05, `${view.name}: ${part} ${shells[view.name]?.[part]} is not dark`).toBe(true);
      }
    }
    // No measured text below 4.5:1 (unmeasurable is listed above, not counted as a pass).
    const failing = VIEWS.flatMap((view) => Object.entries(views[view.name]).flatMap(([id, region]) => region.items
      .filter((item) => item.verdict === VERDICT.FAIL)
      .map((item) => `${view.name} ${id} ${item.key} ${item.fg} → ${item.ratio.toFixed(2)}`)));
    expect(failing, `text below ${AA_BODY_TEXT}:1`).toEqual([]);
    // Same region verdicts and same item verdicts on PC and mobile.
    expect(compareViewVerdicts(views.pc, views.mobile), "PC and mobile verdicts differ").toEqual([]);
  });
});

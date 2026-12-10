import { test, expect } from "@playwright/test";

// LM23: `npm run test:e2e` builds the Pages site with the same environment, so this mirrors
// app/creator-launch.ts. Default (unset) = creator feature off.
const CREATOR_ON = process.env.VITE_CREATOR_ENABLED?.trim().toLowerCase() === "true";
const root = "/pro-meta-intelligence/";
const SPLASH = /\/cdn\/img\/champion\/splash\//;

test.skip(CREATOR_ON, "LM23: creator feature is on in this build (VITE_CREATOR_ENABLED=true)");

// Count canvas image encoding (the creator PNG export uses canvas toBlob/toDataURL) on every page.
async function watchPage(page) {
  const splash = [];
  // Never let a splash request leave the browser; record it instead.
  await page.route(SPLASH, (route) => { splash.push(route.request().url()); return route.abort(); });
  page.on("request", (request) => { if (SPLASH.test(request.url()) && !splash.includes(request.url())) splash.push(request.url()); });
  await page.addInitScript(() => {
    window.__lm23CanvasEncodes = 0;
    const proto = HTMLCanvasElement.prototype;
    for (const name of ["toBlob", "toDataURL"]) {
      const original = proto[name];
      proto[name] = function (...args) { window.__lm23CanvasEncodes += 1; return original.apply(this, args); };
    }
    if (typeof OffscreenCanvas !== "undefined" && OffscreenCanvas.prototype.convertToBlob) {
      const original = OffscreenCanvas.prototype.convertToBlob;
      OffscreenCanvas.prototype.convertToBlob = function (...args) { window.__lm23CanvasEncodes += 1; return original.apply(this, args); };
    }
  });
  return splash;
}

async function settle(page) {
  await page.waitForLoadState("load");
  // Feed requests may keep the network busy; a bounded wait is enough to let lazy panels render.
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
}

test("default build: no creator link, lab, splash request or PNG encoding on any page", async ({ page }) => {
  const splash = await watchPage(page);
  for (const path of ["", "draft/", "team/", "t1/", "radar/", "proof/", "creator/"]) {
    await page.goto(`${root}${path}`);
    await settle(page);
    // ① no link to the creator page anywhere in the DOM (menus included, open or closed).
    await expect(page.locator('a[href$="/creator/"], a[href="./creator/"], a[href="../creator/"]'), path).toHaveCount(0);
    await expect(page.locator('a[href="#creator-export"]'), path).toHaveCount(0);
    // ③ the creator lab and its PNG export are not rendered.
    await expect(page.locator(".creator-export, #creator-export"), path).toHaveCount(0);
    await expect(page.getByRole("button", { name: "PNG 저장" }), path).toHaveCount(0);
    expect(await page.evaluate(() => window.__lm23CanvasEncodes), `${path}: canvas PNG encodes`).toBe(0);
  }
  expect(splash, "splash image requests").toEqual([]);
});

test("default build: /creator/ shows the '준비 중' notice and keeps the Riot notice", async ({ page }) => {
  const splash = await watchPage(page);
  await page.goto(`${root}creator/`);
  await settle(page);
  await expect(page.getByRole("heading", { name: "크리에이터 기능은 준비 중입니다", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /모의 밴픽으로 가기/ })).toHaveAttribute("href", "../draft/");
  await expect(page.getByLabel("Riot Games 비제휴 고지")).toContainText("isn't endorsed by Riot Games");
  await expect(page.getByText("CREATOR STUDIO", { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => window.__lm23CanvasEncodes)).toBe(0);
  expect(splash).toEqual([]);
});

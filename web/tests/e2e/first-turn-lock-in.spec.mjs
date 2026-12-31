import { test, expect } from "@playwright/test";
import { enterDraftWorkspace } from "./studio-panels.mjs";
import { AA_BODY_TEXT, contrastRatio, effectiveBackground, relativeLuminance } from "../color-contrast.mjs";

// LM49 ①: on the first turn, staging a champion from the full list leaves both 취소 and 밴 확정 on screen without
// scrolling, and the pressed card stays under the pointer. ② the two "feature off" pages have a dark legal notice.
const root = "/pro-meta-intelligence/";
const CREATOR_ON = process.env.VITE_CREATOR_ENABLED?.trim().toLowerCase() === "true";
const PROOF_ON = process.env.VITE_PROOF_ENABLED?.trim().toLowerCase() === "true";
const VIEWS = [
  { width: 1366, height: 768, project: "desktop" },
  { width: 1440, height: 900, project: "desktop" },
  { width: 390, height: 844, project: "mobile-width" },
];
const progress = (page) => page.locator(".draft-turn-progress");
const cards = (page) => page.locator(".draft-picker-grid button");
const lockIn = (page) => page.locator(".draft-lock-in");
const cancel = (page) => lockIn(page).locator(".draft-cancel-stage");
const confirm = (page) => lockIn(page).getByRole("button", { name: /^(밴|픽) 확정$/ });

/** The page uses smooth scrolling: wait until scrollY reads the same twice, 150ms apart. */
const settled = (page) => expect.poll(() => page.evaluate(() => new Promise((resolve) => {
  const first = window.scrollY;
  setTimeout(() => resolve(window.scrollY === first), 150);
}))).toBe(true);

const place = (card) => card.evaluate((el) => {
  const { x, y, width, height } = el.getBoundingClientRect();
  return { x, y, width, height, scrollY: window.scrollY, listScroll: el.closest(".draft-picker-grid").scrollTop };
});

/** Fully inside the screen, above the fixed bottom navigation, and nothing painted over its centre or corners. */
const shown = (button) => button.evaluate((el) => {
  const box = el.getBoundingClientRect();
  const nav = document.querySelector("nav.app-bottom-navigation");
  const navBox = nav && getComputedStyle(nav).display !== "none" ? nav.getBoundingClientRect() : null;
  const floor = navBox && navBox.height > 0 ? navBox.top : window.innerHeight;
  const points = [[box.left + box.width / 2, box.top + box.height / 2], [box.left + 6, box.top + 6], [box.right - 6, box.bottom - 6]];
  return {
    inside: box.width > 0 && box.height > 0 && box.top >= 0 && box.left >= 0 && box.right <= window.innerWidth && box.bottom <= floor,
    uncovered: points.every(([x, y]) => el.contains(document.elementFromPoint(x, y))),
  };
});

async function openFirstTurn(page, view) {
  await page.setViewportSize({ width: view.width, height: view.height });
  await page.goto(root);
  await enterDraftWorkspace(page);
  await expect(progress(page)).toHaveAttribute("value", "0");
  await expect(cards(page).first()).toBeEnabled();
  await settled(page);
}

for (const view of VIEWS) {
  test(`첫 차례 ${view.width}×${view.height}: 카드를 누르면 취소·확정이 바로 보이고 카드는 그 자리에 있다`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== view.project, `runs in the ${view.project} project`);
    await openFirstTurn(page, view);
    const card = cards(page).first();
    // Brings the card on screen first, as a user would, so the real click below does not scroll.
    await card.click({ trial: true });
    await settled(page);
    const before = await place(card);
    await card.click();
    await expect(card).toHaveAttribute("aria-pressed", "true");
    await expect(cancel(page)).toBeVisible();
    await expect(confirm(page)).toBeEnabled();
    await settled(page);

    const after = await place(card);
    for (const key of Object.keys(before)) expect(Math.abs(after[key] - before[key]), key).toBeLessThanOrEqual(0.5);
    expect(await shown(cancel(page)), "취소").toEqual({ inside: true, uncovered: true });
    expect(await shown(confirm(page)), "확정").toEqual({ inside: true, uncovered: true });

    // Staging neither confirms nor moves focus into the confirm row.
    await expect(progress(page)).toHaveAttribute("value", "0");
    expect(await lockIn(page).evaluate((el) => el.contains(document.activeElement))).toBe(false);

    // At the end of the page the row is back in its own place, clear of the legal notice and the navigation.
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
    await settled(page);
    const gap = await page.evaluate(() => document.querySelector("footer.studio-preview-footer").getBoundingClientRect().top
      - document.querySelector(".draft-lock-in").getBoundingClientRect().bottom);
    expect(gap).toBeGreaterThanOrEqual(0);

    await cancel(page).click();
    await expect(cancel(page)).toHaveCount(0);
    await expect(confirm(page)).toBeDisabled();
    await expect(progress(page)).toHaveAttribute("value", "0");

    // Staging again and confirming still takes exactly one explicit click.
    await card.click();
    await confirm(page).click();
    await expect(progress(page)).toHaveAttribute("value", "1");
  });
}

test("관측 목록에서 올리면 확정 줄은 고정되지 않고 기존처럼 화면 안으로 옮겨진다", async ({ page }) => {
  await page.goto(root);
  await enterDraftWorkspace(page);
  await page.getByRole("checkbox", { name: "내 배정 선수의 관측 목록 보기", exact: true }).check();
  const panel = page.getByRole("region", { name: "내 배정 선수의 관측 목록", exact: true });
  const usable = panel.locator(".draft-pool-candidates button:not(:disabled)");
  for (const role of ["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"]) {
    await panel.getByLabel("관측 목록 슬롯", { exact: true }).selectOption(role);
    if (await usable.count()) break;
  }
  await usable.first().click();
  await expect(cancel(page)).toBeVisible();
  await expect(lockIn(page)).toHaveCSS("position", "static");
  await expect(confirm(page)).toBeInViewport({ ratio: 1 });
  await expect(progress(page)).toHaveAttribute("value", "0");
  // Choosing from the full list afterwards pins the row again.
  await cards(page).first().click();
  await expect(lockIn(page)).toHaveCSS("position", "sticky");
});

const noticeColors = (page) => page.getByLabel("Riot Games 비제휴 고지").evaluate((notice) => [...notice.querySelectorAll("p")].map((line) => {
  const stack = [];
  for (let el = line; el; el = el.parentElement) stack.push(getComputedStyle(el).backgroundColor);
  return { color: getComputedStyle(line).color, stack };
}));

for (const { path, on } of [{ path: "creator/", on: CREATOR_ON }, { path: "proof/", on: PROOF_ON }]) {
  test(`/${path} 준비 중 안내의 하단 고지는 어두운 바탕에 4.5:1 이상이다`, async ({ page }) => {
    test.skip(on, "the feature is on in this build, so the notice page is not rendered");
    await page.goto(`${root}${path}`);
    await expect(page.getByLabel("Riot Games 비제휴 고지")).toBeVisible();
    const lines = await noticeColors(page);
    expect(lines.length).toBeGreaterThan(0);
    for (const { color, stack } of lines) {
      const background = effectiveBackground(stack);
      expect(background, stack.join(" / ")).not.toBeNull();
      expect(contrastRatio(color, background)).toBeGreaterThanOrEqual(AA_BODY_TEXT);
      expect(relativeLuminance(background)).toBeLessThan(0.05); // the violet #4f45d6 is about 0.10
    }
  });
}

test("다른 화면의 하단 고지 색은 그대로다", async ({ page }) => {
  await page.goto(`${root}team/`);
  await expect(page.locator(".legal-notice")).toHaveCSS("background-color", "rgb(79, 69, 214)");
});

import { test, expect } from "@playwright/test";
import { enterDraftForReview } from "./enter-draft-review.mjs";
import { captureDir, saveCapture } from "./capture-dir.mjs";

const root = "/pro-meta-intelligence/";
const solo = page => page.getByRole("region", { name: "혼자 밴픽 연습", exact: true });
const review = page => page.locator(".solo-history");
const progress = page => page.locator(".draft-turn-progress");

async function sidecar(page, mutate = false) {
  return page.evaluate(mutate => new Promise((resolve, reject) => {
    const open = indexedDB.open("pro-meta-draft", 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("sessions", mutate ? "readwrite" : "readonly");
      const store = tx.objectStore("sessions");
      let value = null;
      if (mutate) store.put('{"corrupt":true}', "current-solo-review");
      else {
        const request = store.get("current-solo-review");
        request.onsuccess = () => { value = request.result ?? null; };
      }
      tx.oncomplete = () => { db.close(); resolve(value); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }), mutate);
}

async function start(page, side) {
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", {
    configurable: true, value: { writeText: async () => { throw new Error("denied"); } },
  }));
  await page.goto(root);
  await enterDraftForReview(page);
  await solo(page).getByLabel("내 진영", { exact: true }).selectOption(side);
  await solo(page).getByRole("checkbox", { name: "상대 자동 밴픽", exact: true }).check();
  if (side === "RED") await expect(progress(page)).toHaveAttribute("value", "1");
  for (const expected of side === "BLUE" ? [2, 4] : [3, 5]) {
    await page.locator(".draft-picker-grid button:not(:disabled)").first().click();
    await page.locator(".draft-lock-in").getByRole("button", { name: /^(밴|픽) 확정$/ }).click();
    await expect(progress(page)).toHaveAttribute("value", String(expected));
  }
  const turns = side === "BLUE" ? [2, 4] : [1, 3, 5];
  await expect.poll(async () => {
    const saved = await sidecar(page);
    return typeof saved === "string" ? JSON.parse(saved).records.map(r => r.turn) : null;
  }).toEqual(turns);
  return turns;
}

const offer = page => solo(page).getByRole("group", { name: "자동 상대 연습 이어가기", exact: true });
const resume = page => offer(page).getByRole("button", { name: "내 진영으로 자동 상대 연습 이어가기", exact: true });
const autoToggle = page => solo(page).getByRole("checkbox", { name: "상대 자동 밴픽", exact: true });
const captures = captureDir("2026-11-30-solo-resume");
async function reload(page) {
  await page.reload();
  await enterDraftForReview(page);
}
async function pickMine(page) {
  await page.locator(".draft-picker-grid button:not(:disabled)").first().click();
  await page.locator(".draft-lock-in").getByRole("button", { name: /^(밴|픽) 확정$/ }).click();
}

for (const side of ["BLUE", "RED"]) {
  test(`${side}: after reload the saved practice is offered, nothing runs until the explicit click, then it resumes with its records`, async ({ page }, testInfo) => {
    const turns = await start(page, side);
    const done = side === "BLUE" ? 4 : 5;
    await reload(page);
    await expect(progress(page)).toHaveAttribute("value", String(done));
    await expect(offer(page)).toContainText(`기록 ${turns.length}개`);
    await expect(offer(page)).toContainText(`내 진영은 ${side === "BLUE" ? "블루" : "레드"}`);
    await expect(autoToggle(page)).not.toBeChecked();
    // No automatic play on reload.
    await page.waitForTimeout(1500);
    await expect(progress(page)).toHaveAttribute("value", String(done));
    await offer(page).scrollIntoViewIfNeeded();
    saveCapture(captures, `${testInfo.project.name}-${side.toLowerCase()}-1-offer.png`, await page.screenshot());
    await resume(page).focus();
    await page.keyboard.press("Enter");
    await expect(autoToggle(page)).toBeChecked();
    await expect(offer(page)).toHaveCount(0);
    await expect(solo(page).getByLabel("내 진영", { exact: true })).toHaveValue(side);
    await expect(progress(page)).toHaveAttribute("value", String(done), { timeout: 1000 });
    await expect(review(page).locator(":scope > summary")).toContainText(`(${turns.length})`);
    // My turn, then the existing automatic path plays the opponent's turn and adds a record.
    await pickMine(page);
    await expect(progress(page)).toHaveAttribute("value", String(done + 2));
    await expect(review(page).locator(":scope > summary")).toContainText(`(${turns.length + 1})`);
    await expect.poll(async () => { const saved = await sidecar(page); return saved ? JSON.parse(saved).records.length : 0; }).toBe(turns.length + 1);
  });
}

test("A→B→A on my side after reload never revives the offer", async ({ page }) => {
  await start(page, "BLUE");
  await reload(page);
  await expect(offer(page)).toBeVisible();
  const sideSelect = solo(page).getByLabel("내 진영", { exact: true });
  await sideSelect.selectOption("RED");
  await expect(offer(page)).toHaveCount(0);
  await sideSelect.selectOption("BLUE");
  await expect(offer(page)).toHaveCount(0);
  await expect(autoToggle(page)).not.toBeChecked();
});

test("A→B→A on the board after reload never revives the offer", async ({ page }) => {
  await start(page, "BLUE");
  await reload(page);
  await expect(offer(page)).toBeVisible();
  await pickMine(page);
  await expect(progress(page)).toHaveAttribute("value", "5");
  await expect(offer(page)).toHaveCount(0);
  await page.locator(".draft-actions").getByRole("button").first().click();
  await expect(progress(page)).toHaveAttribute("value", "4");
  await expect(offer(page)).toHaveCount(0);
  await expect(autoToggle(page)).not.toBeChecked();
});

test("corrupt saved notes: the board restores but no offer is shown", async ({ page }) => {
  await start(page, "BLUE");
  await sidecar(page, true);
  await reload(page);
  await expect(progress(page)).toHaveAttribute("value", "4");
  await expect(offer(page)).toHaveCount(0);
  await expect(autoToggle(page)).not.toBeChecked();
});

test("ordinary toggle after reload clears records and the offer (existing policy)", async ({ page }) => {
  await start(page, "BLUE");
  await reload(page);
  await expect(offer(page)).toBeVisible();
  await autoToggle(page).check();
  await expect(offer(page)).toHaveCount(0);
  await expect(review(page)).toHaveCount(0);
});

test("a finished set is never offered", async ({ page }) => {
  test.setTimeout(150_000);
  await start(page, "BLUE");
  const value = async () => Number(await progress(page).getAttribute("value"));
  const enabled = page.locator(".draft-picker-grid button:not(:disabled)");
  for (let guard = 0; guard < 40; guard++) {
    // Wait for my turn (an enabled card) or the end of the set; the opponent's turns play automatically.
    await expect.poll(async () => (await value()) === 20 || (await enabled.count()) > 0, { timeout: 15_000 }).toBe(true);
    if ((await value()) === 20) break;
    const before = await value();
    await pickMine(page);
    await expect.poll(value).toBeGreaterThan(before);
  }
  await expect(progress(page)).toHaveAttribute("value", "20");
  await expect.poll(async () => { const saved = await sidecar(page); return saved ? JSON.parse(saved).records.length : 0; }).toBeGreaterThan(0);
  await reload(page);
  await expect(progress(page)).toHaveAttribute("value", "20");
  await expect(offer(page)).toHaveCount(0);
});

test("LM48: a finished set restored after reload offers to continue only when one of my picks is changed, then plays to 20/20", async ({ page }) => {
  test.setTimeout(240_000);
  const value = async () => Number(await progress(page).getAttribute("value"));
  const enabled = page.locator(".draft-picker-grid button:not(:disabled)");
  const result = page.getByRole("region", { name: "이번 밴픽 리포트", exact: true });
  const banner = page.locator(".draft-pick-change");
  const compare = page.getByRole("region", { name: "원안과 수정안 비교", exact: true });
  const goBack = banner.getByRole("button", { name: "원래 밴픽으로 돌아가기", exact: true });
  const changeButton = (side, index) => result.locator(`.draft-result-teams > .${side} .draft-result-change-pick`).nth(index);
  const names = side => result.locator(`.draft-result-teams > .${side} .draft-result-picks strong`).allTextContents();
  const finish = async () => {
    for (let guard = 0; guard < 40; guard++) {
      await expect.poll(async () => (await value()) === 20 || (await enabled.count()) > 0, { timeout: 15_000 }).toBe(true);
      const before = await value();
      if (before === 20) return;
      await pickMine(page);
      await expect.poll(value).toBeGreaterThan(before);
    }
    throw new Error("Draft did not complete within bounded interactions");
  };

  await start(page, "BLUE");
  await finish();
  // All ten opponent turns are in the saved notes before the reload.
  await expect.poll(async () => { const saved = await sidecar(page); return saved ? JSON.parse(saved).records.length : 0; }).toBe(10);
  await reload(page);
  await expect(progress(page)).toHaveAttribute("value", "20");
  await expect(offer(page)).toHaveCount(0);
  const originalBlue = await names("blue");
  const originalRed = await names("red");

  // Changing an opponent pick: no offer, and the opponent's turn is left to the user as before.
  await changeButton("red", 0).click();
  await expect(banner).toBeVisible();
  const redTurn = await value();
  expect(redTurn).toBeLessThan(20);
  await page.waitForTimeout(1500);
  await expect(progress(page)).toHaveAttribute("value", String(redTurn));
  await expect(offer(page)).toHaveCount(0);
  await goBack.click();
  await expect(progress(page)).toHaveAttribute("value", "20");
  await expect(offer(page)).toHaveCount(0);

  // Changing my own pick: the existing offer appears with only the records left on the rewound board.
  await changeButton("blue", 1).click();
  await expect(offer(page)).toBeVisible();
  await expect(resume(page)).toBeInViewport();
  const rewoundTo = await value();
  expect(rewoundTo).toBeLessThan(20);
  await expect.poll(async () => { const saved = await sidecar(page); return saved ? JSON.parse(saved).records.every(r => r.turn <= rewoundTo) : false; }).toBe(true);
  const kept = JSON.parse(await sidecar(page)).records.length;
  expect(kept).toBeGreaterThan(0);
  expect(kept).toBeLessThan(10);
  await expect(offer(page)).toContainText(`기록 ${kept}개`);
  // Nothing plays before the explicit click.
  await expect(autoToggle(page)).not.toBeChecked();
  await page.waitForTimeout(1500);
  await expect(progress(page)).toHaveAttribute("value", String(rewoundTo));

  await resume(page).click();
  await expect(autoToggle(page)).toBeChecked();
  await expect(offer(page)).toHaveCount(0);
  await expect(review(page).locator(":scope > summary")).toContainText(`(${kept})`);
  // A different champion than the original (which was the first enabled card), then the opponent plays its turns.
  await enabled.nth(3).click();
  await page.locator(".draft-lock-in").getByRole("button", { name: /^(밴|픽) 확정$/ }).click();
  await expect.poll(value).toBeGreaterThan(rewoundTo);
  await finish();
  await expect(progress(page)).toHaveAttribute("value", "20");
  await expect(compare).toBeVisible();
  expect((await names("blue"))[1]).not.toBe(originalBlue[1]);
  await expect(offer(page)).toHaveCount(0);

  await goBack.click();
  await expect(banner).toHaveCount(0);
  await expect(compare).toHaveCount(0);
  await expect(progress(page)).toHaveAttribute("value", "20");
  expect(await names("blue")).toEqual(originalBlue);
  expect(await names("red")).toEqual(originalRed);
  await expect(offer(page)).toHaveCount(0);
});

test("loading an external shared draft link replaces the board and removes the offer", async ({ page }) => {
  await start(page, "BLUE");
  // The shared link of this board (clipboard is refused in start(), so it is shown for manual copy).
  await page.getByRole("button", { name: "밴픽 링크 복사", exact: true }).click();
  const link = await page.getByRole("textbox", { name: "복사할 밴픽 링크", exact: true }).inputValue();
  await reload(page);
  await expect(offer(page)).toBeVisible();
  await page.goto(link);
  await enterDraftForReview(page).catch(() => {});
  const preview = page.getByRole("region", { name: "공유 밴픽 미리보기", exact: true });
  await preview.getByRole("button", { name: "이 밴픽 불러오기", exact: true }).click();
  await expect(preview).toHaveCount(0);
  await expect(offer(page)).toHaveCount(0);
  await expect(autoToggle(page)).not.toBeChecked();
});

test("a card staged on my turn (not locked) survives autosave, reload and the explicit resume, and can be confirmed", async ({ page }) => {
  const turns = await start(page, "BLUE");
  // My turn (5): stage a card without locking it in.
  const card = page.locator(".draft-picker-grid button:not(:disabled)").nth(2);
  const staged = await card.locator("img").getAttribute("src");
  await card.click();
  await expect(page.locator(`.draft-picker-grid button[aria-pressed="true"] img[src="${staged}"]`)).toHaveCount(1);
  // Wait until the staged card is in the local autosave.
  await expect.poll(() => page.evaluate(() => new Promise((resolve) => {
    const open = indexedDB.open("pro-meta-draft", 1);
    open.onsuccess = () => { const db = open.result; const r = db.transaction("sessions").objectStore("sessions").get("current");
      r.onsuccess = () => { db.close(); resolve(typeof r.result === "string" && r.result.length > 0 ? r.result : null); }; };
    open.onerror = () => resolve(null);
  }))).not.toBeNull();
  await page.waitForTimeout(800);
  await reload(page);
  await expect(page.locator(`.draft-picker-grid button[aria-pressed="true"] img[src="${staged}"]`)).toHaveCount(1);
  await expect(offer(page)).toBeVisible();
  await resume(page).click();
  await expect(autoToggle(page)).toBeChecked();
  // The staged card is still there and can be confirmed; the opponent then plays automatically.
  await expect(page.locator(`.draft-picker-grid button[aria-pressed="true"] img[src="${staged}"]`)).toHaveCount(1);
  await expect(review(page).locator(":scope > summary")).toContainText(`(${turns.length})`);
  await page.locator(".draft-lock-in").getByRole("button", { name: /^(밴|픽) 확정$/ }).click();
  await expect(progress(page)).toHaveAttribute("value", "6");
  await expect(page.locator(`.draft-ban-row img[src="${staged}"], .draft-pick-stack img[src="${staged}"]`).first()).toBeVisible();
  await expect(review(page).locator(":scope > summary")).toContainText(`(${turns.length + 1})`);
});

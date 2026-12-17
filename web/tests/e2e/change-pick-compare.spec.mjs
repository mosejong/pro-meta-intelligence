import { test, expect } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { enterDraftForReview } from "./enter-draft-review.mjs";
import { enterDraftWorkspace, showPanel } from "./studio-panels.mjs";

// "이 픽 바꾸기" → complete the later turns → compare with the original (원안) right away, without fixing a general A.
// The original is frozen at change start; opening the comparison changes nothing; adopt / go back still work.
const root = "/pro-meta-intelligence/";
const captures = new URL("../../../docs/captures/2026-11-30-change-pick-compare/", import.meta.url);
const ROLES = ["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"];
const progress = page => page.locator(".draft-turn-progress");
const solo = page => page.getByRole("region", { name: "혼자 밴픽 연습", exact: true });
const available = page => page.locator(".draft-picker-grid button:not(:disabled)");
const confirm = page => page.locator(".draft-lock-in").getByRole("button", { name: /^(밴|픽) 확정$/ });
const result = page => page.getByRole("region", { name: "이번 밴픽 리포트", exact: true });
const banner = page => page.locator(".draft-pick-change");
const compare = page => page.getByRole("region", { name: "원안과 수정안 비교", exact: true });
const board = (page, side) => page.getByLabel(`${side} 포지션 배정`, { exact: true });
const pickNames = (page, side) => result(page).locator(`.draft-result-teams > .${side} .draft-result-picks strong`).allTextContents();
const blueRoles = page => board(page, "블루").locator("select").evaluateAll(list => list.map(s => s.value));
const autosave = page => page.evaluate(() => new Promise(resolve => {
  const open = indexedDB.open("pro-meta-draft", 1);
  open.onsuccess = () => { const r = open.result.transaction("sessions").objectStore("sessions").get("current"); r.onsuccess = () => resolve(r.result ?? null); };
  open.onerror = () => resolve(null);
}));

async function complete(page, offset = 0) {
  for (let step = 0; step < 30; step++) {
    const before = Number(await progress(page).getAttribute("value"));
    if (before === 20) return;
    if (await available(page).count()) {
      await expect(available(page).nth(offset)).toBeEnabled();
      await available(page).nth(offset).click(); await confirm(page).click();
    } else await expect.poll(async () => Number(await progress(page).getAttribute("value"))).toBeGreaterThan(before);
  }
  throw new Error("Draft did not complete within bounded interactions");
}
/** LM28: all five lines are already AI-recommended; confirming turns them into explicit (recorded) roles. */
async function assignBlue(page) {
  await expect(board(page, "블루").locator(".draft-position-ai")).toHaveCount(ROLES.length);
  await board(page, "블루").getByRole("button", { name: "블루 포지션 확정", exact: true }).click();
  await expect(board(page, "블루").locator(".draft-position-ai")).toHaveCount(0);
}
async function soloStart(page) {
  await page.goto(root);
  await enterDraftWorkspace(page);
  await enterDraftForReview(page);
  await solo(page).getByLabel("내 진영", { exact: true }).selectOption("BLUE");
  await solo(page).getByRole("checkbox", { name: "상대 자동 밴픽", exact: true }).check();
  await complete(page);
  await expect(result(page)).toBeVisible();
}
async function changeAndFinish(page) {
  await result(page).locator(".draft-result-teams > .blue .draft-result-change-pick").nth(1).click();
  // Not complete yet: no result-to-result comparison.
  await expect(compare(page)).toHaveCount(0);
  await complete(page, 3);
  await expect(result(page)).toBeVisible();
  await expect(compare(page)).toBeVisible();
}

test("첫 사용자: 결과 → 픽 변경 → 후속 차례 완주 → 원안과 비교(역할 구분) → 원래 밴픽 복귀(포지션 포함)", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const errors = []; page.on("pageerror", e => errors.push(e.message));
  await soloStart(page);
  await assignBlue(page);
  const originalBlue = await pickNames(page, "blue");
  const originalRed = await pickNames(page, "red");
  const originalRoles = await blueRoles(page);
  expect(originalRoles.filter(Boolean).length).toBe(5);

  await changeAndFinish(page);
  await expect(banner(page)).toContainText("원안과 수정안 비교");
  const changedBlue = await pickNames(page, "blue");
  const changedRed = await pickNames(page, "red");
  // Opening the comparison changes nothing: same board, same autosave.
  await expect.poll(() => autosave(page)).not.toBeNull();
  const saved = await autosave(page);
  const summary = compare(page).locator("summary");
  await expect(summary).toContainText(/바뀐 픽 \d+개 · 바뀐 밴 \d+개 · 같은 슬롯 \d+개/);
  await summary.click();
  await expect(progress(page)).toHaveAttribute("value", "20");
  expect(await pickNames(page, "blue")).toEqual(changedBlue);
  expect(await autosave(page)).toBe(saved);

  const rows = compare(page).locator(".pick-change-compare-rows > li");
  const changedSlots = [...originalBlue.map((n, i) => n !== changedBlue[i]), ...originalRed.map((n, i) => n !== changedRed[i])].filter(Boolean).length;
  expect(await rows.count()).toBeGreaterThanOrEqual(changedSlots);
  const changedRow = rows.filter({ hasText: /블루 .* 픽 2/ });
  await expect(changedRow).toHaveCount(1);
  await expect(changedRow.locator('[data-version="a"] strong')).toHaveText(originalBlue[1]);
  await expect(changedRow.locator('[data-version="b"] strong')).toHaveText(changedBlue[1]);
  // Each side shows counts with denominators (or "미확인"), observed roles and evidence.
  for (const version of ["a", "b"]) {
    const slot = changedRow.locator(`[data-version="${version}"]`);
    await expect(slot.locator("dd").first()).toHaveText(/^(\d+\/\d+경기 관측|미확인 \(요약에 없음 · 전체 \d+경기\))$/);
    await expect(slot).toContainText("관측 역할");
    await expect(slot).toContainText("근거");
  }
  // The original keeps the roles assigned then; the changed draft has none yet (never copied or inferred).
  await expect(changedRow.locator('[data-version="a"] [data-assigned]')).not.toHaveAttribute("data-assigned", "none");
  await expect(changedRow.locator('[data-version="b"] [data-assigned]')).toHaveText("배정 기록 없음");
  await expect(compare(page)).toContainText("로스터(선수)는 원안에 기록하지 않아 이 비교 범위 밖이에요.");
  // No ranking, win rate or score: the rows only carry existing observations.
  for (const text of await rows.allInnerTexts()) expect(text).not.toMatch(/승률|점수|우세|유리/);
  await compare(page).scrollIntoViewIfNeeded();
  await page.screenshot({ path: fileURLToPath(new URL(`${testInfo.project.name}-1-compare.png`, captures)), fullPage: false });

  // Go back: original board, result and explicit positions return; the comparison ends.
  await compare(page).getByRole("button", { name: "원래 밴픽으로 돌아가기" }).click();
  await expect(compare(page)).toHaveCount(0);
  await expect(banner(page)).toHaveCount(0);
  expect(await pickNames(page, "blue")).toEqual(originalBlue);
  expect(await pickNames(page, "red")).toEqual(originalRed);
  expect(await blueRoles(page)).toEqual(originalRoles);
  expect(errors).toEqual([]);
});

test("일반 A를 덮지 않고 수정안을 채택하며, 세트가 바뀌면 원안 비교는 끝나고 되살아나지 않는다", async ({ page }) => {
  test.setTimeout(180_000);
  await soloStart(page);
  // A user-fixed general A/B baseline stays as it was.
  await showPanel(page, "COMPARISON");
  await page.getByRole("button", { name: "현재 완료 드래프트를 기준 A로 고정" }).click();
  const baseline = page.locator(".draft-comparison-body").first().locator("p").first();
  const baselineText = await baseline.innerText();
  expect(baselineText).toContain("기준 A:");
  await showPanel(page, "DRAFT");
  const originalBlue = await pickNames(page, "blue");

  await changeAndFinish(page);
  await compare(page).locator("summary").click();
  await showPanel(page, "COMPARISON");
  expect(await baseline.innerText()).toBe(baselineText);
  await expect(page.getByRole("button", { name: "현재 B로 기준 A 교체" })).toBeVisible();
  await showPanel(page, "DRAFT");

  // Next Fearless set ends the original; going back to the set does not revive it.
  await page.getByRole("button", { name: "피어리스 다음 세트", exact: true }).click();
  await expect(progress(page)).toHaveAttribute("value", "0");
  await expect(compare(page)).toHaveCount(0);
  const advanced = page.locator("details.draft-session-details");
  if ((await advanced.getAttribute("open")) === null) await advanced.locator(":scope > summary").click();
  await page.getByRole("button", { name: "이전 세트 수정" }).click();
  await expect(progress(page)).toHaveAttribute("value", "20");
  await expect(compare(page)).toHaveCount(0);
  await expect(banner(page)).toHaveCount(0);

  // Adopt path on a fresh change: comparison and banner end, the changed draft stays.
  await changeAndFinish(page);
  const changedBlue = await pickNames(page, "blue");
  expect(changedBlue).not.toEqual(originalBlue);
  await compare(page).getByRole("button", { name: "수정안 채택(이대로 두기)" }).click();
  await expect(compare(page)).toHaveCount(0);
  await expect(banner(page)).toHaveCount(0);
  expect(await pickNames(page, "blue")).toEqual(changedBlue);
  await showPanel(page, "COMPARISON");
  expect(await baseline.innerText()).toBe(baselineText);
});

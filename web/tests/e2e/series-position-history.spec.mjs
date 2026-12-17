import { test, expect } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { enterDraftWorkspace, showPanel } from "./studio-panels.mjs";

// Per-game recorded roles of a Fearless series: captured when a game is finished, read-only in the multi-game
// recap, kept across autosave/reload, restored by "edit previous game" only when recorded, never in share links.
const root = "/pro-meta-intelligence/";
const ROLES = ["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"];
const captures = new URL("../../../docs/captures/2026-11-30-series-positions/", import.meta.url);
const progress = page => page.locator(".draft-turn-progress");
const recap = page => page.locator("details.draft-series-recap");
const board = (page, side) => page.getByLabel(`${side} 포지션 배정`, { exact: true });

async function finishSet(page) {
  for (let i = Number(await progress(page).getAttribute("value")); i < 20; i += 1) {
    await page.locator(".draft-picker-grid button:not(:disabled)").first().click();
    await page.locator(".draft-lock-in").getByRole("button", { name: /^(밴|픽) 확정$/ }).click();
    await expect(progress(page)).toHaveAttribute("value", String(i + 1));
  }
}
/**
 * LM28: every line starts as an AI recommendation (not recorded). Blue: all five confirmed as explicit roles;
 * red: only one explicit role (its first pick moved to JUNGLE), the other four stay AI recommendations (partial).
 */
async function assignRoles(page) {
  await board(page, "블루").getByRole("button", { name: "블루 포지션 확정", exact: true }).click();
  await expect(board(page, "블루").locator(".draft-position-ai")).toHaveCount(0);
  const redFirst = board(page, "레드").locator("article[data-champion-id]").first();
  const id = await redFirst.getAttribute("data-champion-id");
  await redFirst.locator("select").selectOption("JUNGLE");
  await expect(board(page, "레드").locator(`article[data-champion-id="${id}"] .draft-position-copy`)).toContainText("정글 · 배정");
  await expect(board(page, "레드").locator(".draft-position-ai")).toHaveCount(4);
}
async function openRecap(page) {
  if ((await recap(page).getAttribute("open")) === null) await recap(page).locator(":scope > summary").click();
}
const setOne = page => recap(page).getByRole("region", { name: "1세트 복기", exact: true });

test("finished game roles are kept read-only per set, survive reload, come back with 'edit previous game', and stay out of share links", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => { throw new Error("denied"); } } }));
  await page.goto(root);
  await enterDraftWorkspace(page);
  await finishSet(page);
  await assignRoles(page);
  const blueRoles = await board(page, "블루").locator("select").evaluateAll(list => list.map(s => s.value).filter(Boolean).sort());
  expect(blueRoles).toEqual([...ROLES].sort());
  await page.getByRole("button", { name: "피어리스 다음 세트", exact: true }).click();
  await expect(progress(page)).toHaveAttribute("value", "0");
  // The next game's board starts with no roles (separate from the record).
  await expect(board(page, "블루").locator("select")).toHaveCount(0);
  await openRecap(page);
  const roles = setOne(page).locator(".draft-series-recap-roles");
  await expect(roles).toHaveAttribute("data-roles", "partial");
  await expect(roles).toContainText("직접 배정한 역할 6/10");
  await expect(roles).toContainText("부분 배정");
  await roles.scrollIntoViewIfNeeded();
  await page.screenshot({ path: fileURLToPath(new URL(`${testInfo.project.name}-1-recap.png`, captures)) });
  const recordedText = await roles.innerText();

  // Autosave → reload: the record is still there.
  await expect.poll(() => page.evaluate(() => new Promise(resolve => {
    const open = indexedDB.open("pro-meta-draft", 1);
    open.onsuccess = () => { const r = open.result.transaction("sessions").objectStore("sessions").get("current"); r.onsuccess = () => resolve(typeof r.result === "string" && r.result.includes('"previous_game_positions"')); };
    open.onerror = () => resolve(false);
  }))).toBe(true);
  // The shared link of this board (no roles inside); captured before reload.
  await page.getByRole("button", { name: "밴픽 링크 복사", exact: true }).click();
  const link = await page.getByRole("textbox", { name: "복사할 밴픽 링크", exact: true }).inputValue();
  expect(Buffer.from(new URL(link).hash.slice(7), "base64url").toString("utf8")).not.toMatch(/roles|previous_game_positions|unassigned/);
  await page.reload();
  await enterDraftWorkspace(page);
  await openRecap(page);
  await expect(setOne(page).locator(".draft-series-recap-roles")).toBeVisible();
  expect(await setOne(page).locator(".draft-series-recap-roles").innerText()).toBe(recordedText);

  // Edit previous game: its recorded roles come back on the board; finishing again records the new state.
  // "Edit previous game" lives in the advanced section (as in the existing series recap test).
  const advanced = page.locator("details.draft-session-details");
  if ((await advanced.getAttribute("open")) === null) await advanced.locator("> summary").click();
  await page.getByRole("button", { name: "이전 세트 수정", exact: true }).click();
  await expect(progress(page)).toHaveAttribute("value", "20");
  const back = await board(page, "블루").locator("select").evaluateAll(list => list.map(s => s.value).filter(Boolean).sort());
  expect(back).toEqual([...ROLES].sort());
  // Complete red as well, then finish the game again.
  // The four AI-recommended red lines come back as recommendations (never recorded); confirming records them.
  await expect(board(page, "레드").locator(".draft-position-ai")).toHaveCount(4);
  await board(page, "레드").getByRole("button", { name: "레드 포지션 확정", exact: true }).click();
  await page.getByRole("button", { name: "피어리스 다음 세트", exact: true }).click();
  await openRecap(page);
  await expect(setOne(page).locator(".draft-series-recap-roles")).toHaveAttribute("data-roles", "complete");
  await expect(setOne(page).locator(".draft-series-recap-roles")).toContainText("직접 배정한 역할 10/10");

  // Opening the shared link (no history) shows the game without a role record: nothing is inferred.
  await page.goto(link);
  await page.getByRole("region", { name: "공유 밴픽 미리보기", exact: true }).getByRole("button", { name: "이 밴픽 불러오기", exact: true }).click();
  await enterDraftWorkspace(page).catch(() => {});
  await showPanel(page, "DRAFT");
  await openRecap(page);
  await expect(setOne(page).locator(".draft-series-recap-roles")).toHaveAttribute("data-roles", "none");
  await expect(setOne(page).locator(".draft-series-recap-roles")).toContainText("당시 역할 기록 없음");
});

test("a named practice keeps the recorded roles of finished games through save, series reset and load", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto(root);
  await enterDraftWorkspace(page);
  await finishSet(page);
  await assignRoles(page);
  await page.getByRole("button", { name: "피어리스 다음 세트", exact: true }).click();
  await openRecap(page);
  const recorded = await setOne(page).locator(".draft-series-recap-roles").innerText();
  const library = page.locator("details.draft-practice-library");
  await library.locator(":scope > summary").click();
  await library.getByLabel("연습 이름", { exact: true }).fill("역할 기록 시리즈");
  await library.getByRole("button", { name: "이 연습 저장", exact: true }).click();
  await expect(library.getByRole("status").first()).toContainText("저장했습니다");
  // Reset the series (no games), then load the named practice back.
  const advanced = page.locator("details.draft-session-details");
  if ((await advanced.getAttribute("open")) === null) await advanced.locator("> summary").click();
  await page.getByRole("button", { name: "시리즈 초기화", exact: true }).click();
  const dialog = page.locator("dialog[open]");
  await dialog.getByRole("button").filter({ hasText: /초기화/ }).last().click();
  await expect(recap(page)).toHaveCount(0);
  await library.getByRole("button", { name: "역할 기록 시리즈 열기", exact: true }).click();
  const confirm = library.getByRole("alertdialog");
  if (await confirm.count()) await confirm.getByRole("button", { name: "바꾸기", exact: true }).click();
  await openRecap(page);
  await expect(setOne(page).locator(".draft-series-recap-roles")).toBeVisible();
  expect(await setOne(page).locator(".draft-series-recap-roles").innerText()).toBe(recorded);
});

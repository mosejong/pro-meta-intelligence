import { test, expect } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { enterDraftWorkspace, showPanel } from "./studio-panels.mjs";

// Optional picker view "내 배정 선수의 관측 목록": the acting team's assigned player's observed list, with its
// source and limits; a candidate only stages the pending card and the explicit confirm stays the only lock-in.
const root = "/pro-meta-intelligence/";
const captures = new URL("../../../docs/captures/2026-11-30-pool-candidates/", import.meta.url);
const ROLES = ["탑", "정글", "미드", "바텀", "서포터"];
const progress = page => page.locator(".draft-turn-progress");
const toggle = page => page.getByRole("checkbox", { name: "내 배정 선수의 관측 목록 보기", exact: true });
const panel = page => page.getByRole("region", { name: "내 배정 선수의 관측 목록", exact: true });
const slotSelect = page => panel(page).getByLabel("관측 목록 슬롯", { exact: true });
const usable = page => panel(page).locator(".draft-pool-candidates button:not(:disabled)");
const lockIn = page => page.locator(".draft-lock-in");
const rosterSlot = (page, side, role) => page.locator(`.roster-team.${side} li[data-role="${role}"] select`);
const autosave = page => page.evaluate(() => new Promise(resolve => {
  const open = indexedDB.open("pro-meta-draft", 1);
  open.onsuccess = () => { const r = open.result.transaction("sessions").objectStore("sessions").get("current"); r.onsuccess = () => resolve(r.result ?? null); };
  open.onerror = () => resolve(null);
}));

async function openRoster(page) {
  await showPanel(page, "ROSTER");
  const details = page.locator("details.roster-workshop");
  if ((await details.getAttribute("open")) === null) await details.locator("> summary").click();
  await expect(rosterSlot(page, "blue", "TOP")).toBeEnabled();
}
/** First slot whose list has a choosable candidate. */
async function slotWithCandidates(page) {
  for (const role of ["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"]) {
    await slotSelect(page).selectOption(role);
    if (await usable(page).count()) return role;
  }
  throw new Error("no slot with a choosable observed candidate");
}

test("키보드로 관측 목록을 열고 슬롯을 바꿔도 보드는 그대로, 후보는 대기 카드만 올리고 확정은 명시 버튼으로", async ({ page }, testInfo) => {
  const errors = []; page.on("pageerror", e => errors.push(e.message));
  await page.goto(root);
  await enterDraftWorkspace(page);
  await expect(progress(page)).toHaveAttribute("value", "0");
  const savedBefore = await autosave(page);
  await toggle(page).focus();
  await page.keyboard.press("Space");
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).locator("h3")).toContainText("블루");
  await expect(panel(page).locator("h3")).toContainText("밴 차례");
  for (const label of ["대상 선수", "관측 원팀", "관측 역할", "표본", "자료 기준", "목록"]) await expect(panel(page).locator("dt", { hasText: label })).toHaveCount(1);
  await expect(panel(page).locator(".draft-pool-source dd").first()).toContainText(/ID /);
  await expect(panel(page).locator("dd[data-list]")).toContainText("목록 밖은 0회가 아니라 미확인");
  // Switching slots changes nothing on the board or in the autosave.
  for (const role of ["JUNGLE", "MID", "TOP"]) { await slotSelect(page).focus(); await slotSelect(page).selectOption(role); }
  await expect(progress(page)).toHaveAttribute("value", "0");
  expect(await autosave(page)).toBe(savedBefore);
  await slotWithCandidates(page);
  // Each candidate states its lock reason.
  for (const li of await panel(page).locator(".draft-pool-candidates li").all()) await expect(li.locator("small")).toHaveText(/선택 가능|이전 세트 픽 잠금|이번 세트 밴|이번 세트 픽|챔피언 목록에 없음/);
  const candidate = usable(page).first();
  const name = (await candidate.locator("b").textContent()).trim();
  await candidate.focus();
  await page.keyboard.press("Enter");
  await expect(candidate).toHaveAttribute("aria-pressed", "true");
  await expect(lockIn(page)).toContainText(name);
  await expect(progress(page)).toHaveAttribute("value", "0");
  await panel(page).scrollIntoViewIfNeeded();
  await page.screenshot({ path: fileURLToPath(new URL(`${testInfo.project.name}-1-staged.png`, captures)) });
  // Only the explicit confirm locks it.
  const confirm = lockIn(page).getByRole("button", { name: /^(밴|픽) 확정$/ });
  await confirm.focus();
  await page.keyboard.press("Enter");
  await expect(progress(page)).toHaveAttribute("value", "1");
  await expect.poll(async () => JSON.parse(await autosave(page) ?? "{}").selections?.length ?? 0).toBe(1);
  // The view follows the next turn (red) and the full search is still there.
  await expect(panel(page).locator("h3")).toContainText("레드");
  await expect(page.locator(".draft-picker-grid button").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("가상 이동 선수는 원팀 기록으로 표시하고, 빈 슬롯은 실패 대신 전체 검색으로 돌아간다", async ({ page }) => {
  await page.goto(root);
  await enterDraftWorkspace(page);
  await openRoster(page);
  const redName = (await page.locator(".roster-team.red h3").textContent()).replace(/^RED/, "");
  const foreign = await rosterSlot(page, "blue", "SUPPORT").evaluate((select, exclude) => [...select.querySelectorAll("optgroup")].slice(1)
    .filter(group => !group.label.startsWith(`${exclude} `)).flatMap(group => [...group.querySelectorAll("option")])[0]?.value ?? null, redName);
  expect(foreign).toBeTruthy();
  await rosterSlot(page, "blue", "SUPPORT").selectOption(foreign);
  await rosterSlot(page, "blue", "TOP").selectOption("");
  await showPanel(page, "DRAFT");
  await toggle(page).check();
  await slotSelect(page).selectOption("SUPPORT");
  const origin = panel(page).locator("dd[data-from-other]");
  await expect(origin).toHaveAttribute("data-from-other", "true");
  await expect(origin).toContainText("이 팀 실적 아님");
  await slotSelect(page).selectOption("TOP");
  const empty = panel(page).locator(".draft-pool-empty");
  await expect(empty).toHaveAttribute("data-reason", "EMPTY_SLOT");
  await expect(panel(page).locator(".draft-pool-candidates")).toHaveCount(0);
  await empty.getByRole("button", { name: "전체 챔피언 검색으로" }).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(page.locator("#draft-search")).toBeFocused();
  await expect(toggle(page)).not.toBeChecked();
  await expect(progress(page)).toHaveAttribute("value", "0");
  await expect(page.locator(".draft-picker-grid button:not(:disabled)").first()).toBeVisible();
});

test("혼자 연습: 내 차례 후보만 고를 수 있고, 자동 상대가 편집 로스터를 쓴다고 하지 않는다", async ({ page }, testInfo) => {
  await page.goto(root);
  await enterDraftWorkspace(page);
  const solo = page.getByRole("region", { name: "혼자 밴픽 연습", exact: true });
  await solo.getByLabel("내 진영", { exact: true }).selectOption("RED");
  await toggle(page).check();
  await solo.getByRole("checkbox", { name: "상대 자동 밴픽", exact: true }).check();
  // Blue (automatic) acts first; then it's my (red) turn.
  await expect.poll(async () => Number(await progress(page).getAttribute("value"))).toBeGreaterThan(0);
  await expect(panel(page).locator("h3")).toContainText("레드");
  await expect(panel(page)).toContainText("자동 상대는 이 편집 로스터를 쓰지 않아요.");
  await expect(panel(page)).not.toContainText(/승률 \d|숙련도 \d|추천 \d위/);
  await slotWithCandidates(page);
  const before = await progress(page).getAttribute("value");
  await usable(page).first().click();
  await expect(progress(page)).toHaveAttribute("value", before);
  await expect(lockIn(page).locator(".draft-cancel-stage")).toBeVisible();
  await lockIn(page).locator(".draft-cancel-stage").click();
  await expect(panel(page).locator('.draft-pool-candidates button[aria-pressed="true"]')).toHaveCount(0);
  await panel(page).scrollIntoViewIfNeeded();
  await page.screenshot({ path: fileURLToPath(new URL(`${testInfo.project.name}-2-solo.png`, captures)) });
});

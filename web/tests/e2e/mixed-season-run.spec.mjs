import { test, expect } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { enterDraftWorkspace, showPanel } from "./studio-panels.mjs";

const root = "/pro-meta-intelligence/";
const ROLES = ["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"];
const progress = (page) => page.locator(".draft-turn-progress");
const readiness = (page) => page.locator("details.simulation-readiness");
const roster = (page) => page.locator("details.roster-workshop");
const rosterSlot = (page, side, role) => page.locator(`.roster-team.${side} li[data-role="${role}"] select`);
const roleSlot = (page, side, role) => page.locator(`.simulation-readiness-team.${side} li[data-role="${role}"] select`);
const panel = (page) => page.locator("section.experiment-replay");

async function openDetails(locator) {
  if ((await locator.getAttribute("open")) === null) await locator.locator("> summary").click();
}

const captures = new URL("../../../docs/captures/2026-11-29-mixed-season-run/", import.meta.url);

/** Mixed lineup (2022 Nuguri in BLUE TOP), prepared observation context, roles assigned. */
async function mixedReady(page) {
  await page.goto(root);
  await enterDraftWorkspace(page);
  await showPanel(page, "DRAFT");
  for (let i = 0; i < 20; i += 1) {
    await page.locator(".draft-picker-grid button:not(:disabled)").first().click();
    await page.locator(".draft-lock-in").getByRole("button", { name: /^(밴|픽) 확정$/ }).click();
    await expect(progress(page)).toHaveAttribute("value", String(i + 1));
  }
  await showPanel(page, "ROSTER");
  await openDetails(roster(page));
  await expect(rosterSlot(page, "blue", "TOP")).toBeEnabled();
  const season = page.locator("details.season-lineup");
  await openDetails(season);
  const response = page.waitForResponse(r => new URL(r.url()).pathname.endsWith("/history/season-player-cards.json"));
  await season.getByRole("button", { name: "시즌 선수 자료 불러오기", exact: true }).click();
  const catalog = await (await response).json();
  const nuguri = catalog.cards.find(c => c.season === 2022 && c.player_name === "Nuguri" && c.role === "TOP");
  await season.getByLabel("BLUE 탑 시즌 선수", { exact: true }).selectOption(nuguri.id);
  const observation = page.locator("section.roster-observation");
  await observation.getByRole("checkbox", { name: "사용(기본 꺼짐)" }).check();
  await observation.getByRole("button", { name: "관측 문맥 준비", exact: true }).click();
  await expect(observation.locator(".roster-observation-card")).toContainText("검증된 관측 문맥");
  await showPanel(page, "SIMULATION");
  await openDetails(readiness(page));
  for (const side of ["blue", "red"]) for (const [i, role] of ROLES.entries()) await roleSlot(page, side, role).selectOption({ index: i + 1 });
  return { nuguri };
}

test("mixed CURRENT/SEASON lineup: explicit confirmation → run A → same-snapshot B → A/B; edits never change the old run or A", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await mixedReady(page);
  const ready = readiness(page);
  const runButton = panel(page).locator('button[type="submit"]');
  // Observation opt-in is not permission to run: nothing is ready until the explicit mixed confirmation.
  await expect(ready.locator(".simulation-readiness-mixed")).toContainText("현재·시즌 선수가 섞인 선수 구성입니다");
  await expect(runButton).toBeDisabled();
  const confirm = ready.getByRole("checkbox", { name: "혼합 명단을 고정 참고 문맥으로 가정 실험에 사용" });
  await confirm.check();
  const mixedView = ready.locator(".simulation-readiness-mixed-ready .experiment-fixed-input");
  await expect(mixedView).toHaveAttribute("data-scope", "mixed");
  await expect(mixedView.locator('table.blue tr[data-role="TOP"]')).toHaveAttribute("data-kind", "SEASON");
  await expect(mixedView.locator('table.blue tr[data-role="TOP"]')).toContainText("Nuguri");
  await expect(mixedView.locator('table.blue tr[data-role="TOP"]')).toContainText("2022 시즌");
  await expect(mixedView).toContainText("준비 시각(as-of)");
  await expect(mixedView).toContainText("시즌 자료 기준 시각");
  await expect(ready).toContainText("실제 승률은 계산하지 않고");
  await expect(ready.getByRole("button", { name: "입력 JSON 저장", exact: true })).toBeDisabled();
  await mixedView.scrollIntoViewIfNeeded();
  await page.screenshot({ path: fileURLToPath(new URL(`${testInfo.project.name}-1-ready.png`, captures)) });

  // Run A, watch to the end, keep it.
  await expect(runButton).toBeEnabled();
  await panel(page).getByLabel("재현 번호 (시드)", { exact: true }).fill("4242");
  await runButton.click();
  const result = panel(page).locator(".experiment-replay-result");
  await expect(result.locator(".experiment-replay-identity")).toContainText("실행 #1");
  await result.locator('.experiment-replay-seek input[type="range"]').focus();
  await result.locator('.experiment-replay-seek input[type="range"]').press("End");
  const compare = panel(page).locator("details.experiment-comparison");
  await openDetails(compare);
  await compare.getByRole("button", { name: "이 실행을 비교 기준 A로 보관" }).click();
  await expect(compare.locator(".experiment-comparison-baseline")).toContainText("기준 A · 실행 #1 · 재현 번호 4242");
  // Mixed runs do not offer text/link sharing (they cannot carry the season context).
  await expect(panel(page).locator(".experiment-mixed-unsupported").first()).toBeVisible();

  // B: one assumption changed on the same snapshot (as-of not re-stamped) → comparable.
  await panel(page).locator('.experiment-replay-team input[type="number"]').nth(2).fill("0.35");
  await runButton.click();
  await expect(result.locator(".experiment-replay-identity")).toContainText("실행 #2");
  await result.locator('.experiment-replay-seek input[type="range"]').focus();
  await result.locator('.experiment-replay-seek input[type="range"]').press("End");
  await expect(compare.locator(".experiment-comparison-result")).toContainText("가정 1개 변경");
  await expect(compare.getByTestId("experiment-comparison-outcome")).toBeVisible();
  await compare.scrollIntoViewIfNeeded();
  await page.screenshot({ path: fileURLToPath(new URL(`${testInfo.project.name}-2-ab.png`, captures)) });
  // Multi-seed batch works on the same comparable mixed A/B, but its summary text is not offered (Codex 79a0963 #3).
  const batch = compare.locator("section.experiment-batch");
  await batch.getByRole("button", { name: "여러 재현 번호로 실행", exact: true }).click();
  await expect(batch.locator(".experiment-mixed-unsupported")).toContainText("요약 글 복사를 지원하지 않습니다");
  await expect(batch.getByRole("button", { name: "비교 요약을 쉬운 글로 복사", exact: true })).toHaveCount(0);

  // Edit the lineup: the ready input is withdrawn, but run #2 and A keep their frozen mixed context.
  await showPanel(page, "ROSTER");
  const redJungle = rosterSlot(page, "red", "JUNGLE");
  const other = await redJungle.locator("optgroup").nth(1).locator("option").first().getAttribute("value");
  await redJungle.selectOption(other);
  await showPanel(page, "SIMULATION");
  await expect(runButton).toBeDisabled();
  await expect(result.locator(".experiment-replay-identity")).toContainText("실행 #2");
  const fixed = result.locator("details.experiment-replay-fixed");
  await openDetails(fixed);
  await expect(fixed.locator('.experiment-fixed-input table.blue tr[data-role="TOP"]')).toContainText("Nuguri");
  await expect(fixed.locator(".experiment-fixed-input")).toHaveAttribute("data-scope", "mixed");
  await expect(compare.locator(".experiment-comparison-baseline")).toContainText("기준 A · 실행 #1 · 재현 번호 4242");
  expect(errors).toEqual([]);
});

test("opt-out or unticking withdraws a ready mixed input; turning it back on never runs by itself", async ({ page }) => {
  test.setTimeout(150_000);
  await mixedReady(page);
  const ready = readiness(page);
  const runButton = panel(page).locator('button[type="submit"]');
  const confirm = ready.getByRole("checkbox", { name: "혼합 명단을 고정 참고 문맥으로 가정 실험에 사용" });
  await confirm.check();
  await expect(ready.locator(".simulation-readiness-mixed-ready")).toBeVisible();
  await expect(runButton).toBeEnabled();
  await confirm.uncheck();
  await expect(ready.locator(".simulation-readiness-mixed-ready")).toHaveCount(0);
  await expect(runButton).toBeDisabled();
  await confirm.check();
  await expect(runButton).toBeEnabled();
  // Observation opt-out (the prepared context is withdrawn) removes the mixed input.
  await page.evaluate(() => { localStorage.removeItem("pro-meta-roster-observation-context-v1"); window.dispatchEvent(new Event("pro-meta-observation-flag-change")); });
  await expect(ready.locator(".simulation-readiness-mixed-ready")).toHaveCount(0);
  await expect(runButton).toBeDisabled();
  await expect(ready).toContainText("관측 문맥이 준비되지 않았습니다");
  await page.evaluate(() => { localStorage.setItem("pro-meta-roster-observation-context-v1", "on"); window.dispatchEvent(new Event("pro-meta-observation-flag-change")); });
  await expect(runButton).toBeDisabled(); // nothing is prepared or run again without an explicit click
  await expect(panel(page).locator(".experiment-replay-result")).toHaveCount(0);
});

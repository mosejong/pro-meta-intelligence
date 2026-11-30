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

const captures = new URL("../../../docs/captures/2026-11-30-mixed-result-copy/", import.meta.url);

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

async function finishedMixedRun(page) {
  await mixedReady(page);
  const ready = readiness(page);
  await ready.getByRole("checkbox", { name: "혼합 명단을 고정 참고 문맥으로 가정 실험에 사용" }).check();
  await expect(ready.locator(".simulation-readiness-mixed-ready")).toBeVisible();
  await panel(page).getByLabel("재현 번호 (시드)", { exact: true }).fill("4242");
  await panel(page).locator('button[type="submit"]').click();
  const result = panel(page).locator(".experiment-replay-result");
  await expect(result.locator(".experiment-replay-identity")).toContainText("실행 #1");
  const slider = result.locator('.experiment-replay-seek input[type="range"]');
  const share = result.locator(".experiment-result-share");
  const copy = share.getByRole("button", { name: "가정 실험 요약 복사", exact: true });
  await expect(copy).toBeDisabled();
  await slider.focus(); await slider.press("End");
  await expect(copy).toBeEnabled();
  return { result, slider, share, copy };
}

test("a finished mixed run copies its full frozen context; seek back hides it; later edits never change the old run's text", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (value) => { window.__copied = value; } } }));
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { result, slider, share, copy } = await finishedMixedRun(page);
  // Mixed single-result copy is no longer blocked (A/B, batch and assumption-link blocks remain).
  await expect(result.locator(".experiment-result-share .experiment-mixed-unsupported")).toHaveCount(0);
  await copy.click();
  await expect(share.getByRole("status")).toContainText("복사했어요");
  const copied = await page.evaluate(() => window.__copied);
  const fixed = result.locator("details.experiment-replay-fixed");
  await openDetails(fixed);
  const cardText = await fixed.locator('.experiment-fixed-input table.blue tr[data-role="TOP"] [data-player-id]').innerText();
  const cardId = cardText.match(/카드 ([0-9a-f]{12})/)[1];
  expect(copied).toContain("[혼합 명단 · 고정 참고 문맥]");
  // Season card line: season, the card's fixed observed team(s), then the whole card ID.
  expect(copied).toMatch(new RegExp(`시즌 선수 Nuguri \\(2022 시즌 · 관측 팀 [^·()\\n]+(·[^·()\\n]+)* · 카드 ID ${cardId}[0-9a-f]{52} · 선수 ID `));
  expect(copied).toMatch(/분석 자료 출처 버전 \S+@\S+/);
  expect(copied).toMatch(/카드 ID [0-9a-f]{64}/);
  expect(copied).toMatch(/관측 문맥 키 [0-9a-f]{64}/);
  expect(copied).toMatch(/시즌 자료 provenance [0-9a-f]{64}/);
  expect(copied).toContain("준비 시각 ");
  expect(copied).toContain("고정 시드 4242");
  expect(copied).toContain("실행을 복원하는 링크가 아닙니다");
  expect(copied).toContain("선수·챔피언·시즌 효과나 실제 승률은 계산하지 않았습니다");
  expect((copied.match(/^- (탑|정글|미드|바텀|서포터): /gm) ?? []).length).toBe(10);
  // The other mixed blocks are unchanged in this task.
  await expect(panel(page).locator(".experiment-mixed-unsupported").first()).toContainText("가정값 링크를 만들지 않습니다");
  await share.scrollIntoViewIfNeeded();
  await page.screenshot({ path: fileURLToPath(new URL(`${testInfo.project.name}-1-copied.png`, captures)) });

  // Seek back: the outcome is hidden again, so is the copy (status cleared, button disabled).
  await slider.focus(); await slider.press("Home");
  await expect(copy).toBeDisabled();
  await expect(share.getByRole("status")).toHaveText("");

  // Edit the lineup after the run: the old run's text keeps its frozen context.
  await showPanel(page, "ROSTER");
  const redJungle = rosterSlot(page, "red", "JUNGLE");
  await redJungle.selectOption(await redJungle.locator("optgroup").nth(1).locator("option").first().getAttribute("value"));
  await showPanel(page, "SIMULATION");
  await expect(result.locator(".experiment-replay-identity")).toContainText("실행 #1");
  await slider.focus(); await slider.press("End");
  await page.evaluate(() => { window.__copied = null; });
  await copy.click();
  await expect(share.getByRole("status")).toContainText("복사했어요");
  expect(await page.evaluate(() => window.__copied)).toBe(copied);
  expect(errors).toEqual([]);
});

test("clipboard refused: the same full mixed text is offered for manual copy", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => { throw new Error("denied"); } } }));
  const { share, copy } = await finishedMixedRun(page);
  await copy.click();
  const manual = share.getByLabel("가정 실험 요약 글 (직접 복사)", { exact: true });
  await expect(manual).toBeVisible();
  const value = await manual.inputValue();
  expect(value).toContain("[혼합 명단 · 고정 참고 문맥]");
  expect(value).toContain("시즌 선수 Nuguri (2022 시즌");
  expect((value.match(/^- (탑|정글|미드|바텀|서포터): /gm) ?? []).length).toBe(10);
  await manual.scrollIntoViewIfNeeded();
  await page.screenshot({ path: fileURLToPath(new URL(`${testInfo.project.name}-2-manual.png`, captures)) });
});

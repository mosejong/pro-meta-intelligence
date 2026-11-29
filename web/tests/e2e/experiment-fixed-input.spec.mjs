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
const minuteText = async (page) => Number((await panel(page).locator(".experiment-replay-seek > span").innerText()).match(/(\d+)분/)[1]);

async function openDetails(locator) {
  if ((await locator.getAttribute("open")) === null) await locator.locator("> summary").click();
}

async function readyInput(page) {
  await page.goto(root);
  await enterDraftWorkspace(page);
  await expect(page.getByRole("heading", { name: "모의 밴픽", exact: true })).toBeVisible();
  await expect(page.locator(".draft-stage")).not.toHaveAttribute("inert", "");
  await showPanel(page, "DRAFT");
  for (let i = 0; i < 20; i += 1) {
    await page.locator(".draft-picker-grid button:not(:disabled)").first().click();
    await page.locator(".draft-lock-in").getByRole("button", { name: /^(밴|픽) 확정$/ }).click();
    await expect(progress(page)).toHaveAttribute("value", String(i + 1));
  }
  await showPanel(page, "ROSTER");
  await openDetails(roster(page));
  await expect(rosterSlot(page, "blue", "TOP")).toBeEnabled();
  for (const side of ["blue", "red"]) for (const role of ROLES) {
    if (await rosterSlot(page, side, role).inputValue()) continue;
    const used = [];
    for (const s of ["blue", "red"]) for (const r of ROLES) used.push(await rosterSlot(page, s, r).inputValue());
    const value = await rosterSlot(page, side, role).evaluate((select, taken) =>
      [...select.querySelectorAll("option")].map((o) => o.value).find((v) => v && !taken.includes(v)) ?? null, used.filter(Boolean));
    expect(value).not.toBeNull();
    await rosterSlot(page, side, role).selectOption(value);
  }
  await showPanel(page, "SIMULATION");
  await openDetails(readiness(page));
  for (const side of ["blue", "red"]) for (const [i, role] of ROLES.entries()) await roleSlot(page, side, role).selectOption({ index: i + 1 });
  await expect(readiness(page).getByRole("status").filter({ hasText: "입력 준비 완료" })).toBeVisible();
}

const captures = new URL("../../../docs/captures/2026-11-29-run-fixed-input/", import.meta.url);

test("a run's fixed input shows its ten players and data basis, and keeps them after the roster changes", async ({ page }, testInfo) => {
  test.setTimeout(150_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await readyInput(page);
  // The roster the run is fixed with (player option values carry [source team, player id]).
  const fixedPlayers = {};
  await showPanel(page, "ROSTER");
  for (const side of ["blue", "red"]) for (const role of ROLES) fixedPlayers[`${side}.${role}`] = JSON.parse(await rosterSlot(page, side, role).inputValue())[1];
  await showPanel(page, "SIMULATION");
  await panel(page).getByLabel("재현 번호 (시드)", { exact: true }).fill("4242");
  await panel(page).locator('button[type="submit"]').click();
  const result = panel(page).locator(".experiment-replay-result");
  await expect(result.locator(".experiment-replay-identity")).toContainText("실행 #1");
  await result.getByRole("button", { name: "한 단계 (+1분)" }).click();
  const minute = await minuteText(page);
  const fixed = result.locator("details.experiment-replay-fixed");
  await fixed.locator("> summary").click();
  const view = fixed.locator(".experiment-fixed-input");
  for (const side of ["blue", "red"]) for (const role of ROLES) {
    await expect(view.locator(`table.${side} tr[data-role="${role}"] [data-player-id]`)).toHaveAttribute("data-player-id", fixedPlayers[`${side}.${role}`]);
  }
  await expect(view.locator(".experiment-fixed-input-basis")).toContainText("출처 버전");
  await expect(view.locator(".experiment-fixed-input-basis")).toContainText("자료 기준 시각");
  await expect(view).toContainText("실제 승률을 계산하지 않습니다");
  await view.scrollIntoViewIfNeeded();
  await page.screenshot({ path: fileURLToPath(new URL(`${testInfo.project.name}-fixed-input.png`, captures)) });
  // Opening/closing changes nothing about the run.
  await fixed.locator("> summary").click();
  await fixed.locator("> summary").click();
  expect(await minuteText(page)).toBe(minute);
  await expect(result.locator(".experiment-replay-identity")).toContainText("실행 #1");
  await expect(panel(page).getByLabel("재현 번호 (시드)", { exact: true })).toHaveValue("4242");
  // Change the current roster after the run: the run's view keeps the old players and says the input differs.
  await showPanel(page, "ROSTER");
  const changedSlot = rosterSlot(page, "blue", "TOP");
  const other = await changedSlot.evaluate((select, taken) => [...select.querySelectorAll("option")].map(o => o.value)
    .find(v => v && !taken.includes(JSON.parse(v)[1])) ?? null, Object.values(fixedPlayers));
  expect(other).not.toBeNull();
  await changedSlot.selectOption(other);
  await showPanel(page, "SIMULATION");
  if ((await fixed.getAttribute("open")) === null) await fixed.locator("> summary").click();
  await expect(result.locator(".experiment-replay-identity")).toContainText("실행 뒤 현재 밴픽 입력이 바뀌었습니다");
  await expect(view.locator('table.blue tr[data-role="TOP"] [data-player-id]')).toHaveAttribute("data-player-id", fixedPlayers["blue.TOP"]);
  expect(errors).toEqual([]);
});

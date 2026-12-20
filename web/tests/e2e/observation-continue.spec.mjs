import { test, expect } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { enterDraftWorkspace, showPanel } from "./studio-panels.mjs";
import { clearReadinessRoles } from "./readiness-roles.mjs";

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


const captures = new URL("../../../docs/captures/2026-11-30-observation-continue/", import.meta.url);

async function draftTurns(page, count) {
  for (let i = 0; i < count; i += 1) {
    await page.locator(".draft-picker-grid button:not(:disabled)").first().click();
    await page.locator(".draft-lock-in").getByRole("button", { name: /^(밴|픽) 확정$/ }).click();
    await expect(progress(page)).toHaveAttribute("value", String(i + 1));
  }
}
async function prepareMixed(page) {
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
  return observation;
}
const continueButton = observation => observation.getByRole("button", { name: "혼합 실험 준비로 이어가기", exact: true });

test("READY before the draft is complete shows why it cannot continue yet, without a button", async ({ page }) => {
  await page.goto(root);
  await enterDraftWorkspace(page);
  await draftTurns(page, 1);
  const observation = await prepareMixed(page);
  await expect(continueButton(observation)).toHaveCount(0);
  await expect(observation.locator(".roster-observation-continue")).toContainText("밴픽 20개를 완료하면");
  await expect(observation.locator(".roster-observation-continue")).toContainText("(현재 1/20)");
});

test("READY → one keyboard move to the missing roles, then to the explicit confirmation → explicit run; moving changes nothing", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(root);
  await enterDraftWorkspace(page);
  await draftTurns(page, 20);
  // LM41b: since LM28 a completed draft starts with AI-recommended roles; clear them to test the missing-roles move.
  await clearReadinessRoles(page);
  const observation = await prepareMixed(page);
  const rosterBefore = {};
  for (const side of ["blue", "red"]) for (const role of ROLES) rosterBefore[`${side}.${role}`] = await rosterSlot(page, side, role).inputValue();
  await expect(observation.locator(".roster-observation-card")).not.toContainText("실험 입력이 아닙니다");
  await continueButton(observation).scrollIntoViewIfNeeded();
  await page.screenshot({ path: fileURLToPath(new URL(`${testInfo.project.name}-1-ready.png`, captures)) });

  // Move 1: roles are missing → the first role select of the readiness panel gets focus. Nothing else happens.
  await continueButton(observation).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(`[role="tab"][aria-selected="true"]`).filter({ hasText: "시뮬레이션" })).toHaveCount(1);
  const firstRole = roleSlot(page, "blue", "TOP");
  await expect(firstRole).toBeFocused();
  await expect(firstRole).toBeInViewport({ ratio: 1 });
  const ready = readiness(page);
  await expect(ready.locator("> summary")).toContainText("현재·시즌 혼합 · 사용 확인 필요");
  for (const side of ["blue", "red"]) for (const role of ROLES) await expect(roleSlot(page, side, role)).toHaveValue("");
  await expect(ready.getByRole("checkbox", { name: "혼합 명단을 참고용으로 가상 경기에 사용" })).not.toBeChecked();
  await expect(panel(page).locator(".experiment-replay-result")).toHaveCount(0);
  await page.screenshot({ path: fileURLToPath(new URL(`${testInfo.project.name}-2-roles.png`, captures)) });
  for (const side of ["blue", "red"]) for (const [i, role] of ROLES.entries()) await roleSlot(page, side, role).selectOption({ index: i + 1 });

  // Move 2: roles complete → focus lands on the existing confirmation checkbox, still unticked.
  await showPanel(page, "ROSTER");
  for (const side of ["blue", "red"]) for (const role of ROLES) await expect(rosterSlot(page, side, role)).toHaveValue(rosterBefore[`${side}.${role}`]);
  await continueButton(observation).focus();
  await page.keyboard.press("Enter");
  const confirm = ready.getByRole("checkbox", { name: "혼합 명단을 참고용으로 가상 경기에 사용" });
  await expect(confirm).toBeFocused();
  await expect(confirm).toBeInViewport({ ratio: 1 });
  await expect(confirm).not.toBeChecked();
  const runButton = panel(page).locator('button[type="submit"]');
  await expect(runButton).toBeDisabled();
  // Explicit confirmation and explicit run, by keyboard.
  await page.keyboard.press("Space");
  await expect(confirm).toBeChecked();
  await expect(ready.locator("> summary")).toContainText("혼합 명단 준비 가능");
  await expect(runButton).toBeEnabled();
  await runButton.focus();
  await page.keyboard.press("Enter");
  await expect(panel(page).locator(".experiment-replay-result .experiment-replay-identity")).toContainText("실행 #1");
  await page.screenshot({ path: fileURLToPath(new URL(`${testInfo.project.name}-3-run.png`, captures)) });

  // Moving again later does not touch the run, the confirmation or the roles.
  const roles = {};
  for (const side of ["blue", "red"]) for (const role of ROLES) roles[`${side}.${role}`] = await roleSlot(page, side, role).inputValue();
  await showPanel(page, "ROSTER");
  await continueButton(observation).click();
  await expect(confirm).toBeFocused();
  await expect(confirm).toBeChecked();
  await expect(panel(page).locator(".experiment-replay-result .experiment-replay-identity")).toContainText("실행 #1");
  for (const side of ["blue", "red"]) for (const role of ROLES) await expect(roleSlot(page, side, role)).toHaveValue(roles[`${side}.${role}`]);
  expect(errors).toEqual([]);
});

// Codex #171 finding 1: the readiness section was collapsed by the user before continuing.
async function collapseReadiness(page) {
  await showPanel(page, "SIMULATION");
  const ready = readiness(page);
  if ((await ready.getAttribute("open")) !== null) await ready.locator("> summary").click();
  await expect(ready).not.toHaveAttribute("open", "");
}

test("collapsed readiness, roles missing: continuing opens it and focuses the first visible role", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto(root);
  await enterDraftWorkspace(page);
  await draftTurns(page, 20);
  // LM41b: clear the LM28 AI-recommended roles first so the roles really are missing.
  await clearReadinessRoles(page);
  await collapseReadiness(page);
  const observation = await prepareMixed(page);
  await continueButton(observation).click();
  const ready = readiness(page);
  await expect(ready).toHaveAttribute("open", "");
  const firstRole = roleSlot(page, "blue", "TOP");
  await expect(firstRole).toBeFocused();
  await expect(firstRole).toBeVisible();
  await expect(firstRole).toBeInViewport({ ratio: 1 });
  for (const side of ["blue", "red"]) for (const role of ROLES) await expect(roleSlot(page, side, role)).toHaveValue("");
  await expect(ready.getByRole("checkbox", { name: "혼합 명단을 참고용으로 가상 경기에 사용" })).not.toBeChecked();
  await expect(panel(page).locator(".experiment-replay-result")).toHaveCount(0);
});

test("collapsed readiness, roles complete: continuing opens it and focuses the unticked confirmation; nothing runs", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto(root);
  await enterDraftWorkspace(page);
  await draftTurns(page, 20);
  await showPanel(page, "SIMULATION");
  await openDetails(readiness(page));
  for (const side of ["blue", "red"]) for (const [i, role] of ROLES.entries()) await roleSlot(page, side, role).selectOption({ index: i + 1 });
  const roles = {};
  for (const side of ["blue", "red"]) for (const role of ROLES) roles[`${side}.${role}`] = await roleSlot(page, side, role).inputValue();
  await collapseReadiness(page);
  const observation = await prepareMixed(page);
  await continueButton(observation).click();
  const ready = readiness(page);
  await expect(ready).toHaveAttribute("open", "");
  const confirm = ready.getByRole("checkbox", { name: "혼합 명단을 참고용으로 가상 경기에 사용" });
  await expect(confirm).toBeFocused();
  await expect(confirm).toBeInViewport({ ratio: 1 });
  await expect(confirm).not.toBeChecked();
  await expect(panel(page).locator('button[type="submit"]')).toBeDisabled();
  await expect(panel(page).locator(".experiment-replay-result")).toHaveCount(0);
  for (const side of ["blue", "red"]) for (const role of ROLES) await expect(roleSlot(page, side, role)).toHaveValue(roles[`${side}.${role}`]);
});

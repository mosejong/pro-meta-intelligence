import { test, expect } from "@playwright/test";
import { enterDraftWorkspace } from "./studio-panels.mjs";

// LM29: a fresh visit starts with custom '블루 팀' vs '레드 팀'; pro teams are an explicit '프로팀 불러오기'.
const root = "/pro-meta-intelligence/";
const NOTE = "커스텀 팀은 선수 기록이 없어 분석이 챔피언 위주로 나옵니다.";
const blueTrigger = (page) => page.getByRole("button", { name: /^BLUE TEAM:/ });
const redTrigger = (page) => page.getByRole("button", { name: /^RED TEAM:/ });
const setup = (page) => page.locator(".draft-flow-setup");
const loadPro = (page) => setup(page).getByRole("button", { name: "프로팀 불러오기", exact: true });
const backToCustom = (page) => setup(page).getByRole("button", { name: "커스텀 팀으로", exact: true });

test("fresh visit opens custom teams with one note line; a custom board plays, autosaves and restores", async ({ page }) => {
  await page.goto(root);
  await expect(page.getByRole("button", { name: "밴픽 시작", exact: true })).toBeEnabled({ timeout: 45_000 });
  await expect(blueTrigger(page)).toHaveAccessibleName("BLUE TEAM: 블루 팀");
  await expect(redTrigger(page)).toHaveAccessibleName("RED TEAM: 레드 팀");
  await expect(setup(page).getByRole("note").filter({ hasText: NOTE })).toHaveCount(1);
  await expect(loadPro(page)).toBeEnabled();
  await expect(backToCustom(page)).toHaveCount(0);

  await enterDraftWorkspace(page, { customTeams: true });
  await expect(page.locator(".draft-studio h2 .blue").first()).toHaveText("블루 팀");
  await expect(page.locator(".draft-studio h2 .red").first()).toHaveText("레드 팀");
  await page.locator(".draft-picker-grid button:not(:disabled)").first().click();
  await page.locator(".draft-lock-in").getByRole("button", { name: /^(밴|픽) 확정$/ }).click();
  await expect(page.locator(".draft-turn-progress")).toHaveAttribute("value", "1");
  await expect(page.locator(".studio-save-flag")).toHaveCount(0);

  // The custom board is a valid save: a reload restores it onto the draft step with the same teams.
  await page.reload();
  await expect(page.getByRole("button", { name: "팀 선택으로", exact: true })).toBeVisible({ timeout: 45_000 });
  await expect(page.locator(".draft-turn-progress")).toHaveAttribute("value", "1");
  await expect(page.locator(".draft-studio h2 .blue").first()).toHaveText("블루 팀");
  await expect(page.locator(".draft-studio h2 .red").first()).toHaveText("레드 팀");
});

test("'프로팀 불러오기' loads two different pro teams and '커스텀 팀으로' goes back", async ({ page }) => {
  await page.goto(root);
  await expect(loadPro(page)).toBeEnabled({ timeout: 45_000 });
  await loadPro(page).click();
  const blueName = (await blueTrigger(page).locator("strong").innerText()).trim();
  const redName = (await redTrigger(page).locator("strong").innerText()).trim();
  for (const name of [blueName, redName]) expect(["블루 팀", "레드 팀", ""]).not.toContain(name);
  expect(blueName).not.toBe(redName);
  await expect(setup(page).getByText(NOTE, { exact: true })).toHaveCount(0);
  await expect(loadPro(page)).toHaveCount(0);

  await backToCustom(page).click();
  await expect(blueTrigger(page)).toHaveAccessibleName("BLUE TEAM: 블루 팀");
  await expect(redTrigger(page)).toHaveAccessibleName("RED TEAM: 레드 팀");
  await expect(loadPro(page)).toBeEnabled();

  // Choosing one pro team in the chooser keeps the other side custom; the note stays while any side is custom.
  await blueTrigger(page).click();
  const dialog = page.getByRole("dialog", { name: "BLUE TEAM", exact: true });
  await dialog.getByRole("button", { name: "전체", exact: true }).click();
  await expect(dialog.locator(".team-choice-grid strong").filter({ hasText: /^(블루|레드) 팀$/ })).toHaveCount(0);
  const choice = dialog.locator(".team-choice-grid button").first();
  const chosen = (await choice.locator("strong").innerText()).trim();
  await choice.click();
  await expect(blueTrigger(page)).toHaveAccessibleName(`BLUE TEAM: ${chosen}`);
  await expect(redTrigger(page)).toHaveAccessibleName("RED TEAM: 레드 팀");
  await expect(setup(page).getByRole("note").filter({ hasText: NOTE })).toHaveCount(1);
  await expect(loadPro(page)).toHaveCount(0);
  await expect(backToCustom(page)).toBeEnabled();
});

// Cross-review 1 (F10): same-team fallback, buttons locked while a board is in progress, earlier pro saves restore.
test("choosing the other side's pro team moves that side back to its own custom team", async ({ page }) => {
  await page.goto(root);
  await expect(loadPro(page)).toBeEnabled({ timeout: 45_000 });
  await blueTrigger(page).click();
  const blueDialog = page.getByRole("dialog", { name: "BLUE TEAM", exact: true });
  await blueDialog.getByRole("button", { name: "전체", exact: true }).click();
  const choice = blueDialog.locator(".team-choice-grid button").first();
  const chosen = (await choice.locator("strong").innerText()).trim();
  await choice.click();
  await expect(blueTrigger(page)).toHaveAccessibleName(`BLUE TEAM: ${chosen}`);
  // The same pro team on RED: BLUE falls back to '블루 팀' (its own custom team), never to the same team twice.
  await redTrigger(page).click();
  const redDialog = page.getByRole("dialog", { name: "RED TEAM", exact: true });
  await redDialog.getByRole("button", { name: "전체", exact: true }).click();
  await redDialog.locator(".team-choice-grid button").filter({ has: page.locator("strong", { hasText: new RegExp(`^${chosen.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) }) }).first().click();
  await expect(redTrigger(page)).toHaveAccessibleName(`RED TEAM: ${chosen}`);
  await expect(blueTrigger(page)).toHaveAccessibleName("BLUE TEAM: 블루 팀");
  await expect(setup(page).getByRole("note").filter({ hasText: NOTE })).toHaveCount(1);
});

test("with a board in progress the team shortcuts and choosers are locked", async ({ page }) => {
  await page.goto(root);
  await enterDraftWorkspace(page, { customTeams: true });
  await page.locator(".draft-picker-grid button:not(:disabled)").first().click();
  await page.locator(".draft-lock-in").getByRole("button", { name: /^(밴|픽) 확정$/ }).click();
  await expect(page.locator(".draft-turn-progress")).toHaveAttribute("value", "1");
  await page.getByRole("button", { name: "팀 선택으로", exact: true }).click();
  // Switching teams would throw away the current board: both shortcuts and both choosers are disabled.
  await expect(loadPro(page)).toBeDisabled();
  await expect(blueTrigger(page)).toBeDisabled();
  await expect(redTrigger(page)).toBeDisabled();
});

test("a pro board save (what every save made before LM29 holds) restores as pro teams, not the custom default", async ({ page }) => {
  await page.goto(root);
  await expect(loadPro(page)).toBeEnabled({ timeout: 45_000 });
  await loadPro(page).click();
  const blueName = (await blueTrigger(page).locator("strong").innerText()).trim();
  const redName = (await redTrigger(page).locator("strong").innerText()).trim();
  await enterDraftWorkspace(page);
  await page.locator(".draft-picker-grid button:not(:disabled)").first().click();
  await page.locator(".draft-lock-in").getByRole("button", { name: /^(밴|픽) 확정$/ }).click();
  await expect(page.locator(".draft-turn-progress")).toHaveAttribute("value", "1");
  await page.reload();
  await expect(page.getByRole("button", { name: "팀 선택으로", exact: true })).toBeVisible({ timeout: 45_000 });
  await expect(page.locator(".draft-turn-progress")).toHaveAttribute("value", "1");
  await expect(page.locator(".draft-studio h2 .blue").first()).toHaveText(blueName);
  await expect(page.locator(".draft-studio h2 .red").first()).toHaveText(redName);
});

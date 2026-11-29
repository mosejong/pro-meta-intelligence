import { test, expect } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { enterDraftWorkspace, showPanel } from "./studio-panels.mjs";

// Draft A/B comparison kept on this device under a name → reload → reopened read-only (same replay as the JSON
// file). Opening must not change the current draft, roster, roles or baseline A.
const ROLES = ["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"];
const captures = new URL("../../../docs/captures/2026-11-29-comparison-library/", import.meta.url);

test("name a finished A/B comparison, reload, and reopen it read-only without touching the current work", async ({ page }, testInfo) => {
  test.setTimeout(150_000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("/pro-meta-intelligence/draft/");
  await enterDraftWorkspace(page);
  await expect(page.locator(".draft-stage")).not.toHaveAttribute("inert", "");
  for (let turn = 1; turn <= 20; turn++) {
    await page.locator(".draft-picker-grid button:not(:disabled)").first().click();
    await page.locator(".draft-lock-in").getByRole("button", { name: /^(밴|픽) 확정$/ }).click();
    await expect(page.locator(".draft-turn-progress")).toHaveAttribute("value", String(turn));
  }
  await showPanel(page, "ROSTER");
  const roster = page.locator(".roster-workshop");
  if ((await roster.getAttribute("open")) === null) await roster.locator("> summary").click();
  const rosterSlot = (side, role) => page.locator(`.roster-team.${side} li[data-role="${role}"] select`);
  const used = new Set();
  for (const side of ["blue", "red"]) for (const role of ROLES) {
    let value = await rosterSlot(side, role).inputValue();
    if (!value) {
      const options = await rosterSlot(side, role).locator("option").evaluateAll(nodes => nodes.map(n => n.value).filter(Boolean));
      value = options.find(v => !used.has(JSON.parse(v)[1]));
      await rosterSlot(side, role).selectOption(value);
    }
    used.add(JSON.parse(value)[1]);
  }
  await showPanel(page, "SIMULATION");
  const roleSlot = (side, role) => page.locator(`.simulation-readiness-team.${side} li[data-role="${role}"] select`);
  const champions = {};
  for (const side of ["blue", "red"]) for (const [i, role] of ROLES.entries()) {
    await roleSlot(side, role).selectOption({ index: i + 1 });
    champions[`${side}.${role}`] = await roleSlot(side, role).inputValue();
  }
  await showPanel(page, "COMPARISON");
  const comparison = page.getByRole("region", { name: "드래프트 A/B 비교", exact: true });
  const library = comparison.locator(".draft-comparison-library");
  await expect(library.locator("h3")).toContainText("0/5");
  await expect(library.getByRole("button", { name: "이 비교 보관", exact: true })).toBeDisabled();
  await comparison.getByRole("button", { name: "현재 완료 드래프트를 기준 A로 고정", exact: true }).click();
  // B: swap two blue roles.
  await showPanel(page, "SIMULATION");
  await roleSlot("blue", "TOP").selectOption(champions["blue.JUNGLE"]);
  await showPanel(page, "COMPARISON");
  await expect(comparison.locator(':scope > .draft-comparison-body [data-role-diff="changed"]')).toBeVisible();
  await library.getByLabel("비교 이름", { exact: true }).fill("블루 탑·정글 교환");
  await library.getByRole("button", { name: "이 비교 보관", exact: true }).click();
  await expect(library.getByRole("status")).toContainText("“블루 탑·정글 교환” 비교를 이 기기에 보관했습니다");
  await expect(library.locator("h3")).toContainText("1/5");
  // Same name again is refused before anything is written.
  await library.getByLabel("비교 이름", { exact: true }).fill(" 블루 탑·정글 교환 ");
  await expect(library.getByRole("alert")).toContainText("같은 이름");
  await expect(library.getByRole("button", { name: "이 비교 보관", exact: true })).toBeDisabled();

  // Reload: baseline A (memory only) is gone; the saved comparison is still listed.
  await page.reload();
  await enterDraftWorkspace(page);
  await showPanel(page, "COMPARISON");
  await expect(comparison).toContainText("기준 A가 없습니다");
  const item = library.locator(".draft-comparison-library-list li").filter({ hasText: "블루 탑·정글 교환" });
  await expect(item).toHaveCount(1);
  await expect(library.locator("h3")).toContainText("1/5");
  const progressBefore = await page.locator(".draft-turn-progress").getAttribute("value");
  await showPanel(page, "SIMULATION");
  const rolesBefore = {};
  for (const side of ["blue", "red"]) for (const role of ROLES) rolesBefore[`${side}.${role}`] = await roleSlot(side, role).inputValue();
  await showPanel(page, "COMPARISON");
  await item.getByRole("button", { name: "블루 탑·정글 교환 비교 열기", exact: true }).click();
  const replay = comparison.locator(".draft-comparison-replay");
  await expect(replay.getByRole("status").first()).toContainText("보관함 · 블루 탑·정글 교환");
  await expect(replay.getByRole("status").first()).toContainText("읽기 전용");
  await expect(replay.locator('[data-role-diff="changed"]').first()).toBeVisible();
  await replay.scrollIntoViewIfNeeded();
  await page.screenshot({ path: fileURLToPath(new URL(`${testInfo.project.name}-reopened.png`, captures)) });
  // Nothing in the studio changed.
  await expect(comparison).toContainText("기준 A가 없습니다");
  await expect(page.locator(".draft-turn-progress")).toHaveAttribute("value", progressBefore);
  await showPanel(page, "SIMULATION");
  for (const side of ["blue", "red"]) for (const role of ROLES) await expect(roleSlot(side, role)).toHaveValue(rolesBefore[`${side}.${role}`]);
  // Delete needs a second, explicit confirmation.
  await showPanel(page, "COMPARISON");
  await item.getByRole("button", { name: "블루 탑·정글 교환 비교 삭제", exact: true }).click();
  await expect(library.locator("h3")).toContainText("1/5");
  await item.getByRole("button", { name: "블루 탑·정글 교환 비교 삭제 확인", exact: true }).click();
  await expect(library.locator("h3")).toContainText("0/5");
  expect(errors).toEqual([]);
});

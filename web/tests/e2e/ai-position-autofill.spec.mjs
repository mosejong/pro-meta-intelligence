import { test, expect } from "@playwright/test";
import { enterDraftForReview } from "./enter-draft-review.mjs";
import { showPanel, enterDraftWorkspace } from "./studio-panels.mjs";

// LM28: a confirmed pick gets an AI-recommended line right away (small 'AI 추천' mark), a user change removes the
// mark, picks never wait in a '미배정' list, and the simulation tab's ten roles are the same lines.
const root = "/pro-meta-intelligence/";
const roles = ["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"];
const board = (page, side) => page.locator(`.draft-position-board[aria-label="${side === "blue" ? "블루" : "레드"} 포지션 배정"]`);
const cards = (page, side) => board(page, side).locator(":scope > article[data-champion-id]");
const progress = (page) => page.locator(".draft-turn-progress");
const available = (page) => page.locator(".draft-picker-grid button:not(:disabled)");
const confirm = (page) => page.locator(".draft-lock-in").getByRole("button", { name: /^(밴|픽) 확정$/ });
const readinessRole = (page, side, role) => page.locator(`.simulation-readiness-team.${side} li[data-role="${role}"]`);

async function advance(page, target) {
  while (Number(await progress(page).getAttribute("value")) < target) {
    const before = Number(await progress(page).getAttribute("value"));
    await available(page).first().click();
    await confirm(page).click();
    await expect(progress(page)).toHaveAttribute("value", String(before + 1));
  }
}

test("confirmed picks get AI-recommended lines at once; a change drops the mark; readiness reuses the lines", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(root);
  await enterDraftWorkspace(page);
  await enterDraftForReview(page);
  await expect(board(page, "blue")).toBeVisible();
  // Standard order: turn 7 is blue's first pick, turns 8–9 red's first two.
  await advance(page, 9);
  await expect(cards(page, "blue")).toHaveCount(1);
  await expect(cards(page, "red")).toHaveCount(2);
  for (const side of ["blue", "red"]) {
    await expect(board(page, side).locator(".draft-position-unassigned")).toHaveCount(0);
    await expect(cards(page, side).locator(".draft-position-ai")).toHaveCount(await cards(page, side).count());
    for (const value of await cards(page, side).locator("select").evaluateAll(list => list.map(s => s.value))) expect(roles).toContain(value);
  }
  // A user change: that line is the user's now (no mark), shown as '· 배정'.
  const first = cards(page, "blue").first();
  const id = await first.getAttribute("data-champion-id");
  const current = await first.locator("select").inputValue();
  const other = roles.find(role => role !== current);
  await first.locator("select").selectOption(other);
  const moved = board(page, "blue").locator(`article[data-champion-id="${id}"]`);
  await expect(moved.locator("select")).toHaveValue(other);
  await expect(moved.locator(".draft-position-ai")).toHaveCount(0);
  await expect(moved.locator(".draft-position-copy")).toContainText(" · 배정");

  await advance(page, 20);
  const shown = {};
  for (const side of ["blue", "red"]) {
    await expect(cards(page, side)).toHaveCount(5);
    await expect(board(page, side).locator(".draft-position-empty, .draft-position-unassigned")).toHaveCount(0);
    await expect(board(page, side).locator(".draft-position-confirm")).toBeEnabled();
    shown[side] = await cards(page, side).evaluateAll(list => list.map(card => ({
      role: card.querySelector("select").value, id: card.dataset.championId, ai: !!card.querySelector(".draft-position-ai"),
    })));
  }
  expect(shown.blue.filter(item => !item.ai)).toEqual([{ role: other, id, ai: false }]);
  expect(shown.red.every(item => item.ai)).toBe(true);
  await showPanel(page, "SIMULATION");
  for (const side of ["blue", "red"]) for (const item of shown[side]) {
    await expect(readinessRole(page, side, item.role).locator("select")).toHaveValue(item.id);
    if (item.ai) await expect(readinessRole(page, side, item.role)).toHaveAttribute("data-ai-recommended", "true");
    else await expect(readinessRole(page, side, item.role)).not.toHaveAttribute("data-ai-recommended", "true");
  }
  await showPanel(page, "DRAFT");
  expect(errors).toEqual([]);
});

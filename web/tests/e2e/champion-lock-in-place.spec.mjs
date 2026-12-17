import { test, expect } from "@playwright/test";
import { enterDraftWorkspace } from "./studio-panels.mjs";

// LM27: by default a banned/picked champion stays in its grid slot as a grey LOCK card
// (the grid no longer shifts under the pointer). Turning the filter on hides it as before.
const root = "/pro-meta-intelligence/";
const progress = (page) => page.locator(".draft-turn-progress");
const grid = (page) => page.locator(".draft-picker-grid button");
const filter = (page) => page.getByRole("checkbox", { name: "선택 가능한 챔피언만", exact: true });
const confirm = (page) => page.locator(".draft-lock-in").getByRole("button", { name: /^(밴|픽) 확정$/ });

test("a banned champion stays in place as a disabled LOCK card until the filter is turned on", async ({ page }) => {
  await page.goto(root);
  await enterDraftWorkspace(page);
  await expect(page.locator(".draft-stage")).not.toHaveAttribute("inert", "");
  await expect(filter(page)).not.toBeChecked();
  await expect(grid(page).first()).toBeEnabled();

  const total = await grid(page).count();
  expect(total).toBeGreaterThan(2);
  const index = 1; // not the first card: the slot must not be taken by its neighbour afterwards
  const target = grid(page).nth(index);
  const name = (await target.locator("span").textContent()) ?? "";
  expect(name).not.toBe("");
  const nextName = await grid(page).nth(index + 1).locator("span").textContent();
  await target.click();
  await confirm(page).click();
  await expect(progress(page)).toHaveAttribute("value", "1");

  // Filter off (default): same count, same slot, disabled, grey LOCK badge.
  await expect(grid(page)).toHaveCount(total);
  const slot = grid(page).nth(index);
  await expect(slot.locator("span")).toHaveText(name);
  await expect(slot).toBeDisabled();
  await expect(slot.locator("b")).toHaveText("LOCK");
  expect(await slot.evaluate((el) => getComputedStyle(el).filter)).toContain("grayscale");
  await expect(grid(page).nth(index + 1).locator("span")).toHaveText(nextName ?? "");
  await expect(page.locator(".draft-picker-filter [role=status]")).toContainText(String(total));

  // Filter on: the locked champion is hidden as before.
  await filter(page).check();
  await expect(grid(page)).toHaveCount(total - 1);
  await expect(grid(page).filter({ has: page.getByText(name, { exact: true }) })).toHaveCount(0);
  await expect(page.locator(".draft-picker-grid button:disabled")).toHaveCount(0);

  // Filter off again: back in its slot.
  await filter(page).uncheck();
  await expect(grid(page)).toHaveCount(total);
  await expect(grid(page).nth(index).locator("span")).toHaveText(name);
  await expect(grid(page).nth(index)).toBeDisabled();
});

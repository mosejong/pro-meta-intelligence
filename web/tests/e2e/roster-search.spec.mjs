import { test, expect } from "@playwright/test";
import { enterDraftWorkspace, showPanel } from "./studio-panels.mjs";

// LM35: 선수·로스터 탭 팀·선수 이름 검색.
const root = "/pro-meta-intelligence/";
const roster = (page) => page.locator("details.roster-workshop");
const search = (page) => roster(page).getByRole("searchbox");
const hint = (page) => roster(page).locator(".roster-search-hint");
const slot = (page, side, role) => page.locator(`.roster-team.${side} li[data-role="${role}"] select`);

test("team and player names are found case-insensitively, partially, and no-match shows a guide", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(root);
  await enterDraftWorkspace(page);
  await showPanel(page, "ROSTER");
  if ((await roster(page).getAttribute("open")) === null) await roster(page).locator("> summary").click();
  await expect(slot(page, "blue", "TOP")).toBeEnabled();
  await expect(hint(page)).toHaveAttribute("data-roster-search", "EMPTY_QUERY");

  // A player currently in the blue roster (fresh browser: the observed lineup, so the slot is the
  // player's observed role), searched by the case-swapped name.
  let role = null;
  for (const candidate of ["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"]) {
    if (await slot(page, "blue", candidate).inputValue()) { role = candidate; break; }
  }
  expect(role).not.toBeNull();
  const label = await slot(page, "blue", role).evaluate((select) => select.selectedOptions[0]?.textContent ?? "");
  const name = label.split(" · ")[0];
  expect(name.length).toBeGreaterThan(0);
  // Whole name (case-swapped) keeps the hit inside the 30-row cap; partial matching is covered by the unit test.
  const swapped = [...name].map((char) => char === char.toLowerCase() ? char.toUpperCase() : char.toLowerCase()).join("");
  await search(page).fill(swapped);
  await expect(hint(page)).toHaveAttribute("data-roster-search", "MATCH");
  const key = await slot(page, "blue", role).inputValue();
  // JSON string quoting (\" and \\) is also valid CSS string quoting for the key.
  const row = roster(page).locator(`.roster-search-results li[data-player-key=${JSON.stringify(key)}]`);
  await expect(row).toBeVisible();
  await expect(row.getByRole("button", { name: /^블루 .*에 있음$/ })).toBeDisabled();

  // Team name search lists that team's players.
  const redName = (await page.locator(".roster-team.red h3").textContent()).replace(/^RED/, "");
  await search(page).fill(redName.toUpperCase());
  await expect(hint(page)).toHaveAttribute("data-roster-search", "MATCH");
  await expect(roster(page).locator(".roster-search-results li").filter({ hasText: redName }).first()).toBeVisible();

  // No match: guide text, no list, slots unchanged.
  const before = await slot(page, "blue", role).inputValue();
  await search(page).fill("없는이름zzqx");
  await expect(hint(page)).toHaveAttribute("data-roster-search", "NO_MATCH");
  await expect(hint(page)).toContainText("맞는 팀·선수가 없습니다");
  await expect(roster(page).locator(".roster-search-results")).toHaveCount(0);
  await expect(slot(page, "blue", role)).toHaveValue(before);

  // Clearing goes back to the guide.
  await search(page).fill("");
  await expect(hint(page)).toHaveAttribute("data-roster-search", "EMPTY_QUERY");
  expect(errors).toEqual([]);
});

test("the '넣기' button moves a found player through the same checks as the slot select", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(root);
  await enterDraftWorkspace(page);
  await showPanel(page, "ROSTER");
  if ((await roster(page).getAttribute("open")) === null) await roster(page).locator("> summary").click();
  await expect(slot(page, "blue", "TOP")).toBeEnabled();

  // A red player in its observed slot (fresh browser: observed lineup).
  let role = null;
  for (const candidate of ["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"]) {
    if (await slot(page, "red", candidate).inputValue()) { role = candidate; break; }
  }
  expect(role).not.toBeNull();
  const key = await slot(page, "red", role).inputValue();
  const name = (await slot(page, "red", role).evaluate((select) => select.selectedOptions[0]?.textContent ?? "")).split(" · ")[0];
  const blueBefore = await slot(page, "blue", role).inputValue();
  await search(page).fill(name);
  const row = roster(page).locator(`.roster-search-results li[data-player-key=${JSON.stringify(key)}]`);
  await expect(row).toBeVisible();
  await expect(row.getByRole("button", { name: /^레드 .*에 있음$/ })).toBeDisabled();
  await row.getByRole("button", { name: /^블루 .*에 넣기$/ }).click();

  // Same result as choosing in the blue select: target slot set, old red slot emptied, move notice, device copy saved.
  await expect(slot(page, "blue", role)).toHaveValue(key);
  await expect(slot(page, "red", role)).toHaveValue("");
  expect(blueBefore).not.toBe(key);
  await expect(roster(page).getByRole("status").filter({ hasText: "옮겼습니다" })).toBeVisible();
  await expect(roster(page).getByRole("status").filter({ hasText: "이 기기에 가상 로스터 저장됨" })).toBeVisible();
  // The result row now shows the player as already in the blue slot.
  await expect(row.getByRole("button", { name: /^블루 .*에 있음$/ })).toBeDisabled();
  await expect(row.getByRole("button", { name: /^레드 .*에 넣기$/ })).toBeEnabled();
  expect(errors).toEqual([]);
});

import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { enterDraftWorkspace } from "./studio-panels.mjs";

// P3 entry gap: the draft board shows observation-based position suggestions, but the simulation input only used
// assigned roles, so "가정 시뮬레이션 준비" opened an empty role table. The readiness panel now offers those suggestions
// per team and applies them only on an explicit click (the same as choosing them on the draft board).
const root = "/pro-meta-intelligence/";
const captures = new URL("../../../docs/captures/2026-11-29-position-suggestion/", import.meta.url);
const ROLES = ["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"];
// Standard order for a BLUE-first set: [side, kind] per turn.
const ORDER = ["BB", "RB", "BB", "RB", "BB", "RB", "BP", "RP", "RP", "BP", "BP", "RP", "RB", "BB", "RB", "BB", "RP", "BP", "BP", "RP"];

/** Per team, one champion per role that the team's public records show in exactly that one role. */
function singleRoleLineup(team, taken) {
  const hints = new Map();
  const add = (id, raw, count) => {
    const role = raw === "ADC" ? "BOTTOM" : raw;
    if (!(count > 0) || !ROLES.includes(role)) return;
    const key = id.toLowerCase();
    if (!hints.has(key)) hints.set(key, { id, roles: new Set() });
    hints.get(key).roles.add(role);
  };
  for (const row of team.priority_picks ?? []) add(row.champion_id, row.role, row.game_count);
  for (const player of team.player_profiles ?? []) for (const row of player.champions) add(row.champion_id, player.role, row.game_count);
  const lineup = {};
  for (const role of ROLES) {
    const found = [...hints.values()].find(({ id, roles }) => roles.size === 1 && roles.has(role) && /^[A-Za-z]+$/.test(id) && !taken.has(id.toLowerCase()));
    if (!found) return null;
    lineup[role] = found.id; taken.add(found.id.toLowerCase());
  }
  return lineup;
}

test("a finished draft's observed position suggestions can be taken into the simulation input with one click per team", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const report = JSON.parse(await readFile(new URL("../../public/feed/current.json", import.meta.url), "utf8"));
  await page.goto(root);
  await expect(page.getByRole("button", { name: "밴픽 시작", exact: true })).toBeEnabled({ timeout: 45_000 });
  await enterDraftWorkspace(page);
  // Read the teams in play from the board (the default pair is not necessarily the feed's first two teams).
  const teamOf = async side => {
    const name = await page.locator(`.draft-team-column.${side} > header h2`).innerText();
    return report.opponent_prep.teams.find(t => t.team_name === name);
  };
  const [blue, red] = [await teamOf("blue"), await teamOf("red")];
  expect(blue && red).toBeTruthy();
  const taken = new Set();
  const lineups = { B: singleRoleLineup(blue, taken), R: singleRoleLineup(red, taken) };
  test.skip(!lineups.B || !lineups.R, "the current feed has no single-role lineup for both default teams");
  const planned = new Set([...Object.values(lineups.B), ...Object.values(lineups.R)]);
  const queue = { B: ROLES.map(role => lineups.B[role]), R: ROLES.map(role => lineups.R[role]) };
  const progress = page.locator(".draft-turn-progress");
  for (const [index, turn] of ORDER.entries()) {
    const grid = page.locator(".draft-picker-grid button:not(:disabled)");
    const target = turn[1] === "P" ? queue[turn[0]].shift()
      // A ban takes the first available champion that is not one of the planned picks.
      : await grid.evaluateAll((buttons, keep) => buttons.map(b => b.querySelector("img")?.getAttribute("src")?.match(/\/([^/]+)\.png$/)?.[1]).find(id => id && !keep.includes(id)), [...planned]);
    await grid.filter({ has: page.locator(`img[src$="/${target}.png"]`) }).first().click();
    await page.locator(".draft-lock-in").getByRole("button", { name: turn[1] === "P" ? "픽 확정" : "밴 확정", exact: true }).click();
    await expect(progress).toHaveAttribute("value", String(index + 1));
  }
  const result = page.getByRole("region", { name: "이번 밴픽 리포트", exact: true });
  await expect(result).toBeVisible();
  await expect(result.locator("h4", { hasText: "양 팀 기록에 겹치는 픽" }).first()).toHaveText("양 팀 기록에 겹치는 픽");
  // The board already suggests every position, but nothing is assigned yet.
  await expect(page.getByLabel("블루 포지션 배정")).toContainText("관측 제안");
  await result.getByRole("button", { name: "가정 시뮬레이션 준비", exact: true }).click();
  const ready = page.locator("details.simulation-readiness");
  await expect(ready.getByRole("status").filter({ hasText: "입력 준비 완료" })).toHaveCount(0);
  for (const side of ["blue", "red"]) {
    for (const role of ROLES) await expect(ready.locator(`.simulation-readiness-team.${side} li[data-role="${role}"] select`)).toHaveValue("");
  }
  const suggestion = ready.locator(".simulation-readiness-suggestion");
  await expect(suggestion).toHaveCount(2);
  await expect(suggestion.first()).toContainText("실력·효과 판단이 아니며");
  await suggestion.first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: fileURLToPath(new URL(`${testInfo.project.name}-1-offered.png`, captures)) });
  // Blue only: red stays as it was until its own button is clicked.
  await ready.locator(".simulation-readiness-team.blue").getByRole("button", { name: "제안 5개 그대로 쓰기", exact: true }).click();
  for (const role of ROLES) {
    await expect(ready.locator(`.simulation-readiness-team.blue li[data-role="${role}"] select`)).not.toHaveValue("");
    await expect(ready.locator(`.simulation-readiness-team.red li[data-role="${role}"] select`)).toHaveValue("");
  }
  await expect(ready.locator(".simulation-readiness-team.blue .simulation-readiness-suggestion")).toHaveCount(0);
  await ready.locator(".simulation-readiness-team.red").getByRole("button", { name: "제안 5개 그대로 쓰기", exact: true }).click();
  await expect(ready.getByRole("status").filter({ hasText: "입력 준비 완료" })).toBeVisible();
  await expect(ready.locator(".simulation-readiness-suggestion")).toHaveCount(0);
  // The applied roles are ordinary assignments: the draft board now shows them as assigned, and they stay editable.
  const top = ready.locator(`.simulation-readiness-team.red li[data-role="TOP"] select`);
  const jungle = ready.locator(`.simulation-readiness-team.red li[data-role="JUNGLE"] select`);
  const [topValue, jungleValue] = [await top.inputValue(), await jungle.inputValue()];
  await top.selectOption(jungleValue);
  await expect(top).toHaveValue(jungleValue);
  await expect(jungle).toHaveValue(topValue); // the existing role move swaps the two picks
  await top.selectOption(topValue);
  await expect(jungle).toHaveValue(jungleValue);
  await expect(ready.getByRole("status").filter({ hasText: "입력 준비 완료" })).toBeVisible();
  await ready.scrollIntoViewIfNeeded();
  await page.screenshot({ path: fileURLToPath(new URL(`${testInfo.project.name}-2-applied.png`, captures)) });
});

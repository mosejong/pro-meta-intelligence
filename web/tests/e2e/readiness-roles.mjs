import { expect } from "@playwright/test";
import { showPanel } from "./studio-panels.mjs";

const ROLES = ["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"];
const slots = (page, side) => page.locator(`.simulation-readiness-team.${side} li[data-role] select`);
const roleSlot = (page, side, role) => page.locator(`.simulation-readiness-team.${side} li[data-role="${role}"] select`);
const shown = (page, side) => slots(page, side).evaluateAll(list => list.map(select => ({ role: select.closest("li")?.dataset.role ?? "", value: select.value })));

/**
 * LM41b: since LM28 every confirmed pick gets an AI-recommended line, so a completed draft starts with all ten
 * readiness roles filled. Flows that test the "roles missing" path first clear them the way a user does: choosing
 * '챔피언 선택' (empty) in the simulation-readiness tab. A pick the user cleared is never recommended again (LM28),
 * but the remaining AI picks may move to another line, so each step clears whichever slot is still filled and waits
 * for the filled count to drop. Bounded: at most five clears per team; ends with all ten slots empty.
 */
export async function clearReadinessRoles(page) {
  await showPanel(page, "SIMULATION");
  const ready = page.locator("details.simulation-readiness");
  if ((await ready.getAttribute("open")) === null) await ready.locator("> summary").click();
  for (const side of ["blue", "red"]) {
    await expect(slots(page, side)).toHaveCount(ROLES.length);
    for (let step = 0; step < ROLES.length; step += 1) {
      const filled = (await shown(page, side)).filter(item => item.value !== "");
      if (!filled.length) break;
      expect(ROLES).toContain(filled[0].role);
      await roleSlot(page, side, filled[0].role).selectOption("");
      await expect.poll(async () => (await shown(page, side)).filter(item => item.value !== "").length).toBeLessThan(filled.length);
    }
  }
  for (const side of ["blue", "red"]) for (const role of ROLES) await expect(roleSlot(page, side, role)).toHaveValue("");
}

/** The ten readiness values must be the team's five picks, each on exactly one line (LM28 AI recommendation). */
export async function expectReadinessRolesArePicks(page) {
  for (const side of ["blue", "red"]) {
    const select = slots(page, side);
    await expect(select).toHaveCount(ROLES.length);
    const picks = await select.first().locator('option:not([value=""])').evaluateAll(list => list.map(option => option.value));
    expect(picks).toHaveLength(ROLES.length);
    await expect.poll(async () => (await shown(page, side)).map(item => item.value).sort()).toEqual([...picks].sort());
  }
}

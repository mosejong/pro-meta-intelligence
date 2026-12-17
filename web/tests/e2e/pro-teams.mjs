import { expect } from "@playwright/test";

/**
 * LM29: the setup opens with the custom '블루 팀' vs '레드 팀'. Tests written for the earlier pro default
 * (largest public sample first) call this to load that same matchup the way a user does: one click on
 * '프로팀 불러오기'. It does nothing when the button is absent (a pro team is already chosen, saved work
 * or a deep link restored a board), so it never changes a board the test set up itself.
 */
export async function loadProTeamsIfCustom(page) {
  const button = page.locator(".draft-flow-setup").getByRole("button", { name: "프로팀 불러오기", exact: true });
  if ((await button.count()) !== 1 || !(await button.isVisible()) || !(await button.isEnabled({ timeout: 1_000 }).catch(() => false))) return false;
  await button.click();
  await expect(button).toHaveCount(0);
  return true;
}

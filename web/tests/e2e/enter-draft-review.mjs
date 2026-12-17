import { expect } from "@playwright/test";
import { loadProTeamsIfCustom } from "./pro-teams.mjs";

/**
 * Follow the visible user flow; restored/deep-linked boards may already be open.
 * The draft step is recognised by its "팀 선택으로" control (as in studio-panels.mjs), not by an
 * enabled share button: sharing is legitimately disabled while an incoming link preview is open
 * or the board cannot be encoded, and that is not a loading state.
 * LM29: on the custom-team default it first clicks '프로팀 불러오기' (the earlier pro default) unless
 * `customTeams: true` keeps '블루 팀' vs '레드 팀'.
 */
export async function enterDraftForReview(page, { customTeams = false } = {}) {
  const back = page.getByRole("button", { name: "팀 선택으로", exact: true });
  const setup = page.locator(".draft-flow-setup");
  const begin = setup.getByRole("button", { name: /^밴픽 (시작|이어가기)$/ });
  await expect.poll(async () => {
    if (await back.isVisible()) return "DRAFT";
    // isEnabled() waits for its element: a restored/deep-linked board leaves setup right after load, so the
    // start button can vanish between the two calls and a waiting check would hang the whole poll. Read it
    // only while it exists, with a bounded read (a vanished button counts as "not yet", and the poll retries).
    if (await setup.isVisible() && await begin.count() === 1 && await begin.isEnabled({ timeout: 1_000 }).catch(() => false)) return "SETUP";
    return "LOADING";
  }, { timeout: 45_000 }).not.toBe("LOADING"); // local restore can be slow under parallel test load
  if (!(await back.isVisible())) {
    if (!customTeams) await loadProTeamsIfCustom(page);
    await begin.click();
  }
  await expect(back).toBeVisible();
  await expect(page.locator(".draft-stage")).not.toHaveAttribute("inert", "");
}

import { test, expect } from "@playwright/test";
import { enterDraftForReview } from "./enter-draft-review.mjs";
import { showPanel } from "./studio-panels.mjs";

// Codex static review of 88ac3b9 (UI findings 2 and 3), as browser regressions:
// 2. a save whose observation check is still running must not attach a preparation that was withdrawn meanwhile;
// 3. collapsing and reopening the roster section must not re-run a restore that was already handled.
async function preparedMixedLineup(page) {
  await page.goto("/pro-meta-intelligence/");
  await enterDraftForReview(page);
  await page.locator(".draft-picker-grid button:not(:disabled)").first().click();
  await page.locator(".draft-lock-in").getByRole("button", { name: /^(밴|픽) 확정$/ }).click();
  await showPanel(page, "ROSTER");
  const observation = page.locator("section.roster-observation");
  const season = page.locator("details.season-lineup");
  if (await season.getAttribute("open") === null) await season.locator(":scope > summary").click();
  const response = page.waitForResponse(r => new URL(r.url()).pathname.endsWith("/history/season-player-cards.json"));
  await season.getByRole("button", { name: "시즌 선수 자료 불러오기", exact: true }).click();
  const catalog = await (await response).json();
  const nuguri = catalog.cards.find(c => c.season === 2022 && c.player_name === "Nuguri" && c.role === "TOP");
  await season.getByLabel("BLUE 탑 시즌 선수", { exact: true }).selectOption(nuguri.id);
  await observation.getByRole("checkbox", { name: "사용(기본 꺼짐)" }).check();
  await observation.getByRole("button", { name: "관측 문맥 준비", exact: true }).click();
  const card = observation.locator(".roster-observation-card");
  await expect(card).toContainText("검증된 관측 문맥");
  return { observation, card, status: observation.locator(".roster-observation-status, .roster-observation-card") };
}

test("a preparation withdrawn while the save is verifying it is never attached (save is refused instead)", async ({ page }) => {
  await preparedMixedLineup(page);
  await showPanel(page, "DRAFT");
  const library = page.locator("details.draft-practice-library");
  await library.locator(":scope > summary").click();
  await library.getByLabel("연습 이름", { exact: true }).fill("철회된 준비");
  // Hold the digest the save-time verification awaits, so the withdrawal lands inside that await.
  await page.evaluate(() => {
    const original = crypto.subtle.digest.bind(crypto.subtle);
    window.__holdDigest = new Promise(resolve => { window.__releaseDigest = resolve; });
    crypto.subtle.digest = (...args) => window.__holdDigest.then(() => original(...args));
  });
  await library.getByRole("button", { name: "이 연습 저장", exact: true }).click();
  // Opt-in turned off elsewhere (another tab or the roster panel toggle) while the save is waiting.
  await page.evaluate(() => {
    localStorage.removeItem("pro-meta-roster-observation-context-v1");
    window.dispatchEvent(new Event("pro-meta-observation-flag-change"));
  });
  await page.evaluate(() => window.__releaseDigest());
  await expect(library.getByRole("alert")).toContainText("저장하지 않았습니다");
  // The panel is usable again (busy released) and nothing was added.
  await expect(library.getByRole("button", { name: "이 연습 저장", exact: true })).toBeEnabled();
  await expect(library).not.toContainText("관측 문맥 포함");
  await expect(library.getByRole("button", { name: "철회된 준비 열기", exact: true })).toHaveCount(0);
  const stored = await page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open("pro-meta-practice-library");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const names = [...db.objectStoreNames];
      if (!names.length) { db.close(); resolve([]); return; }
      const all = [];
      const tx = db.transaction(names, "readonly");
      for (const name of names) tx.objectStore(name).getAll().onsuccess = e => all.push(...e.target.result);
      tx.oncomplete = () => { db.close(); resolve(all); };
    };
  }));
  expect(JSON.stringify(stored)).not.toContain("철회된 준비");
});

test("collapsing and reopening the roster section does not re-run a handled restore", async ({ page }) => {
  const { card, status } = await preparedMixedLineup(page);
  const redJungle = page.locator(".roster-team.red select").nth(1);
  const jungleValue = await redJungle.inputValue();
  const otherValue = await redJungle.locator("optgroup").nth(1).locator("option").first().getAttribute("value");
  await showPanel(page, "DRAFT");
  const library = page.locator("details.draft-practice-library");
  await library.locator(":scope > summary").click();
  await library.getByLabel("연습 이름", { exact: true }).fill("접기 복원");
  await library.getByRole("button", { name: "이 연습 저장", exact: true }).click();
  await expect(library).toContainText("관측 문맥 포함");
  await showPanel(page, "ROSTER");
  await redJungle.selectOption(otherValue);
  await showPanel(page, "DRAFT");
  await library.getByRole("button", { name: "접기 복원 열기", exact: true }).click();
  const dialog = library.getByRole("alertdialog");
  if (await dialog.count()) await dialog.getByRole("button", { name: "바꾸기", exact: true }).click();
  await showPanel(page, "ROSTER");
  await expect(card).toContainText("저장된 관측 문맥을 다시 확인해 복원했습니다");
  // The user withdraws the restored preparation (A→B→A on one slot).
  await redJungle.selectOption(otherValue);
  await redJungle.selectOption(jungleValue);
  await expect(status).toContainText("준비된 관측 문맥 없음");
  // Collapse and reopen the section: the panel remounts, but the restore was already handled.
  const workshop = page.locator("details.roster-workshop");
  await workshop.locator(":scope > summary").click();
  await expect(page.locator("section.roster-observation")).toHaveCount(0);
  await workshop.locator(":scope > summary").click();
  const observation = page.locator("section.roster-observation");
  await expect(observation).toBeVisible();
  await page.waitForTimeout(500); // give a (wrong) automatic re-preparation time to finish
  await expect(observation.locator(".roster-observation-status, .roster-observation-card")).toContainText("준비된 관측 문맥 없음");
  await expect(observation.locator(".roster-observation-card")).toHaveCount(0);
});

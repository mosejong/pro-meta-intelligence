import { test, expect } from "@playwright/test";
import { showPanel } from "./studio-panels.mjs";
import { loadProTeamsIfCustom } from "./pro-teams.mjs";
import { captureDir, saveCapture } from "./capture-dir.mjs";

// Release acceptance: ONE connected Korean solo-practice journey in a fresh, isolated browser context (automated,
// desktop and mobile width; not a real device or a person). Team choice → CURRENT roster check + one slot change →
// back to the draft → observed-candidate staging + explicit confirm → solo set complete → explicit positions for
// both teams → result → change a pick → finish the later turns → original vs changed comparison → adopt / go back.
// Observations (fallbacks, confirm visibility after staging) are written next to the captures
// (LM41e: Git-ignored scratch folder by default, the tracked record folder only with PMI_UPDATE_CAPTURES=1).
const root = "/pro-meta-intelligence/";
const out = captureDir("2026-12-01-solo-journey");
const ROLES = ["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"];
const progress = page => page.locator(".draft-turn-progress");
const value = async page => Number(await progress(page).getAttribute("value"));
const solo = page => page.getByRole("region", { name: "혼자 밴픽 연습", exact: true });
const lockIn = page => page.locator(".draft-lock-in");
const confirm = page => lockIn(page).getByRole("button", { name: /^(밴|픽) 확정$/ });
const pool = page => page.getByRole("region", { name: "내 배정 선수의 관측 목록", exact: true });
const poolToggle = page => page.getByRole("checkbox", { name: "내 배정 선수의 관측 목록 보기", exact: true });
const result = page => page.getByRole("region", { name: "이번 밴픽 리포트", exact: true });
const compare = page => page.getByRole("region", { name: "원안과 수정안 비교", exact: true });
const turnHeading = page => page.locator(".draft-current-turn h2");

/** Play my (blue) turns until the set is complete; picks follow the role order through the observed list. */
async function playMyTurns(page, log, plan, avoid = new Set()) {
  for (let guard = 0; guard < 40 && (await value(page)) < 20; guard++) {
    const before = await value(page);
    const mine = (await turnHeading(page).textContent()).includes("블루") && (await confirm(page).count()) > 0
      && (await page.locator(".draft-picker-grid button:not(:disabled)").count()) > 0;
    if (!mine) { await expect.poll(() => value(page), { timeout: 15_000 }).toBeGreaterThan(before); continue; }
    const kind = (await pool(page).locator("h3").textContent()).includes("밴 차례") ? "BAN" : "PICK";
    let staged = null, source = "FULL_SEARCH";
    if (kind === "PICK") {
      const role = ROLES[plan.picks.length];
      await pool(page).getByLabel("관측 목록 슬롯", { exact: true }).selectOption(role);
      const usable = pool(page).locator(".draft-pool-candidates button:not(:disabled)");
      const names = await usable.locator("b").allTextContents();
      const index = names.findIndex(name => !avoid.has(name));
      if (index >= 0) {
        await usable.nth(index).click();
        staged = names[index]; source = "OBSERVED_LIST";
      } else {
        const reason = (await pool(page).locator(".draft-pool-empty").getAttribute("data-reason").catch(() => null)) ?? "NO_USABLE_CANDIDATE";
        log.push({ step: "fallback", role, reason });
      }
      plan.picks.push({ role, name: null });
    }
    if (!staged) {
      // Bans (and a pick without a usable observed candidate) use the normal full search, not always the first card.
      const grid = page.locator(".draft-picker-grid button:not(:disabled)");
      const card = grid.nth(Math.min(3 + before, (await grid.count()) - 1));
      staged = (await card.locator("span").textContent()).trim();
      await card.click();
    }
    const inView = () => confirm(page).evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
    // Observed finding: the confirm sits below the full grid, so after staging from the observed list it could be
    // off-screen (mobile width, after a pick-change rewind). Staging from that list must bring it into view.
    let confirmVisible = await inView();
    if (source === "OBSERVED_LIST") confirmVisible = await expect.poll(inView, { timeout: 3_000 }).toBe(true).then(() => true, () => false);
    log.push({ step: "stage", turn: before + 1, kind, source, champion: staged, confirmInViewportAfterStaging: confirmVisible });
    if (kind === "PICK") plan.picks.at(-1).name = staged;
    await expect(lockIn(page)).toContainText(staged);
    await expect(progress(page)).toHaveAttribute("value", String(before)); // staging alone changes nothing
    await confirm(page).click();
    await expect.poll(() => value(page)).toBeGreaterThan(before);
  }
  await expect(progress(page)).toHaveAttribute("value", "20");
}

async function assignPositions(page, side, plan, log) {
  const board = page.getByLabel(`${side} 포지션 배정`, { exact: true });
  if (plan) for (const { role, name } of plan.picks) await board.getByLabel(`${side} ${name} 포지션`, { exact: true }).selectOption(role);
  else {
    // Opponent picks: keep the shown observed suggestions, fill any unassigned pick with a free role, then confirm.
    for (let i = 0; i < 5; i++) {
      const loose = board.locator('section[aria-label$="미배정 PICK"] select');
      if (!(await loose.count())) break;
      const used = await board.locator("select").evaluateAll(list => list.map(s => s.value).filter(Boolean));
      await loose.first().selectOption(ROLES.find(role => !used.includes(role)));
    }
  }
  const confirmButton = board.getByRole("button", { name: `${side} 포지션 확정` });
  if (await confirmButton.isEnabled()) await confirmButton.click();
  const values = await board.locator("select").evaluateAll(list => list.map(s => s.value));
  expect(values.filter(Boolean).sort()).toEqual([...ROLES].sort());
  log.push({ step: "positions", side, roles: values });
}

test("한국어 개인 연습 출시 여정: 팀 → 로스터 → 관측 후보 → 혼자 한 세트 → 포지션 → 결과 → 픽 바꾸기 → 원안 비교", async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  const log = [];
  const errors = []; page.on("pageerror", e => errors.push(e.message));
  const shot = async name => saveCapture(out, `${testInfo.project.name}-${name}.png`, await page.screenshot());

  // 1) Team choice (fresh context: no saved work).
  await page.goto(root);
  const start = page.getByRole("button", { name: "밴픽 시작", exact: true });
  await expect(start).toBeEnabled({ timeout: 45_000 });
  await loadProTeamsIfCustom(page); // LM29: this journey uses pro rosters on both sides
  await page.getByRole("button", { name: /^BLUE TEAM:/ }).click();
  const dialog = page.getByRole("dialog", { name: "BLUE TEAM", exact: true });
  await dialog.getByRole("button", { name: "전체", exact: true }).click();
  const choice = dialog.locator('.team-choice-grid button[aria-pressed="false"]').nth(1);
  const blueName = (await choice.locator("strong").innerText()).trim();
  await choice.click();
  await expect(page.getByRole("button", { name: /^BLUE TEAM:/ })).toContainText(blueName);
  await shot("1-teams");
  await start.click();
  log.push({ step: "teams", blue: blueName });

  // 2) CURRENT roster check + one slot change (a virtual move from another team).
  await showPanel(page, "ROSTER");
  const workshop = page.locator("details.roster-workshop");
  if ((await workshop.getAttribute("open")) === null) await workshop.locator("> summary").click();
  const slot = role => page.locator(`.roster-team.blue li[data-role="${role}"] select`);
  await expect(slot("TOP")).toBeEnabled();
  const current = [];
  for (const role of ROLES) current.push(await slot(role).inputValue());
  expect(current.every(Boolean)).toBe(true);
  const redName = (await page.locator(".roster-team.red h3").textContent()).replace(/^RED/, "");
  const foreign = await slot("SUPPORT").evaluate((select, exclude) => [...select.querySelectorAll("optgroup")].slice(1)
    .filter(group => !group.label.startsWith(`${exclude} `)).flatMap(group => [...group.querySelectorAll("option")])[0]?.value ?? null, redName);
  await slot("SUPPORT").selectOption(foreign);
  await expect(page.locator('.roster-team.blue li[data-role="SUPPORT"]')).toContainText("원관측과 다름");
  await shot("2-roster");
  log.push({ step: "roster", changed: "SUPPORT", virtual: true });

  // 3) Back to the draft: solo, my side blue, automatic opponent, observed list on.
  await showPanel(page, "DRAFT");
  await solo(page).getByLabel("내 진영", { exact: true }).selectOption("BLUE");
  await poolToggle(page).check();
  await solo(page).getByRole("checkbox", { name: "상대 자동 밴픽", exact: true }).check();
  const plan = { picks: [] };
  // First observed pick: capture the staged state before confirming.
  await playMyTurns(page, log, plan);
  const observedPick = log.find(item => item.step === "stage" && item.kind === "PICK" && item.source === "OBSERVED_LIST");
  expect(observedPick, "at least one pick came from the observed list").toBeTruthy();

  // 4) Explicit positions for both teams, then the result.
  await assignPositions(page, "블루", plan, log);
  await assignPositions(page, "레드", null, log);
  await expect(result(page)).toBeVisible();
  await result(page).scrollIntoViewIfNeeded();
  await shot("3-result");
  const originalBlue = await result(page).locator(".draft-result-teams > .blue .draft-result-picks strong").allTextContents();
  const blueRoles = await page.getByLabel("블루 포지션 배정", { exact: true }).locator("select").evaluateAll(list => list.map(s => s.value));

  // 5) Change the MID pick, finish the later turns through the observed list again.
  const mid = plan.picks.findIndex(p => p.role === "MID");
  await result(page).locator(".draft-result-teams > .blue .draft-result-change-pick").nth(mid).click();
  const replay = { picks: plan.picks.slice(0, mid) };
  await playMyTurns(page, log, replay, new Set([plan.picks[mid].name]));
  await expect(compare(page)).toBeVisible();
  await compare(page).locator("summary").click();
  const rows = compare(page).locator(".pick-change-compare-rows > li");
  expect(await rows.count()).toBeGreaterThanOrEqual(1);
  await expect(rows.filter({ hasText: /블루 .* 픽/ }).first().locator('[data-version="a"] [data-assigned]')).not.toHaveAttribute("data-assigned", "none");
  await compare(page).scrollIntoViewIfNeeded();
  await shot("4-compare");
  log.push({ step: "compare", changedSlots: await rows.count() });

  // 6) Desktop adopts, mobile width goes back (both endings covered once).
  if (testInfo.project.name === "desktop") {
    await compare(page).getByRole("button", { name: "수정안 채택(이대로 두기)" }).click();
    await expect(compare(page)).toHaveCount(0);
    expect(await result(page).locator(".draft-result-teams > .blue .draft-result-picks strong").allTextContents()).not.toEqual(originalBlue);
    log.push({ step: "end", action: "adopt" });
  } else {
    await compare(page).getByRole("button", { name: "원래 밴픽으로 돌아가기" }).click();
    await expect(compare(page)).toHaveCount(0);
    expect(await result(page).locator(".draft-result-teams > .blue .draft-result-picks strong").allTextContents()).toEqual(originalBlue);
    expect(await page.getByLabel("블루 포지션 배정", { exact: true }).locator("select").evaluateAll(list => list.map(s => s.value))).toEqual(blueRoles);
    log.push({ step: "end", action: "restore" });
  }
  const hidden = log.filter(item => item.step === "stage" && item.source === "OBSERVED_LIST" && !item.confirmInViewportAfterStaging);
  saveCapture(out, `${testInfo.project.name}-observations.json`, JSON.stringify({ project: testInfo.project.name, viewport: page.viewportSize(), log }, null, 2) + "\n");
  expect(hidden, "confirm visible after every observed-list staging").toEqual([]);
  expect(errors).toEqual([]);
});

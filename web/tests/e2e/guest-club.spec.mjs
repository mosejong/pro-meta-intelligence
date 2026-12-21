import { test, expect } from "@playwright/test";
import { enterDraftWorkspace, showPanel } from "./studio-panels.mjs";

const root = "/pro-meta-intelligence/";
const storageKey = "pro-meta-guest-clubs-v1";
const roles = ["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"];
const club = (page) => page.locator(".guest-club");
const entries = (page) => page.locator(".guest-club-list article");
const slot = (page, side, role) => page.locator(`.roster-team.${side} li[data-role="${role}"] select`);
const progress = (page) => page.locator(".draft-turn-progress");

async function openRoster(page) {
  await showPanel(page, "ROSTER");
  const workshop = page.locator("details.roster-workshop");
  if ((await workshop.getAttribute("open")) === null) await workshop.locator("> summary").click();
  await expect(club(page)).toBeVisible();
  await expect(slot(page, "blue", "TOP")).toBeEnabled();
}

async function openStudioWithDraftTurn(page) {
  await page.goto(root);
  await enterDraftWorkspace(page);
  await expect(page.getByRole("heading", { name: "모의 밴픽", exact: true })).toBeVisible();
  await expect(page.locator(".draft-stage")).not.toHaveAttribute("inert", "");
  await page.locator(".draft-picker-grid button:not(:disabled)").first().click();
  await page.locator(".draft-lock-in").getByRole("button", { name: /^(밴|픽) 확정$/ }).click();
  await expect(progress(page)).toHaveAttribute("value", "1");
  await openRoster(page);
}

async function fillClub(page, name) {
  await club(page).getByLabel("구단 이름", { exact: true }).fill(name);
  const coaches = club(page).locator("details");
  if ((await coaches.getAttribute("open")) === null) await coaches.locator("summary").click();
  await club(page).getByLabel("감독 이름", { exact: true }).fill("게스트 감독");
  await club(page).getByLabel("코치 이름", { exact: true }).fill("게스트 코치");
  await club(page).getByLabel("저장할 진영", { exact: true }).selectOption("BLUE");
}

// LM41d commit record (web/app/guest-club.ts). Opened exactly like the app (version 1, same store),
// so reading it before the first save cannot leave a database the app would not recognise.
const commitDb = "pro-meta-guest-clubs-commit";
const commitRecord = (page, value) => page.evaluate(({ name, value, write }) => new Promise((resolve, reject) => {
  const open = indexedDB.open(name, 1);
  open.onupgradeneeded = () => { if (!open.result.objectStoreNames.contains("commit")) open.result.createObjectStore("commit"); };
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const db = open.result, tx = db.transaction("commit", write ? "readwrite" : "readonly"), store = tx.objectStore("commit");
    const request = write ? store.put(value, "library") : store.get("library");
    tx.oncomplete = () => { db.close(); resolve(write ? null : request.result ?? null); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  };
}), { name: commitDb, value: value ?? null, write: value !== undefined });
const storedNames = (page) => page.evaluate(key => (JSON.parse(localStorage.getItem(key) ?? '{"clubs":[]}').clubs ?? []).map(c => c.name).sort(), storageKey);
const saveButton = (page) => club(page).getByRole("button", { name: "새 구단으로 저장", exact: true });

async function values(page, side) {
  return Promise.all(roles.map((role) => slot(page, side, role).inputValue()));
}

test("guest clubs save a side including empty slots, confirm loads and persist until confirmed deletion", async ({ page }) => {
  await openStudioWithDraftTurn(page);
  const originalTop = await slot(page, "blue", "TOP").inputValue();
  expect(originalTop).not.toBe("");
  await slot(page, "blue", "TOP").selectOption("");
  const savedBlue = await values(page, "blue");
  const originalRed = await values(page, "red");
  await fillClub(page, "게스트 블루 구단");
  await club(page).getByRole("button", { name: "새 구단으로 저장", exact: true }).click();
  await expect(entries(page)).toHaveCount(1);
  const entry = entries(page).filter({ hasText: "게스트 블루 구단" });
  await expect(entry).toContainText("게스트 감독");
  await expect(entry).toContainText("게스트 코치");
  await club(page).screenshot({ path: test.info().outputPath("guest-club-saved.png") });
  await expect(progress(page)).toHaveAttribute("value", "1");

  await slot(page, "blue", "TOP").selectOption(originalTop);
  const mutatedBlue = await values(page, "blue");
  await entry.getByRole("button", { name: "불러오기", exact: true }).click();
  const load = page.getByRole("group", { name: "구단 불러오기 확인", exact: true });
  await expect(load).toBeVisible();
  await load.getByRole("button", { name: "취소", exact: true }).click();
  await expect(load).not.toBeVisible();
  expect(await values(page, "blue")).toEqual(mutatedBlue);
  expect(await values(page, "red")).toEqual(originalRed);
  await expect(progress(page)).toHaveAttribute("value", "1");

  await entry.getByRole("button", { name: "불러오기", exact: true }).click();
  await load.getByRole("button", { name: "불러오기 확정", exact: true }).click();
  await expect(load).not.toBeVisible();
  await expect(slot(page, "blue", "TOP")).toHaveValue("");
  expect(await values(page, "blue")).toEqual(savedBlue);
  expect(await values(page, "red")).toEqual(originalRed);
  await expect(progress(page)).toHaveAttribute("value", "1");

  await page.reload();
  await expect(page.locator(".draft-flow-draft")).toBeVisible();
  await expect(page.locator(".draft-stage")).not.toHaveAttribute("inert", "");
  await openRoster(page);
  await expect(entries(page)).toHaveCount(1);
  await expect(entry).toContainText("게스트 감독");
  await expect(entry).toContainText("게스트 코치");
  await expect(progress(page)).toHaveAttribute("value", "1");
  const stored = await page.evaluate((key) => localStorage.getItem(key), storageKey);
  expect(stored).not.toBeNull();

  await entry.getByRole("button", { name: "삭제", exact: true }).click();
  const deletion = page.getByRole("group", { name: "구단 삭제 확인", exact: true });
  await expect(deletion).toBeVisible();
  await deletion.getByRole("button", { name: "취소", exact: true }).click();
  await expect(deletion).not.toBeVisible();
  await expect(entries(page)).toHaveCount(1);
  expect(await page.evaluate((key) => localStorage.getItem(key), storageKey)).toBe(stored);
  await entry.getByRole("button", { name: "삭제", exact: true }).click();
  await deletion.getByRole("button", { name: "삭제 확정", exact: true }).click();
  await expect(entries(page)).toHaveCount(0);
  expect(await values(page, "blue")).toEqual(savedBlue);
  expect(await values(page, "red")).toEqual(originalRed);
  await expect(progress(page)).toHaveAttribute("value", "1");
  await page.reload();
  await expect(page.locator(".draft-flow-draft")).toBeVisible();
  await expect(page.locator(".draft-stage")).not.toHaveAttribute("inert", "");
  await openRoster(page);
  await expect(entries(page)).toHaveCount(0);
  await expect(progress(page)).toHaveAttribute("value", "1");
});

test("a denied guest club write reports an error without a phantom saved club", async ({ page }) => {
  await page.addInitScript((key) => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (this === window.localStorage && name === key) {
        throw new DOMException("QA injected guest club storage denial", "QuotaExceededError");
      }
      return original.call(this, name, value);
    };
  }, storageKey);
  await openStudioWithDraftTurn(page);
  const before = { blue: await values(page, "blue"), red: await values(page, "red") };
  await fillClub(page, "저장 실패 구단");
  await club(page).getByRole("button", { name: "새 구단으로 저장", exact: true }).click();
  await expect(club(page).getByRole("alert")).toBeVisible();
  await expect(entries(page)).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), storageKey)).toBeNull();
  expect({ blue: await values(page, "blue"), red: await values(page, "red") }).toEqual(before);
  await expect(progress(page)).toHaveAttribute("value", "1");
  await page.reload();
  await expect(page.locator(".draft-flow-draft")).toBeVisible();
  await expect(page.locator(".draft-stage")).not.toHaveAttribute("inert", "");
  await openRoster(page);
  await expect(entries(page)).toHaveCount(0);
});

test("saving never overwrites a corrupted guest club library", async ({ page }) => {
  await openStudioWithDraftTurn(page);
  const corrupted = '{"clubs": [broken guest club library';
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: storageKey, value: corrupted });
  await page.reload();
  await expect(page.locator(".draft-flow-draft")).toBeVisible();
  await expect(page.locator(".draft-stage")).not.toHaveAttribute("inert", "");
  await openRoster(page);
  const before = { blue: await values(page, "blue"), red: await values(page, "red") };
  await fillClub(page, "손상 보존 구단");
  await expect(club(page).getByRole("button", { name: "새 구단으로 저장", exact: true })).toBeDisabled();
  await expect(club(page).getByRole("alert")).toBeVisible();
  await expect(entries(page)).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), storageKey)).toBe(corrupted);
  expect({ blue: await values(page, "blue"), red: await values(page, "red") }).toEqual(before);
  await expect(progress(page)).toHaveAttribute("value", "1");
});

test("two tabs saving together preserve both clubs", async ({ page, context }) => {
  await openStudioWithDraftTurn(page);
  const other = await context.newPage();
  try {
    await other.goto(root); await enterDraftWorkspace(other); await expect(other.locator(".draft-stage")).not.toHaveAttribute("inert", ""); await openRoster(other);
    await fillClub(page, "첫 번째 탭 구단"); await fillClub(other, "두 번째 탭 구단");
    await Promise.all([page, other].map(p => saveButton(p).click()));
    const both = ["두 번째 탭 구단", "첫 번째 탭 구단"].sort();
    // Diagnosis (LM41d): one snapshot per tab holds storage, refusal messages, the list on screen and
    // whether the commit record matches — all collected before any comparison, so a failure prints
    // every part together (lost in storage vs. refused vs. list only lagging).
    const snapshot = async (p) => {
      const raw = await p.evaluate(key => localStorage.getItem(key), storageKey);
      const record = await commitRecord(p);
      return {
        stored: await storedNames(p),
        refused: await club(p).getByRole("alert").allTextContents(),
        listed: (await entries(p).allTextContents()).map(text => both.find(n => text.includes(n)) ?? text).sort(),
        recordMatchesStorage: record !== null && record.raw === raw && record.next === undefined,
      };
    };
    const expected = { stored: both, refused: [], listed: both, recordMatchesStorage: true };
    await expect.poll(async () => ({ first: await snapshot(page), second: await snapshot(other) }), { message: "per-tab storage / refusals / list / commit record" })
      .toEqual({ first: expected, second: expected });
    for (const p of [page, other]) {
      await expect(entries(p)).toHaveCount(2);
      await expect(club(p)).toContainText("첫 번째 탭 구단"); await expect(club(p)).toContainText("두 번째 탭 구단");
    }
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);
    expect(saved.clubs.map(c => c.name).sort()).toEqual(["두 번째 탭 구단", "첫 번째 탭 구단"].sort());
  } finally { await other.close(); }
});

test("guest club commit record: real IndexedDB, an aborted transaction keeps the list, a leftover intent with the old text is held and with the new text is kept after reload, a damaged record refuses", async ({ page }) => {
  // Real IndexedDB abort: while the flag is set, every write transaction on the commit store aborts.
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const request = put.apply(this, args);
      if (window.__abortClubCommit === true && this.name === "commit") this.transaction.abort();
      return request;
    };
  });
  await openStudioWithDraftTurn(page);
  await fillClub(page, "기록 확인 구단");
  await saveButton(page).click();
  await expect(entries(page)).toHaveCount(1);
  const saved = await page.evaluate(key => localStorage.getItem(key), storageKey);
  expect(await commitRecord(page)).toEqual({ raw: saved });

  await page.evaluate(() => { window.__abortClubCommit = true; });
  await fillClub(page, "중단된 기록 구단");
  await saveButton(page).click();
  await expect(club(page).getByRole("alert")).toContainText("기록하지 못해 저장하지 않았습니다");
  await page.evaluate(() => { window.__abortClubCommit = false; });
  await expect(entries(page)).toHaveCount(1);
  expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBe(saved);
  expect(await commitRecord(page)).toEqual({ raw: saved });

  const withClub = (raw, id, name) => page.evaluate(([raw, id, name]) => {
    const library = JSON.parse(raw);
    return JSON.stringify({ ...library, clubs: [...library.clubs, { ...library.clubs[0], id, name }] });
  }, [raw, id, name]);
  const reloadRoster = async () => {
    await page.reload();
    await expect(page.locator(".draft-flow-draft")).toBeVisible();
    await expect(page.locator(".draft-stage")).not.toHaveAttribute("inert", "");
    await openRoster(page);
  };
  // (a) LM41d2: a leftover intent while this tab shows the old text (`raw`) — closed before writing,
  // a refused save whose intent could not be withdrawn, or a copy lacking a change other tabs show.
  // Not decidable automatically, so the save is held: nothing written, list and intent both kept.
  const intent = { raw: saved, next: await withClub(saved, "aaaaaaaa-1234-4234-8234-123456789abc", "적용되면 안 되는 구단") };
  await commitRecord(page, intent);
  await reloadRoster();
  await expect(entries(page)).toHaveCount(1);
  await fillClub(page, "보류될 구단");
  await saveButton(page).click();
  await expect(club(page).getByRole("alert")).toContainText("저장을 보류했습니다", { timeout: 15_000 });
  await expect(entries(page)).toHaveCount(1);
  expect(await storedNames(page)).toEqual(["기록 확인 구단"]);
  expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBe(saved);
  expect(await commitRecord(page)).toEqual(intent);

  // (b) localStorage already the new text (closed before "done" was recorded): the change is kept.
  const landed = await withClub(saved, "bbbbbbbb-1234-4234-8234-123456789abc", "기록 직전 구단");
  await commitRecord(page, { raw: saved, next: landed });
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [storageKey, landed]);
  await reloadRoster();
  await expect(entries(page)).toHaveCount(2);
  await fillClub(page, "마무리 뒤 구단");
  await saveButton(page).click();
  await expect(entries(page)).toHaveCount(3);
  expect(await storedNames(page)).toEqual(["기록 확인 구단", "기록 직전 구단", "마무리 뒤 구단"].sort());
  const finished = await page.evaluate(key => localStorage.getItem(key), storageKey);
  expect(await commitRecord(page)).toEqual({ raw: finished });

  // A damaged record is an error; neither store changes.
  await commitRecord(page, { raw: 42 });
  await fillClub(page, "손상 기록 구단");
  await saveButton(page).click();
  await expect(club(page).getByRole("alert")).toContainText("손상되어 저장하지 않았습니다");
  await expect(entries(page)).toHaveCount(3);
  expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBe(finished);
  expect(await commitRecord(page)).toEqual({ raw: 42 });
});

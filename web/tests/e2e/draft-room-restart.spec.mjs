import { test, expect } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { enterDraftWorkspace } from "./studio-panels.mjs";
import { enterDraftForReview } from "./enter-draft-review.mjs";
import { ROOM_SERVER_ENV } from "../../playwright.room.config.mjs";

// Operations recovery (runbook): the room server process is stopped and started again with the same settings and
// its server-only state file while a blue and a red player are connected. Both clients show the reconnect state,
// recover on their own when the server is back, keep their seats and the progress, and the turn order continues.
// Runs only under the room config (real server, real browsers). It leaves the restarted server for later tests.
const web = fileURLToPath(new URL("../../", import.meta.url));
const room = page => page.locator(".draft-room");
const progress = page => page.locator(".draft-turn-progress");
const confirm = page => page.locator(".draft-lock-in").getByRole("button", { name: /^(밴|픽) 확정$/ });
const available = page => page.locator(".draft-picker-grid button:not(:disabled)");
const health = () => fetch("http://127.0.0.1:4271/health").then(r => r.ok ? r.json() : null, () => null);
async function pick(page) { await available(page).first().click(); await confirm(page).click(); }

test("server restart with the state file: both players reconnect on their own and continue the same draft", async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "one restart per run; the restarted server then serves every later test");
  test.setTimeout(120_000);
  const options = { baseURL: testInfo.project.use.baseURL, viewport: testInfo.project.use.viewport };
  const blueContext = await browser.newContext(options), redContext = await browser.newContext(options);
  try {
    for (const context of [blueContext, redContext]) await context.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async value => { window.__roomLink = value; } } });
    });
    const blue = await blueContext.newPage(), red = await redContext.newPage();
    expect((await health())?.storage).toBe("file");
    await blue.goto("/pro-meta-intelligence/"); await enterDraftWorkspace(blue); await enterDraftForReview(blue);
    await room(blue).locator("summary").click();
    await room(blue).getByRole("button", { name: "현재 밴픽으로 방 만들기", exact: true }).click();
    await room(blue).getByRole("button", { name: "동의하고 방 만들기", exact: true }).click();
    await expect(room(blue)).toContainText("레드 참가를 기다리고 있습니다.");
    await room(blue).getByRole("button", { name: "레드 초대 링크 복사", exact: true }).click();
    const invite = await blue.evaluate(() => window.__roomLink);
    await red.goto(invite); await enterDraftForReview(red);
    await room(red).getByRole("button", { name: "레드로 참가", exact: true }).click();
    await expect(room(red)).toContainText("밴픽 진행 중");
    await pick(blue); await expect(progress(red)).toHaveAttribute("value", "1");
    await pick(red); await expect(progress(blue)).toHaveAttribute("value", "2");
    await pick(blue); await expect(progress(red)).toHaveAttribute("value", "3");

    // Stop exactly the server this run started (its own PID file), gracefully, as a host does on deploy/restart.
    const pid = Number(readFileSync(ROOM_SERVER_ENV.DRAFT_ROOM_PID_FILE, "utf8").trim());
    expect(Number.isSafeInteger(pid) && pid > 0).toBe(true);
    process.kill(pid, "SIGTERM");
    await expect.poll(health, { timeout: 15_000 }).toBeNull();
    for (const page of [blue, red]) await expect(room(page)).toContainText("연결을 다시 확인", { timeout: 15_000 });
    await expect(available(red)).toHaveCount(0);

    // Start it again with exactly the same settings (preflight first, as in the runbook).
    execFileSync(process.execPath, ["dist-room/server.mjs", "--check"], { cwd: web, env: { ...process.env, ...ROOM_SERVER_ENV } });
    // Detached: it outlives this worker and serves the later tests; the room config's global teardown stops it.
    spawn(process.execPath, ["dist-room/server.mjs"], { cwd: web, env: { ...process.env, ...ROOM_SERVER_ENV }, stdio: "ignore", detached: true }).unref();
    await expect.poll(async () => (await health())?.storage ?? null, { timeout: 15_000 }).toBe("file");
    // The restarted server names itself; the global teardown stops that PID only.
    await expect.poll(() => { try { return Number(readFileSync(ROOM_SERVER_ENV.DRAFT_ROOM_PID_FILE, "utf8").trim()); } catch { return 0; } }).not.toBe(pid);

    // No reload, no click: both clients recover their seats and the progress by themselves.
    for (const page of [blue, red]) {
      await expect(room(page)).toContainText("밴픽 진행 중", { timeout: 30_000 });
      await expect(progress(page)).toHaveAttribute("value", "3");
    }
    await expect(room(blue)).toContainText("블루 · 방장");
    await expect(room(red)).toContainText("레드");
    // Turn order continues (turn 4 is red's), and blue cannot act out of turn.
    await expect(available(blue)).toHaveCount(0);
    await expect(available(red).first()).toBeEnabled();
    await pick(red);
    for (const page of [blue, red]) await expect(progress(page)).toHaveAttribute("value", "4");
    await blue.screenshot({ path: testInfo.outputPath("after-restart.png") });
  } finally { await Promise.all([blueContext.close(), redContext.close()]); }
});

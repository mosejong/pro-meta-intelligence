import { defineConfig } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import base from "./playwright.config.mjs";

const stateDir = fileURLToPath(new URL("../outputs/room-e2e-state/", import.meta.url));
mkdirSync(stateDir, { recursive: true });
/** Shared with draft-room-restart.spec.mjs, which restarts the server with exactly these settings. */
export const ROOM_SERVER_ENV = { DRAFT_ROOM_PORT: "4271", DRAFT_ROOM_ALLOWED_ORIGINS: "http://127.0.0.1:4192", DRAFT_ROOM_STATE_FILE: `${stateDir}rooms.json`, DRAFT_ROOM_PID_FILE: `${stateDir}server.pid` };

export default defineConfig({
  ...base,
  // draft-room-restart runs first (file order) and leaves a restarted server with the same settings for the rest.
  testMatch: /draft-room(-restart)?\.spec\.mjs$/,
  globalTeardown: "./tests/e2e/room-teardown.mjs",
  outputDir: "../outputs/realtime-room-ui-20261118",
  reporter: [["list"], ["json", { outputFile: "../outputs/realtime-room-ui-20261118/results.json" }]],
  use: { ...base.use, baseURL: "http://127.0.0.1:4192" },
  webServer: [
    // File persistence as recommended for a single public instance (U3); a fresh state file per run.
    { command: "node -e \"require('fs').rmSync(process.env.DRAFT_ROOM_STATE_FILE,{force:true})\" && node dist-room/server.mjs --check && node dist-room/server.mjs",
      url: "http://127.0.0.1:4271/health", reuseExistingServer: false, timeout: 30_000, env: ROOM_SERVER_ENV },
    { command: "node node_modules/vite/bin/vite.js preview --config vite.pages.config.ts --outDir ../dist-room-pages --host 127.0.0.1 --port 4192 --strictPort",
      url: "http://127.0.0.1:4192/pro-meta-intelligence/", reuseExistingServer: false, timeout: 30_000 },
  ],
});

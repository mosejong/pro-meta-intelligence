import { execFileSync } from "node:child_process";

/** Stops a room server the restart test started again (detached); the original is stopped by Playwright itself. */
export default function teardown() {
  try { execFileSync("pkill", ["-TERM", "-f", "dist-room/server.mjs"]); } catch { /* none left */ }
}

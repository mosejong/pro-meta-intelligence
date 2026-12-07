import { readFileSync } from "node:fs";
import { ROOM_SERVER_ENV } from "../../playwright.room.config.mjs";

/**
 * Stops only the room server this run owns: the PID it wrote itself (a restarted server from the restart test).
 * Playwright stops its own original server; no other process on the machine is touched.
 */
export default function teardown() {
  let pid = NaN;
  try { pid = Number(readFileSync(ROOM_SERVER_ENV.DRAFT_ROOM_PID_FILE, "utf8").trim()); } catch { return; }
  if (Number.isSafeInteger(pid) && pid > 0) { try { process.kill(pid, "SIGTERM"); } catch { /* already stopped */ } }
}

import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { createDraftRoomServer } from "./draft-room-http";
import { createFileRoomPersistence } from "./draft-room-persistence";
import { reloadFeed } from "./draft-room-feed";
import { describeRoomConfig, readRoomConfig } from "./draft-room-config";
import type { RadarReport } from "../app/radar-types";

// Every setting is checked before anything listens; `--check` only reports (npm run room:check).
const checked = readRoomConfig(process.env);
if (process.argv.includes("--check")) {
  for (const line of describeRoomConfig(checked)) console.log(line);
  process.exit(checked.errors.length ? 1 : 0);
}
if (!checked.config) {
  for (const line of describeRoomConfig(checked)) console.error(line);
  process.exit(1);
}
for (const warning of checked.warnings) console.warn(`WARN ${warning.code}: ${warning.message}`);
// Loopback by default; a different bind address is an explicit deployment decision.
const { port, host, allowedOrigins, trustedProxies, feedPath, reloadSeconds, stateFile, forbiddenRoots, pidFile } = checked.config;
const report = checked.config.report as RadarReport;
// Opt-in only. The state file holds live room credentials: keep it server-only (never public/dist/static).
// It can be combined with feed reloads: state v2 keeps every live room's own report, and on restart the feed
// file's report becomes the one new rooms use while restored rooms keep theirs.
const persistence = stateFile === undefined ? undefined : createFileRoomPersistence(stateFile, { forbiddenRoots });
const app = createDraftRoomServer({ report, allowedOrigins, persistence, trustedProxies });
// The state path, feed path and credentials are intentionally never logged.
app.server.listen(port, host, () => {
  // The PID file names exactly this process, so a manager (or the room e2e) stops only this server.
  if (pidFile) writeFileSync(pidFile, `${process.pid}\n`);
  console.log(`Draft room prototype listening on ${host}:${port} (${app.store.storage})`);
});
const reload = reloadSeconds === null ? undefined : setInterval(() => {
  const before = app.store.feed;
  // A valid report whose state write failed (disk error or over the size budget) is reported as storage, not
  // as an invalid report. Only the error code is logged.
  let storage = false;
  const result = reloadFeed({ replaceReport: next => {
    try { return app.store.replaceReport(next); }
    catch (error) { storage = (error as { code?: unknown }).code === "STORAGE_UNAVAILABLE"; throw error; }
  } }, () => readFileSync(feedPath, "utf8"));
  if (result === "UPDATED") console.log(`Feed for new rooms: ${before.patch_id} ${before.cutoff} -> ${app.store.feed.patch_id} ${app.store.feed.cutoff}`);
  else if (result !== "UNCHANGED") console.warn(`Feed reload kept the last valid report (${storage ? "STORAGE_UNAVAILABLE" : result})`);
}, reloadSeconds * 1000);
reload?.unref();
const close = () => {
  if (reload) clearInterval(reload);
  if (pidFile) { try { if (readFileSync(pidFile, "utf8").trim() === String(process.pid)) rmSync(pidFile); } catch { /* already gone */ } }
  app.closeStreams(); app.server.close();
};
process.once("SIGINT", close); process.once("SIGTERM", close);

// Per-file timing diagnostics for `scripts/run-unit-tests.mjs` (LM37).
//
// Goal: when the whole-process deadline (300s) is hit, the log must show which
// of these happened: one slow file, a test that does not finish, a test
// process that stays alive after its tests, or machine load. It only observes;
// it never changes test results, flags, or deadlines.
//
// Sources (reporter event arrival times are not real time, because node:test
// may buffer a file's events to keep report order, so real-time facts come
// from the file processes themselves):
// - probe (`test-timing-probe.mjs`, loaded with --import into each test file
//   process) writes into PMI_TEST_TIMING_DIR:
//   - `start-<pid>.json` on load,
//   - `progress-<pid>.json`, rewritten synchronously in every root
//     beforeEach/afterEach hook (so a test that blocks the event loop right
//     after it starts is still recorded): tests started/finished, the test
//     running now and since when, the time the last test-finish hook ran, and
//     the process CPU time,
//   - `exit-<pid>.json` on exit (same state plus exit code).
// - reporter events: per-file top-level test count and summed durations.
// - load: timer drift and system CPU share, sampled by the reporter and, so
//   that the deadline report still has them, by the runner process too.
//
// Importing this module has no side effects.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import process from "node:process";
import { Transform } from "node:stream";

export const TIMING_DIR_ENV = "PMI_TEST_TIMING_DIR";
export const TIMING_SWITCH_ENV = "PMI_TEST_TIMING";
export const LOG_PREFIX = "[test-timing]";
export const DEFAULT_HEARTBEAT_MS = 30_000;
export const SLOW_FILE_MS = 30_000;
export const OVERHEAD_MS = 10_000;
export const LONG_ALIVE_MS = 60_000;
export const AFTER_LAST_TEST_MS = 10_000;
export const LOAD_DRIFT_MS = 2_000;
export const LOAD_CPU_PERCENT = 90;
export const TOP_FILES = 10;

const LABEL_LIMIT = 120;
const NAME_LIMIT = 60;
const IN_HEARTBEAT = 6;
const MARKER_NAME = /^(start|progress|exit)-([1-9]\d{0,9})\.json$/;
const KIND_ORDER = { start: 0, progress: 1, exit: 2 };

/** Diagnostics are on unless PMI_TEST_TIMING is exactly "0". */
export function timingEnabled(env = process.env) {
  if (!env || typeof env !== "object") return true;
  return env[TIMING_SWITCH_ENV] !== "0";
}

/** node flags that load the probe and add the timing reporter next to spec. */
export function buildTimingArgs() {
  const probeUrl = new URL("./test-timing-probe.mjs", import.meta.url).href;
  const reporterUrl = new URL("./test-timing-reporter.mjs", import.meta.url).href;
  return [
    `--import=${probeUrl}`,
    "--test-reporter=spec",
    "--test-reporter-destination=stdout",
    `--test-reporter=${reporterUrl}`,
    "--test-reporter-destination=stderr",
  ];
}

export function cleanText(value, limit = LABEL_LIMIT) {
  const text = typeof value === "string" ? value : "?";
  // Control characters (including CR/LF) would break the one-line-per-entry log.
  // eslint-disable-next-line no-control-regex
  const flat = text.replace(/[\u0000-\u001f\u007f]/g, " ");
  return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat;
}

function durationMs(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function epochMs(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

function count(value) {
  return Number.isInteger(value) && value >= 0 ? value : null;
}

export function seconds(ms) {
  return typeof ms === "number" && Number.isFinite(ms) ? `${(ms / 1000).toFixed(1)}s` : "n/a";
}

/** "yes" / "no" / "unknown": whether a pid exists right now (signal 0 only checks). */
export function processLiveness(pid, kill = process.kill) {
  if (!Number.isInteger(pid) || pid <= 0) return "unknown";
  try {
    kill(pid, 0);
    return "yes";
  } catch (error) {
    if (error?.code === "ESRCH") return "no";
    if (error?.code === "EPERM") return "yes";
    return "unknown";
  }
}

/** Writes one marker atomically (temp file + rename) so readers never see a partial file. */
export function writeMarker(dir, kind, payload, fsApi = { writeFileSync, renameSync }) {
  if (!Object.hasOwn(KIND_ORDER, kind)) throw new TypeError("kind must be start, progress or exit");
  if (!Number.isInteger(payload?.pid) || payload.pid <= 0) throw new TypeError("pid must be a positive integer");
  const target = path.join(dir, `${kind}-${payload.pid}.json`);
  const temp = `${target}.tmp`;
  fsApi.writeFileSync(temp, JSON.stringify({ kind, ...payload }));
  fsApi.renameSync(temp, target);
  return target;
}

function cpuMsOf(cpuUsage) {
  try {
    const usage = cpuUsage();
    const total = (usage?.user ?? NaN) + (usage?.system ?? NaN);
    return Number.isFinite(total) && total >= 0 ? Math.round(total / 1000) : null;
  } catch {
    return null;
  }
}

/**
 * In-process test state, fed by root beforeEach/afterEach hooks in the probe.
 * Nested and concurrent tests also run these hooks. A finish is matched to its
 * start by `id` (the test context), then by name, and only then falls back to
 * the most recent start, so tests that finish in start order are tracked
 * correctly. `current` is the most recently started test still running.
 */
export function createProgressState(now = Date.now) {
  const running = [];
  let started = 0;
  let finished = 0;
  let lastFinishedAt = null;
  return {
    testStarted(name, id = null) {
      started += 1;
      running.push({ id: id ?? null, name: cleanText(typeof name === "string" ? name : "?", NAME_LIMIT), since: now() });
    },
    testFinished(id = null, name = undefined) {
      finished += 1;
      let index = id === null || id === undefined ? -1 : running.findLastIndex((entry) => entry.id === id);
      if (index < 0 && typeof name === "string") {
        const clean = cleanText(name, NAME_LIMIT);
        index = running.findLastIndex((entry) => entry.name === clean);
      }
      if (index < 0) index = running.length - 1;
      if (index >= 0) running.splice(index, 1);
      lastFinishedAt = now();
    },
    snapshot() {
      const current = running.at(-1) ?? null;
      return {
        started,
        finished,
        active: running.length,
        current: current?.name ?? null,
        currentSince: current?.since ?? null,
        lastFinishedAt,
      };
    },
  };
}

function markerWriteError(kind, error) {
  process.stderr.write(`${LOG_PREFIX} probe could not write ${kind} marker (${error?.code ?? "error"})\n`);
}

/**
 * Called by the probe inside a test file process. Writes the start marker
 * now, rewrites the progress marker synchronously in every hook (no timer: a
 * test that blocks the event loop right after it starts must still leave its
 * "running" state on disk), and writes the exit marker on process exit.
 * Write failures are counted in the next marker and reported once on stderr;
 * they never change the test result, and hooks never throw.
 */
export function installProbe({
  dir,
  file,
  pid = process.pid,
  now = Date.now,
  startedAt,
  cpuUsage = () => process.cpuUsage(),
  onExit = (fn) => process.once("exit", fn),
  registerHooks = null,
}) {
  const origin = epochMs(startedAt) ?? now();
  const base = { pid, file, startedAt: Math.round(origin) };
  const state = createProgressState(now);
  let hooks = registerHooks ? "on" : "off";
  let progressFailures = 0;

  const payload = () => ({ ...base, at: now(), cpuMs: cpuMsOf(cpuUsage), hooks, progressFailures, progress: state.snapshot() });

  const writeProgress = () => {
    try {
      writeMarker(dir, "progress", payload());
    } catch (error) {
      if (progressFailures === 0) markerWriteError("progress", error);
      progressFailures += 1;
    }
  };

  try {
    writeMarker(dir, "start", { ...base, at: now() });
  } catch (error) {
    markerWriteError("start", error);
  }
  if (registerHooks) {
    try {
      registerHooks(
        (name, id) => {
          try {
            state.testStarted(name, id);
            writeProgress();
          } catch {
            // Diagnostics must never fail a test.
          }
        },
        (id, name) => {
          try {
            state.testFinished(id, name);
            writeProgress();
          } catch {
            // Diagnostics must never fail a test.
          }
        },
      );
    } catch (error) {
      hooks = "unavailable";
      process.stderr.write(`${LOG_PREFIX} probe could not register test hooks (${cleanText(String(error?.message ?? error))})\n`);
    }
  }
  onExit((code) => {
    try {
      writeMarker(dir, "exit", { ...payload(), code: Number.isInteger(code) ? code : null });
    } catch (error) {
      markerWriteError("exit", error);
    }
  });
  return state;
}

function sanitizeProgress(value) {
  if (value === undefined) return { ok: true, progress: null };
  if (!value || typeof value !== "object") return { ok: false, progress: null };
  const started = count(value.started);
  const finished = count(value.finished);
  const active = count(value.active);
  const current = value.current === null ? null : typeof value.current === "string" ? cleanText(value.current, NAME_LIMIT) : undefined;
  const currentSince = value.currentSince === null ? null : epochMs(value.currentSince) ?? undefined;
  const lastFinishedAt = value.lastFinishedAt === null ? null : epochMs(value.lastFinishedAt) ?? undefined;
  if (started === null || finished === null || active === null || current === undefined || currentSince === undefined || lastFinishedAt === undefined) {
    return { ok: false, progress: null };
  }
  return { ok: true, progress: { started, finished, active, current, currentSince, lastFinishedAt } };
}

function sumCpuTimes(list) {
  if (!Array.isArray(list) || list.length === 0) return null;
  let idle = 0;
  let total = 0;
  for (const cpu of list) {
    const times = cpu?.times;
    if (!times || typeof times !== "object" || typeof times.idle !== "number") return null;
    for (const value of Object.values(times)) {
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
      total += value;
    }
    idle += times.idle;
  }
  return { idle, total, cores: list.length };
}

/** State of a process whose exit marker has not been received. */
function noExitState(progress, at) {
  if (!progress) return { state: "unknown", forMs: null };
  if (progress.active > 0) return { state: "test-running", forMs: progress.currentSince === null ? null : Math.max(0, at - progress.currentSince) };
  // Only "no test running since the last finish hook". That time may be
  // after() cleanup, open handles or exit work; the probe cannot tell which.
  if (progress.finished > 0) return { state: "after-last-test-hook", forMs: progress.lastFinishedAt === null ? null : Math.max(0, at - progress.lastFinishedAt) };
  return { state: "no-test-started", forMs: null };
}

export class FileTimingTracker {
  #files = new Map();
  #keys = new Map();
  #children = new Map();
  #seenMarkers = new Set();
  #cpuPrev = null;
  #cpuFirst = null;

  constructor({
    now = Date.now,
    cwd = process.cwd(),
    platform = process.platform,
    cpus = os.cpus,
    startedAt,
    liveness = processLiveness,
    longAliveMs = LONG_ALIVE_MS,
    afterLastTestMs = AFTER_LAST_TEST_MS,
  } = {}) {
    if (typeof now !== "function") throw new TypeError("now must be a function");
    for (const [label, value] of [["longAliveMs", longAliveMs], ["afterLastTestMs", afterLastTestMs]]) {
      if (!Number.isInteger(value) || value < 0) throw new TypeError(`${label} must be a non-negative integer`);
    }
    this.now = now;
    this.cwd = cwd;
    this.platform = platform;
    this.cpus = cpus;
    this.liveness = liveness;
    this.longAliveMs = longAliveMs;
    this.afterLastTestMs = afterLastTestMs;
    this.startedAt = epochMs(startedAt) ?? now();
    this.unattributedEvents = 0;
    this.unreadableMarkers = 0;
    this.scanErrors = 0;
    // LM39 review 2: start/exit markers that could not be parsed or were
    // malformed. They are read only once, so their data is lost for good and
    // the CPU sum may miss a process.
    this.finalMarkerErrors = 0;
    this.maxDriftMs = 0;
    this.lastCpuPercent = null;
    this.maxCpuPercent = null;
    this.avgCpuPercent = null;
    this.cores = null;
    this.loadSamples = 0;
  }

  #key(file) {
    const cached = this.#keys.get(file);
    if (cached !== undefined) return cached;
    let absolute = path.resolve(this.cwd, file);
    try {
      // Events and markers may spell the same file differently (short names,
      // links); the real path makes them match.
      absolute = realpathSync.native(absolute);
    } catch {
      // Not on disk (e.g. already removed): keep the resolved path.
    }
    const key = this.platform === "win32" ? absolute.toLowerCase() : absolute;
    this.#keys.set(file, key);
    return key;
  }

  #display(file) {
    const absolute = path.resolve(this.cwd, file);
    let relative = path.relative(this.cwd, absolute);
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) relative = absolute;
    return cleanText(relative.split(path.sep).join("/"));
  }

  #file(file) {
    const key = this.#key(file);
    let record = this.#files.get(key);
    if (!record) {
      record = { key, display: this.#display(file), topTests: 0, bodyMs: 0, failed: 0, skipped: 0, summaryMs: null, lastEvent: null };
      this.#files.set(key, record);
    }
    return record;
  }

  /** Records one reporter event. Returns log lines to print right away. */
  record(event) {
    if (!event || typeof event !== "object" || typeof event.type !== "string") return [];
    const { type, data } = event;
    const file = data && typeof data === "object" && typeof data.file === "string" && data.file.length > 0 ? data.file : null;
    if (type === "test:summary") {
      if (!file) return [];
      const record = this.#file(file);
      record.summaryMs = durationMs(data.duration_ms);
      if (record.summaryMs !== null && record.summaryMs >= SLOW_FILE_MS) {
        return [`${LOG_PREFIX} slow-file ${record.display} run=${seconds(record.summaryMs)} tests=${record.topTests}`];
      }
      return [];
    }
    if (!file) {
      if (type.startsWith("test:") && type !== "test:watch:drained") this.unattributedEvents += 1;
      return [];
    }
    const record = this.#file(file);
    record.lastEvent = cleanText(`${type.slice(5)} ${typeof data.name === "string" ? data.name : ""}`.trim(), NAME_LIMIT);
    if ((type === "test:pass" || type === "test:fail") && data.nesting === 0) {
      record.topTests += 1;
      const ms = durationMs(data.details?.duration_ms);
      if (ms !== null) record.bodyMs += ms;
      if (type === "test:fail") record.failed += 1;
      if (data.skip !== undefined && data.skip !== false) record.skipped += 1;
    }
    return [];
  }

  /** Applies one marker file. Returns false (and counts it) when the marker is malformed. */
  applyMarker(name, text) {
    const match = MARKER_NAME.exec(name);
    if (!match) return false;
    const [, kind, pidText] = match;
    let marker;
    try {
      marker = JSON.parse(text);
    } catch {
      this.unreadableMarkers += 1;
      if (kind !== "progress") this.finalMarkerErrors += 1;
      return false;
    }
    const pid = Number(pidText);
    const valid =
      marker &&
      typeof marker === "object" &&
      marker.kind === kind &&
      marker.pid === pid &&
      typeof marker.file === "string" &&
      marker.file.length > 0 &&
      epochMs(marker.at) !== null &&
      epochMs(marker.startedAt) !== null;
    const progress = valid ? sanitizeProgress(marker.progress) : { ok: false };
    if (!valid || !progress.ok) {
      this.unreadableMarkers += 1;
      if (kind !== "progress") this.finalMarkerErrors += 1;
      return false;
    }
    const child =
      this.#children.get(pid) ??
      {
        pid,
        key: this.#key(marker.file),
        display: this.#display(marker.file),
        startedAt: null,
        exitAt: null,
        code: null,
        progress: null,
        progressAt: null,
        cpuMs: null,
        hooks: null,
        writeFails: null,
      };
    child.startedAt = marker.startedAt;
    if (kind !== "start") {
      // A late progress marker must not overwrite the final state from exit.
      if (kind === "exit" || child.exitAt === null) {
        child.progress = progress.progress;
        child.progressAt = marker.at;
        child.cpuMs = durationMs(marker.cpuMs);
        child.hooks = typeof marker.hooks === "string" ? cleanText(marker.hooks, 20) : null;
        child.writeFails = count(marker.progressFailures);
      }
    }
    if (kind === "exit") {
      child.exitAt = marker.at;
      child.code = Number.isInteger(marker.code) ? marker.code : null;
    }
    this.#children.set(pid, child);
    return true;
  }

  /**
   * Reads marker files from `dir`. Start and exit markers are read once;
   * progress markers are re-read until their process has an exit marker.
   * Directory and read errors are counted, not thrown.
   */
  scanDir(dir, fsApi = { readdirSync, readFileSync }) {
    if (typeof dir !== "string" || dir.length === 0) return;
    let names;
    try {
      names = fsApi.readdirSync(dir);
    } catch {
      this.scanErrors += 1;
      return;
    }
    const ordered = names
      .map((name) => [name, MARKER_NAME.exec(name)])
      .filter(([, match]) => match)
      .sort((a, b) => KIND_ORDER[a[1][1]] - KIND_ORDER[b[1][1]]);
    for (const [name, match] of ordered) {
      const kind = match[1];
      if (kind === "progress") {
        const exitAt = this.#children.get(Number(match[2]))?.exitAt;
        if (exitAt !== undefined && exitAt !== null) continue;
      } else if (this.#seenMarkers.has(name)) {
        continue;
      }
      let text;
      try {
        text = fsApi.readFileSync(path.join(dir, name), "utf8");
      } catch {
        // A progress marker can be mid-replace on Windows; the next scan retries.
        // Not counted in finalMarkerErrors: a failed read is retried on the
        // next scan, and a process whose markers never get read shows up in
        // the file-count check of summaryLines (files=K/N).
        this.scanErrors += 1;
        continue;
      }
      if (kind !== "progress") this.#seenMarkers.add(name);
      this.applyMarker(name, text);
    }
  }

  /** Records timer drift and system-wide CPU busy share since the last sample. */
  sampleLoad(expectedMs, actualMs) {
    this.loadSamples += 1;
    const drift = typeof expectedMs === "number" && typeof actualMs === "number" ? actualMs - expectedMs : NaN;
    if (Number.isFinite(drift) && drift > this.maxDriftMs) this.maxDriftMs = drift;
    let current = null;
    try {
      current = sumCpuTimes(this.cpus());
    } catch {
      current = null;
    }
    if (current) {
      this.cores = current.cores;
      const prev = this.#cpuPrev;
      if (prev && prev.cores === current.cores) {
        const total = current.total - prev.total;
        const idle = current.idle - prev.idle;
        if (total > 0 && idle >= 0) {
          const busy = Math.min(100, Math.max(0, 100 * (1 - idle / total)));
          this.lastCpuPercent = busy;
          this.maxCpuPercent = this.maxCpuPercent === null ? busy : Math.max(this.maxCpuPercent, busy);
        }
      }
      // LM39: average system busy share since the first sample (whole run).
      const first = this.#cpuFirst;
      if (first && first.cores === current.cores) {
        const total = current.total - first.total;
        const idle = current.idle - first.idle;
        if (total > 0 && idle >= 0) this.avgCpuPercent = Math.min(100, Math.max(0, 100 * (1 - idle / total)));
      } else if (!first) {
        this.#cpuFirst = current;
      }
      this.#cpuPrev = current;
    }
    return Number.isFinite(drift) ? drift : null;
  }

  snapshot(at = this.now()) {
    const files = [...this.#files.values()];
    const children = [...this.#children.values()].filter((child) => child.startedAt !== null);
    const byKey = new Map(files.map((file) => [file.key, file]));
    const exited = [];
    const noExit = [];
    for (const child of children) {
      const file = byKey.get(child.key);
      const entry = {
        display: child.display,
        pid: child.pid,
        code: child.code,
        cpuMs: child.cpuMs,
        hooks: child.hooks,
        writeFails: child.writeFails,
        progress: child.progress,
        topTests: file?.topTests ?? 0,
        bodyMs: file?.bodyMs ?? 0,
        failed: file?.failed ?? 0,
        lastEvent: file?.lastEvent ?? null,
      };
      if (child.exitAt !== null) {
        entry.processMs = Math.max(0, child.exitAt - child.startedAt);
        entry.overheadMs = Math.max(0, entry.processMs - entry.bodyMs);
        const last = child.progress?.lastFinishedAt ?? null;
        entry.activeAtExit = child.progress?.active ?? null;
        // Time since the last finish hook, only when no test was still running
        // at exit (otherwise it is not "after the tests").
        entry.afterLastTestMs = last === null || entry.activeAtExit !== 0 ? null : Math.max(0, child.exitAt - last);
        exited.push(entry);
      } else {
        entry.ageMs = Math.max(0, at - child.startedAt);
        Object.assign(entry, noExitState(child.progress, at));
        entry.markerAgeMs = child.progressAt === null ? null : Math.max(0, at - child.progressAt);
        noExit.push(entry);
      }
    }
    exited.sort((a, b) => b.processMs - a.processMs);
    noExit.sort((a, b) => b.ageMs - a.ageMs);
    // Peak number of file processes at once (from start/exit times).
    const points = [];
    for (const child of children) {
      points.push([child.startedAt, 1]);
      points.push([child.exitAt ?? at, -1]);
    }
    points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let running = 0;
    let peak = 0;
    for (const [, delta] of points) {
      running += delta;
      if (running > peak) peak = running;
    }
    const markedKeys = new Set(children.map((child) => child.key));
    // CPU time the test file processes themselves reported (their own
    // process.cpuUsage only: build, runner, reporter and helper child
    // processes such as esbuild are not included).
    // LM39 review: the sum is only complete when every process reported a
    // final CPU value. `fileCpuMissing` = no CPU value at all (start marker
    // only); `fileCpuStale` = value from a progress marker of a process with
    // no exit marker (it may have used more CPU after that marker, e.g. a
    // test that blocks synchronously until it is killed).
    const fileCpuMs = children.reduce((sum, child) => sum + (child.cpuMs ?? 0), 0);
    const fileCpuMissing = children.filter((child) => child.cpuMs === null).length;
    const fileCpuStale = children.filter((child) => child.cpuMs !== null && child.exitAt === null).length;
    return {
      fileCpuMs,
      fileCpuMissing,
      fileCpuStale,
      markedFiles: markedKeys.size,
      finalMarkerErrors: this.finalMarkerErrors,
      avgCpuPercent: this.avgCpuPercent,
      elapsedMs: Math.max(0, at - this.startedAt),
      filesWithEvents: files.length,
      exited,
      noExit,
      peakConcurrency: peak,
      unmarkedFiles: files.filter((file) => !markedKeys.has(file.key)).length,
      markerCount: children.length,
      unreadableMarkers: this.unreadableMarkers,
      scanErrors: this.scanErrors,
      unattributedEvents: this.unattributedEvents,
      maxDriftMs: this.maxDriftMs,
      lastCpuPercent: this.lastCpuPercent,
      maxCpuPercent: this.maxCpuPercent,
      cores: this.cores,
      loadSamples: this.loadSamples,
    };
  }

  /** Cause hints. They point at what to look at; a person makes the call. */
  hints(snap = this.snapshot()) {
    const hints = [];
    const list = (entries, format) => entries.slice(0, 3).map(format).join(", ");
    if (snap.markerCount === 0) {
      hints.push("PROBE_MISSING(no start markers: process times unavailable, only test durations below)");
    }
    const slow = snap.exited.filter((entry) => entry.processMs >= SLOW_FILE_MS);
    if (slow.length > 0) hints.push(`SLOW_FILE(${list(slow, (entry) => `${entry.display} ${seconds(entry.processMs)}`)})`);
    // After the last finish hook: after() cleanup, open handles or exit work.
    // The probe cannot tell these apart, so the hint does not pick one.
    const lateExit = snap.exited.filter((entry) => entry.afterLastTestMs !== null && entry.afterLastTestMs >= OVERHEAD_MS);
    if (lateExit.length > 0) {
      hints.push(
        `EXIT_DELAY_AFTER_LAST_TEST(cleanup, open handles or exit work: ${list(lateExit, (entry) => `${entry.display} +${seconds(entry.afterLastTestMs)}`)})`,
      );
    }
    // Fallback when the in-process progress is missing: process time minus
    // reported test time (import time or open handles, not separable).
    const overhead = snap.exited.filter((entry) => entry.progress === null && entry.topTests > 0 && entry.overheadMs >= OVERHEAD_MS);
    if (overhead.length > 0) {
      hints.push(`PROCESS_OVERHEAD(import or handles, no progress data: ${list(overhead, (entry) => `${entry.display} +${seconds(entry.overheadMs)}`)})`);
    }
    const running = snap.noExit.filter((entry) => entry.state === "test-running" && (entry.forMs ?? entry.ageMs) >= this.longAliveMs);
    if (running.length > 0) {
      hints.push(`NO_EXIT_TEST_RUNNING(${list(running, (entry) => `${entry.display} "${entry.progress.current}" ${seconds(entry.forMs)}`)})`);
    }
    const waiting = snap.noExit.filter((entry) => entry.state === "after-last-test-hook" && (entry.forMs ?? entry.ageMs) >= this.afterLastTestMs);
    if (waiting.length > 0) {
      hints.push(
        `NO_EXIT_AFTER_LAST_TEST(cleanup, open handles or exit work: ${list(waiting, (entry) => `${entry.display} waiting ${seconds(entry.forMs)} finished=${entry.progress.finished}`)})`,
      );
    }
    const other = snap.noExit.filter((entry) => (entry.state === "no-test-started" || entry.state === "unknown") && entry.ageMs >= this.longAliveMs);
    if (other.length > 0) {
      hints.push(`NO_EXIT_OTHER(import/setup or no progress data: ${list(other, (entry) => `${entry.display} ${entry.state} ${seconds(entry.ageMs)}`)})`);
    }
    const loadParts = [];
    if (snap.maxDriftMs >= LOAD_DRIFT_MS) loadParts.push(`timer drift ${seconds(snap.maxDriftMs)}`);
    if (snap.maxCpuPercent !== null && snap.maxCpuPercent >= LOAD_CPU_PERCENT) loadParts.push(`cpu ${Math.round(snap.maxCpuPercent)}%`);
    if (loadParts.length > 0) {
      // Observed counts only. System CPU share cannot tell this run's load
      // from other programs (a process may use several threads or children),
      // so no share is attributed to this run.
      loadParts.push(`peak test processes ${snap.peakConcurrency}, cores ${snap.cores ?? "?"}, source not attributed`);
      hints.push(`MACHINE_LOAD(${loadParts.join(", ")})`);
    }
    return hints.length > 0 ? hints : ["NONE"];
  }

  heartbeatLine(at = this.now()) {
    const snap = this.snapshot(at);
    const cpu = snap.lastCpuPercent === null ? "n/a" : `${Math.round(snap.lastCpuPercent)}%`;
    const pending = snap.noExit
      .slice(0, IN_HEARTBEAT)
      .map((entry) => `${entry.display} ${seconds(entry.ageMs)} ${entry.state}`)
      .join(", ");
    return (
      `${LOG_PREFIX} +${seconds(snap.elapsedMs)} no-exit-marker=${snap.noExit.length} exited=${snap.exited.length} ` +
      `maxDrift=${seconds(snap.maxDriftMs)} cpu=${cpu}/${snap.cores ?? "?"}c` +
      (pending ? ` | no-exit: ${pending}` : "")
    );
  }

  reportLines(title, at = this.now()) {
    const snap = this.snapshot(at);
    const cpuMax = snap.maxCpuPercent === null ? "n/a" : `${Math.round(snap.maxCpuPercent)}%`;
    const cpuLast = snap.lastCpuPercent === null ? "n/a" : `${Math.round(snap.lastCpuPercent)}%`;
    const lines = [
      `${LOG_PREFIX} report (${cleanText(title, 40)}) elapsed=${seconds(snap.elapsedMs)} files-with-events=${snap.filesWithEvents} ` +
        `processes=${snap.markerCount} exited=${snap.exited.length} no-exit-marker=${snap.noExit.length} peak-concurrency=${snap.peakConcurrency} ` +
        `unreadable-markers=${snap.unreadableMarkers} scan-errors=${snap.scanErrors} files-without-markers=${snap.unmarkedFiles}`,
      `${LOG_PREFIX} load maxDrift=${seconds(snap.maxDriftMs)} cpuMax=${cpuMax} cpuLast=${cpuLast} cores=${snap.cores ?? "?"} samples=${snap.loadSamples}`,
    ];
    snap.exited.slice(0, TOP_FILES).forEach((entry, index) => {
      lines.push(
        `${LOG_PREFIX} slowest ${index + 1}) ${entry.display} process=${seconds(entry.processMs)} body=${seconds(entry.bodyMs)} ` +
          `overhead=${seconds(entry.overheadMs)} after-last-test=${seconds(entry.afterLastTestMs)} active-at-exit=${entry.activeAtExit ?? "?"} ` +
          `cpu=${seconds(entry.cpuMs)} ` +
          `tests=${entry.topTests} fail=${entry.failed} exit=${entry.code ?? "?"}`,
      );
    });
    if (snap.markerCount === 0) {
      const byBody = [...this.#files.values()].sort((a, b) => b.bodyMs - a.bodyMs).slice(0, TOP_FILES);
      byBody.forEach((file, index) => {
        lines.push(`${LOG_PREFIX} slowest-body ${index + 1}) ${file.display} body=${seconds(file.bodyMs)} tests=${file.topTests} fail=${file.failed}`);
      });
    }
    for (const entry of snap.noExit) {
      const progress = entry.progress;
      const detail = progress
        ? `started=${progress.started} finished=${progress.finished}` + (entry.state === "test-running" ? ` current="${progress.current}"` : "")
        : `hooks=${entry.hooks ?? "no progress marker"}`;
      lines.push(
        `${LOG_PREFIX} no-exit-marker ${entry.display} pid=${entry.pid} age=${seconds(entry.ageMs)} live=${this.liveness(entry.pid)} ` +
          `state=${entry.state} for=${seconds(entry.forMs)} ${detail} progress-age=${seconds(entry.markerAgeMs)} cpu=${seconds(entry.cpuMs)} ` +
          `tests-reported=${entry.topTests} last=${entry.lastEvent ?? "none"}` +
          (entry.writeFails ? ` progress-write-fails=${entry.writeFails}` : ""),
      );
    }
    lines.push(`${LOG_PREFIX} hints: ${this.hints(snap).join(" ")}`);
    return lines;
  }
}

/**
 * Builds the custom node:test reporter stream. Prints a heartbeat every
 * `heartbeatMs`, one report once `snapshotAtMs` has passed (so something is
 * left in the log even if the run is killed at the deadline), and a final
 * report when the run ends.
 */
export function createTimingReporter({
  tracker = new FileTimingTracker(),
  dir = process.env[TIMING_DIR_ENV],
  heartbeatMs = DEFAULT_HEARTBEAT_MS,
  snapshotAtMs = null,
  setIntervalFn = setInterval,
  clearIntervalFn = clearInterval,
} = {}) {
  if (!Number.isInteger(heartbeatMs) || heartbeatMs <= 0) throw new TypeError("heartbeatMs must be a positive integer");
  if (snapshotAtMs !== null && (!Number.isInteger(snapshotAtMs) || snapshotAtMs <= 0)) {
    throw new TypeError("snapshotAtMs must be a positive integer or null");
  }
  let timer = null;
  let lastTick = null;
  let snapped = false;
  let stream = null;

  const tick = () => {
    const at = tracker.now();
    tracker.scanDir(dir);
    tracker.sampleLoad(heartbeatMs, lastTick === null ? heartbeatMs : at - lastTick);
    lastTick = at;
    const lines = [tracker.heartbeatLine(at)];
    if (snapshotAtMs !== null && !snapped && at - tracker.startedAt >= snapshotAtMs) {
      snapped = true;
      lines.push(...tracker.reportLines("near-deadline", at));
    }
    stream.push(`${lines.join("\n")}\n`);
  };

  const safeTick = () => {
    try {
      tick();
    } catch (error) {
      stream.push(`${LOG_PREFIX} internal error in heartbeat: ${cleanText(String(error?.message ?? error))}\n`);
    }
  };

  stream = new Transform({
    writableObjectMode: true,
    transform(event, _encoding, callback) {
      if (timer === null) {
        lastTick = tracker.now();
        tracker.sampleLoad(heartbeatMs, heartbeatMs);
        timer = setIntervalFn(safeTick, heartbeatMs);
        timer?.unref?.();
      }
      let lines;
      try {
        lines = tracker.record(event);
      } catch (error) {
        lines = [`${LOG_PREFIX} internal error while recording an event: ${cleanText(String(error?.message ?? error))}`];
      }
      callback(null, lines.length > 0 ? `${lines.join("\n")}\n` : undefined);
    },
    flush(callback) {
      if (timer !== null) clearIntervalFn(timer);
      timer = null;
      try {
        tracker.scanDir(dir);
        callback(null, `${tracker.reportLines("final").join("\n")}\n`);
      } catch (error) {
        callback(null, `${LOG_PREFIX} internal error in final report: ${cleanText(String(error?.message ?? error))}\n`);
      }
    },
  });
  return stream;
}

/**
 * Load sampler kept in the runner process. The reporter dies with the killed
 * process tree, so the runner keeps its own drift/CPU samples for the deadline
 * report. Returns { tracker, stop() }; the timer is unref'd.
 */
export function startRunnerSampler({
  startedAt = Date.now(),
  sampleMs = DEFAULT_HEARTBEAT_MS,
  now = Date.now,
  setIntervalFn = setInterval,
  clearIntervalFn = clearInterval,
  trackerOptions = {},
} = {}) {
  if (!Number.isInteger(sampleMs) || sampleMs <= 0) throw new TypeError("sampleMs must be a positive integer");
  // At the deadline every process without an exit marker matters, so the
  // deadline report uses zero thresholds.
  const tracker = new FileTimingTracker({ now, startedAt, longAliveMs: 0, afterLastTestMs: 0, ...trackerOptions });
  let last = now();
  tracker.sampleLoad(sampleMs, sampleMs);
  const sample = () => {
    const at = now();
    tracker.sampleLoad(sampleMs, at - last);
    last = at;
  };
  const timer = setIntervalFn(sample, sampleMs);
  timer?.unref?.();
  let stopped = false;
  return {
    tracker,
    stop() {
      if (stopped) return;
      stopped = true;
      clearIntervalFn(timer);
      // Final CPU share since the last sample. Drift is not recorded here:
      // the interval since the last tick is shorter than sampleMs.
      tracker.sampleLoad(null, null);
    },
  };
}

export const SUMMARY_PREFIX = `${LOG_PREFIX} summary`;
export const SUMMARY_LINE_LIMIT = 900;
const ENV_FLAGS = Object.freeze([
  ["pytest", "PYTEST_CURRENT_TEST"],
  ["xdist", "PYTEST_XDIST_WORKER"],
  ["ci", "CI"],
  ["node-options", "NODE_OPTIONS"],
  ["timing-dir-preset", TIMING_DIR_ENV],
]);

function percentText(value) {
  return typeof value === "number" && Number.isFinite(value) ? `${Math.round(value)}%` : "n/a";
}

/**
 * LM39: one line describing where this run happened, so an AIWS run and a
 * standalone run can be compared from their logs. Only presence flags of a few
 * environment variables are printed, never their values (they may hold paths
 * or secrets). Every probe is guarded: a failure prints "?".
 */
export function runEnvironmentText({
  env = process.env,
  cwd = process.cwd(),
  version = process.version,
  platform = process.platform,
  getPriority = () => os.getPriority(),
  freemem = os.freemem,
  totalmem = os.totalmem,
  tempStatus = "?",
} = {}) {
  const safe = (fn) => {
    try {
      return fn();
    } catch {
      return null;
    }
  };
  const source = env && typeof env === "object" ? env : {};
  const priority = safe(getPriority);
  const free = safe(freemem);
  const total = safe(totalmem);
  const memFree =
    typeof free === "number" && typeof total === "number" && Number.isFinite(free) && Number.isFinite(total) && total > 0 && free >= 0
      ? percentText(Math.min(100, (100 * free) / total))
      : "n/a";
  const flags = ENV_FLAGS.map(([label, name]) => `${label}=${Object.hasOwn(source, name) ? "set" : "unset"}`).join(" ");
  const cwdName = typeof cwd === "string" && cwd.length > 0 ? cleanText(path.basename(cwd), 40) : "?";
  return (
    `node=${cleanText(String(version), 20)} platform=${cleanText(String(platform), 20)} cwd=${cwdName} ` +
    `priority=${Number.isInteger(priority) ? priority : "?"} mem-free=${memFree} temp=${cleanText(String(tempStatus), 30)} ` +
    `${flags} env-vars=${Object.keys(source).length}`
  );
}

// LM39b: fixed CPU-only workload, measured with process.cpuUsage() of the
// runner process. It is an auxiliary indicator that narrows down candidates; it
// does not establish a cause on its own. The workload is JavaScript, so its CPU
// time also depends on the node/V8 build and its flags, and cpuUsage() counts
// the whole runner process. A difference between two runs points at a slower
// effective clock (power throttling, efficiency mode, CPU limits) only when the
// node executable, version, exec-argv and node variable fingerprints printed
// next to it are the same in both runs; even then it stays a candidate until
// the same-file reference run (`ref=`) agrees. The node-env fingerprint covers
// variable names only, so equal fingerprints do not rule out different values
// (for example of NODE_OPTIONS); those must be ruled out separately.
export const BENCH_ITERATIONS = 100_000_000;
export const BENCH_MAX_ITERATIONS = 1_000_000_000;
export const BENCH_ROUNDS = 3;
export const BENCH_MAX_ROUNDS = 10;

/**
 * Runs the workload `rounds` times and returns the round with the least CPU
 * time as { cpuMs, wallMs, rounds, check }. Returns null (never throws) when:
 * the options are not a plain object (null, array, number, ...); `iterations`
 * is not an integer in 1..BENCH_MAX_ITERATIONS or `rounds` not in
 * 1..BENCH_MAX_ROUNDS (booleans, strings, NaN, infinity rejected); a probe is
 * not a function or throws; or no round gave finite non-negative values.
 */
export function cpuBenchmark(options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) return null;
  const {
    iterations = BENCH_ITERATIONS,
    rounds = BENCH_ROUNDS,
    cpuUsage = () => process.cpuUsage(),
    clock = () => performance.now(),
  } = options;
  if (!Number.isInteger(iterations) || iterations <= 0 || iterations > BENCH_MAX_ITERATIONS) return null;
  if (!Number.isInteger(rounds) || rounds <= 0 || rounds > BENCH_MAX_ROUNDS) return null;
  if (typeof cpuUsage !== "function" || typeof clock !== "function") return null;
  let best = null;
  let check = 0;
  let measured = 0;
  try {
    for (let round = 0; round < rounds; round += 1) {
      const c0 = cpuUsage();
      const w0 = clock();
      let x = 0x9e3779b9 | 0;
      for (let i = 0; i < iterations; i += 1) x = (Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) + i) | 0;
      const w1 = clock();
      const c1 = cpuUsage();
      // The result is kept so the loop cannot be dropped as dead code.
      check ^= x;
      const cpuMs = (c1?.user - c0?.user + (c1?.system - c0?.system)) / 1000;
      const wallMs = w1 - w0;
      if (!Number.isFinite(cpuMs) || !Number.isFinite(wallMs) || cpuMs < 0 || wallMs < 0) continue;
      measured += 1;
      if (best === null || cpuMs < best.cpuMs) best = { cpuMs, wallMs };
    }
  } catch {
    return null;
  }
  return best === null ? null : { cpuMs: best.cpuMs, wallMs: best.wallMs, rounds: measured, check };
}

/** "off" (not run), "n/a" (failed) or "cpu:<ms>ms,wall:<ms>ms". */
export function benchText(bench) {
  if (bench === undefined) return "off";
  if (!bench || typeof bench !== "object") return "n/a";
  const { cpuMs, wallMs } = bench;
  if (![cpuMs, wallMs].every((value) => typeof value === "number" && Number.isFinite(value) && value >= 0)) return "n/a";
  return `cpu:${Math.round(Math.min(cpuMs, 999_999))}ms,wall:${Math.round(Math.min(wallMs, 999_999))}ms`;
}

/** "off" (not run), "not-in-list" or "cpu:<s>,wall:<s>,<status>" for the reference run. */
export function referenceText(ref) {
  if (ref === undefined) return "off";
  if (!ref || typeof ref !== "object") return "n/a";
  const status = typeof ref.status === "string" && ref.status.length > 0 ? cleanText(ref.status, 16).replace(/\s/g, "_") : "?";
  if (status === "not-in-list") return status;
  const value = (ms) => (typeof ms === "number" && Number.isFinite(ms) && ms >= 0 ? `${(Math.min(ms, 9_999_900) / 1000).toFixed(1)}s` : "n/a");
  return `cpu:${value(ref.cpuMs)},wall:${value(ref.wallMs)},${status}`;
}

/** First 8 hex digits of SHA-256 of the full text: tells apart values that print the same when shortened. */
export function fingerprint(value) {
  if (typeof value !== "string" || value.length === 0) return "?";
  return createHash("sha256").update(value, "utf8").digest("hex").slice(0, 8);
}

export const PATH_SHOWN = 30;

/** Keeps the start and the end of a long path (the end names the file). */
export function shortPath(value, limit = PATH_SHOWN) {
  if (typeof value !== "string" || value.length === 0) return "?";
  const flat = cleanText(value, Number.MAX_SAFE_INTEGER).replace(/\s/g, "_");
  if (flat.length <= limit) return flat;
  const head = Math.floor((limit - 1) * 0.4);
  return `${flat.slice(0, head)}…${flat.slice(flat.length - (limit - 1 - head))}`;
}

/** Shortened path plus the fingerprint of the full path, e.g. `C:\Pro…\node.exe#1a2b3c4d`. */
export function pathTag(value) {
  if (typeof value !== "string" || value.length === 0) return "?";
  return `${shortPath(value)}#${fingerprint(value)}`;
}

// Names (never values) of variables that can change what node does.
const NODE_ENV_NAME = /^(NODE_|UV_|V8_|ELECTRON_)/i;
const NODE_ENV_EXTRA = new Set(["FORCE_COLOR", "NO_COLOR"]);
// Always printed as set/unset, so they never depend on a shortened list.
export const KEY_NODE_VARS = Object.freeze([
  ["v8cov", "NODE_V8_COVERAGE"],
  ["as-node", "ELECTRON_RUN_AS_NODE"],
  ["uv-pool", "UV_THREADPOOL_SIZE"],
  ["ccache", "NODE_COMPILE_CACHE"],
]);
export const RUN_DETAIL_PREFIX = `${LOG_PREFIX} run-detail`;
const RUN_DETAIL_LIMIT = 2000;

/** Sorted, de-duplicated names of node-related variables (never values). */
export function nodeEnvNames(env) {
  const source = env && typeof env === "object" ? env : {};
  const names = Object.keys(source)
    .filter((name) => NODE_ENV_NAME.test(name) || NODE_ENV_EXTRA.has(name.toUpperCase()))
    .map((name) => cleanText(name, 40).replace(/\s/g, "_"));
  return [...new Set(names)].sort();
}

/** Full list of node variable names, printed before the summary (the summary has only count + fingerprint). */
export function runDetailLine(env = process.env) {
  const names = nodeEnvNames(env);
  return cleanText(`${RUN_DETAIL_PREFIX} node-env-names=${names.join(",") || "none"}`, RUN_DETAIL_LIMIT);
}

// LM39d: the node variable names are the field that tells the AIWS run and a
// standalone run apart (3 against 1 names), but the run-detail line above is
// printed before the summary and is lost from the 3000-character AIWS tail.
// The summary-hints line therefore starts with the same list, bounded.
export const NODE_NAMES_SHOWN = 240;

/** `node-env-names=<A,B,...|none>` (names only, never values), at most NODE_NAMES_SHOWN characters. */
export function nodeEnvNamesText(env) {
  const names = nodeEnvNames(env);
  return cleanText(`node-env-names=${names.join(",") || "none"}`, NODE_NAMES_SHOWN).replace(/\s/g, "_");
}

/**
 * LM39b: which node and npm ran, where, and which node-related variables are
 * set (names only). Environment variable values are never printed, except the
 * npm and node version tokens of `npm_config_user_agent` and the shortened
 * `npm_execpath` path; every path also carries a fingerprint of its full text.
 * Every field fits in the 800-character pytest cut even at its longest (see
 * the LM39b test); fields are still ordered so that a cut would lose paths first.
 */
export function runtimeDetailText(options = {}) {
  const {
    env = process.env,
    execPath = process.execPath,
    execArgv = process.execArgv,
    cwd = process.cwd(),
    tmpdir = () => os.tmpdir(),
    bench,
    ref,
    pathApi = path,
  } = options && typeof options === "object" && !Array.isArray(options) ? options : {};
  const source = env && typeof env === "object" ? env : {};
  const read = (name) => (typeof source[name] === "string" ? source[name] : null);
  const agent = read("npm_config_user_agent") ?? "";
  const token = (pattern) => {
    const found = pattern.exec(agent);
    return found ? cleanText(found[1], 20).replace(/\s/g, "_") : "?";
  };
  const names = nodeEnvNames(source);
  const upperKeys = new Set(Object.keys(source).map((name) => name.toUpperCase()));
  const keyFlags = KEY_NODE_VARS.map(([label, name]) => `${label}=${upperKeys.has(name) ? "set" : "unset"}`).join(" ");
  const npmConfigCount = Object.keys(source).filter((name) => /^npm_config_/i.test(name)).length;
  let tmp = null;
  try {
    const value = tmpdir();
    tmp = typeof value === "string" && value.length > 0 ? value : null;
  } catch {
    tmp = null;
  }
  const cwdText = typeof cwd === "string" && cwd.length > 0 ? cwd : null;
  let tmpInCwd = "?";
  if (tmp !== null && cwdText !== null) {
    try {
      const rel = pathApi.relative(cwdText, tmp);
      tmpInCwd = rel === "" || (!rel.startsWith("..") && !pathApi.isAbsolute(rel)) ? "yes" : "no";
    } catch {
      tmpInCwd = "?";
    }
  }
  const npmNode = read("npm_node_execpath");
  const sameNode =
    npmNode === null || typeof execPath !== "string" || execPath.length === 0
      ? "?"
      : (() => {
          try {
            return pathApi.relative(npmNode, execPath) === "" ? "yes" : "no";
          } catch {
            return "?";
          }
        })();
  const argvList = Array.isArray(execArgv) && execArgv.every((arg) => typeof arg === "string") ? execArgv : null;
  // Count plus a fingerprint of the whole list: option values may hold paths.
  const argvText = argvList === null ? "?" : `${Math.min(argvList.length, 999)}#${fingerprint(JSON.stringify(argvList))}`;
  // LM39b review 2 (F15): this fingerprint covers variable NAMES only. Equal
  // fingerprints do not mean equal values (e.g. two different NODE_OPTIONS
  // values give the same fingerprint); values are never printed on purpose.
  const namesText = `${Math.min(names.length, 999)}#${names.length === 0 ? "none" : fingerprint(names.join(","))}`;
  const execText = typeof execPath === "string" ? execPath : "";
  return (
    `bench=${benchText(bench)} ref=${referenceText(ref)} exec-argv=${argvText} node-env=${namesText} ${keyFlags} ` +
    `npm-config-vars=${Math.min(npmConfigCount, 9999)} npm=${token(/(?:^|\s)npm\/(\S+)/)} npm-node=${token(/(?:^|\s)node\/(\S+)/)} ` +
    `npm-node-same=${sameNode} npm-node-path=#${fingerprint(npmNode ?? "")} tmp-in-cwd=${tmpInCwd} exec=${pathTag(execText)} ` +
    `cwd-path=${pathTag(cwdText ?? "")} tmp=${pathTag(tmp ?? "")} npm-cli=${pathTag(read("npm_execpath") ?? "")}`
  );
}

/**
 * LM39: short summary printed as the very last lines of the runner output.
 * AIWS keeps only the end of a long log, where the full report may be cut, so
 * these lines repeat the key facts in at most three bounded lines.
 */
/**
 * LM39 review 2: whether the file CPU sum covers every test file process.
 * `expectedFiles` is the number of distinct test files the runner started
 * (unknown when not a non-negative integer). "complete" needs all of:
 * every observed process gave a final CPU value, no start/exit marker was
 * lost to a parse/format error, no file had reporter events but no marker,
 * and at least `expectedFiles` files had markers. Otherwise "partial(...)".
 */
export function cpuCoverage(snap, expectedFiles) {
  if (!snap || snap.markerCount === 0) return { complete: false, text: "none" };
  const expected = Number.isInteger(expectedFiles) && expectedFiles >= 0 ? expectedFiles : null;
  const missingFiles = expected === null || snap.markedFiles < expected;
  const complete =
    snap.fileCpuMissing === 0 && snap.fileCpuStale === 0 && snap.finalMarkerErrors === 0 && snap.unmarkedFiles === 0 && !missingFiles;
  if (complete) return { complete: true, text: "complete" };
  const parts = [`missing=${snap.fileCpuMissing}`, `not-final=${snap.fileCpuStale}`];
  if (snap.finalMarkerErrors > 0) parts.push(`bad-markers=${snap.finalMarkerErrors}`);
  if (snap.unmarkedFiles > 0) parts.push(`unmarked=${snap.unmarkedFiles}`);
  if (missingFiles) parts.push(`files=${snap.markedFiles}/${expected ?? "?"}`);
  return { complete: false, text: `partial(${parts.join(",")})` };
}

export function summaryLines(tracker, { end = "?", envText = "", at, expectedFiles, namesText = "" } = {}) {
  const prefix = SUMMARY_PREFIX;
  const bound = (line) => cleanText(line, SUMMARY_LINE_LIMIT);
  if (!tracker) {
    return [bound(`${prefix} end=${end} diagnostics=off`), bound(`${prefix}-env ${envText}`)];
  }
  const snap = tracker.snapshot(at ?? tracker.now());
  const capacityMs = snap.cores ? snap.elapsedMs * snap.cores : 0;
  // A share is printed only for a complete sum; a partial sum would look like
  // a normal, too-low number and could be misread as outside load.
  const coverage = cpuCoverage(snap, expectedFiles);
  const fileShare =
    snap.markerCount === 0 ? "n/a" : !coverage.complete ? "n/a(partial)" : capacityMs > 0 ? percentText(Math.min(100, (100 * snap.fileCpuMs) / capacityMs)) : "n/a";
  const cpuCoverageText = coverage.text;
  // LM39b: the file's own CPU time next to its wall time, so the same file can
  // be compared between an AIWS run and a standalone run from the log tail.
  const top = snap.exited
    .slice(0, 3)
    .map((entry) => `${entry.display} ${seconds(entry.processMs)}(cpu ${seconds(entry.cpuMs)})`)
    .join(", ");
  const pending = snap.noExit
    .slice(0, 3)
    .map((entry) => `${entry.display} ${entry.state}`)
    .join(", ");
  return [
    bound(
      `${prefix} end=${end} elapsed=${seconds(snap.elapsedMs)} processes=${snap.markerCount} exited=${snap.exited.length} ` +
        `no-exit-marker=${snap.noExit.length} peak-concurrency=${snap.peakConcurrency} cores=${snap.cores ?? "?"} ` +
        `cpuAvg=${percentText(snap.avgCpuPercent)} cpuMax=${percentText(snap.maxCpuPercent)} maxDrift=${seconds(snap.maxDriftMs)} ` +
        `file-cpu=${seconds(snap.fileCpuMs)} file-cpu-share=${fileShare} file-cpu-coverage=${cpuCoverageText} slowest: ${top || "none"}` +
        (pending ? ` | no-exit: ${pending}` : ""),
    ),
    bound(`${prefix}-env ${envText}`),
    // LM39d: node variable names first, so a cut at the line limit drops hints, not names.
    bound(`${prefix}-hints ${typeof namesText === "string" && namesText.length > 0 ? `${cleanText(namesText, NODE_NAMES_SHOWN)} ` : ""}${tracker.hints(snap).join(" ")}`),
  ];
}

/** Report the runner prints after it ended the run at the deadline. */
export function deadlineReportLines(dir, { tracker, startedAt, now = Date.now, fsApi } = {}) {
  const used = tracker ?? new FileTimingTracker({ now, startedAt, cpus: () => null, longAliveMs: 0, afterLastTestMs: 0 });
  used.scanDir(dir, fsApi);
  return used.reportLines(tracker ? "at-deadline, runner" : "at-deadline, markers only");
}

// LM37: per-file timing diagnostics for scripts/run-unit-tests.mjs.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  DEFAULT_DEADLINE_MS,
  NODE_TEST_FLAGS,
  TIMEOUT_EXIT_CODE,
  USAGE_EXIT_CODE,
  endLabel,
  main,
  prepareTiming,
  removeTimingDir,
} from "../scripts/run-unit-tests.mjs";
import {
  FileTimingTracker,
  LOG_PREFIX,
  SUMMARY_LINE_LIMIT,
  SUMMARY_PREFIX,
  TIMING_DIR_ENV,
  TIMING_SWITCH_ENV,
  buildTimingArgs,
  cleanText,
  cpuCoverage,
  createProgressState,
  createTimingReporter,
  deadlineReportLines,
  installProbe,
  processLiveness,
  runEnvironmentText,
  startRunnerSampler,
  summaryLines,
  timingEnabled,
  writeMarker,
} from "../scripts/test-timing.mjs";

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const runnerPath = path.resolve(testsDir, "..", "scripts", "run-unit-tests.mjs");
const cwd = path.resolve("fake-web-root");
const fileA = path.join(cwd, "tests", "a.test.mjs");
const fileB = path.join(cwd, "tests", "b.test.mjs");

function clock(start = 1_000_000) {
  let value = start;
  const now = () => value;
  now.advance = (ms) => {
    value += ms;
  };
  return now;
}

function tracker(now = clock(), options = {}) {
  return new FileTimingTracker({ now, cwd, platform: "linux", cpus: () => null, liveness: () => "no", ...options });
}

function progress(fields = {}) {
  return { started: 0, finished: 0, active: 0, current: null, currentSince: null, lastFinishedAt: null, ...fields };
}

function marker(kind, pid, file, startedAt, at, extra = {}) {
  return [`${kind}-${pid}.json`, JSON.stringify({ kind, pid, file, startedAt, at, ...extra })];
}

function withTempDir(fn) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lm37-timing-test-"));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

// A node:test file process inherits NODE_TEST_CONTEXT; an inner run must
// start as a fresh runner, not as a child.
function innerEnv(extra) {
  const env = { ...process.env, ...extra };
  delete env.NODE_TEST_CONTEXT;
  return env;
}

function timingLines(text) {
  return text.split(/\r?\n/).filter((line) => line.startsWith(LOG_PREFIX));
}

test("diagnostics switch: only PMI_TEST_TIMING=0 turns them off", () => {
  assert.equal(timingEnabled({}), true);
  assert.equal(timingEnabled({ [TIMING_SWITCH_ENV]: "1" }), true);
  assert.equal(timingEnabled({ [TIMING_SWITCH_ENV]: "" }), true);
  assert.equal(timingEnabled({ [TIMING_SWITCH_ENV]: "0" }), false);
  assert.equal(timingEnabled(null), true);
  assert.equal(timingEnabled("0"), true);
});

test("timing args add spec plus the timing reporter and keep the deadline and test flags", () => {
  const args = buildTimingArgs();
  assert.equal(args.filter((arg) => arg.startsWith("--test-reporter=")).length, 2);
  assert.equal(args.filter((arg) => arg.startsWith("--test-reporter-destination=")).length, 2);
  assert.deepEqual(args.slice(1, 3), ["--test-reporter=spec", "--test-reporter-destination=stdout"]);
  assert.match(args[0], /^--import=file:\/\/.+test-timing-probe\.mjs$/);
  assert.match(args[3], /^--test-reporter=file:\/\/.+test-timing-reporter\.mjs$/);
  assert.equal(args[4], "--test-reporter-destination=stderr");
  // LM37 must not change the deadline or node:test flags.
  assert.equal(DEFAULT_DEADLINE_MS, 300_000);
  assert.deepEqual(NODE_TEST_FLAGS, ["--test", "--test-concurrency=4", "--test-timeout=120000"]);
});

test("events: only top-level pass/fail count, bad durations are ignored, unattributed events are counted", () => {
  const t = tracker();
  t.record({ type: "test:pass", data: { file: fileA, nesting: 0, name: "one", details: { duration_ms: 1500 } } });
  t.record({ type: "test:pass", data: { file: fileA, nesting: 1, name: "nested", details: { duration_ms: 9000 } } });
  t.record({ type: "test:fail", data: { file: fileA, nesting: 0, name: "two", details: { duration_ms: Number.NaN } } });
  t.record({ type: "test:pass", data: { file: fileA, nesting: 0, name: "neg", details: { duration_ms: -5 } } });
  t.record({ type: "test:pass", data: { file: fileA, nesting: 0, name: "inf", details: { duration_ms: Number.POSITIVE_INFINITY } } });
  t.record({ type: "test:pass", data: { file: fileA, nesting: 0, name: "bool", skip: true, details: { duration_ms: true } } });
  t.record({ type: "test:pass", data: { nesting: 0, name: "no file" } });
  t.record({ type: "test:pass", data: { file: "", nesting: 0 } });
  assert.deepEqual(t.record(null), []);
  assert.deepEqual(t.record({ type: 5 }), []);
  assert.deepEqual(t.record({ type: "test:pass" }), []);
  const lines = t.reportLines("final");
  const body = lines.find((line) => line.includes("slowest-body 1)"));
  assert.ok(body, lines.join("\n"));
  assert.match(body, /tests\/a\.test\.mjs body=1\.5s tests=5 fail=1/);
  assert.equal(t.unattributedEvents, 3);
  assert.match(lines.at(-1), /PROBE_MISSING/);
});

test("control characters and long names cannot break the one-line log", () => {
  assert.equal(cleanText("a\r\nb\u0000c"), "a  b c");
  assert.equal(cleanText(42), "?");
  const long = cleanText("x".repeat(500));
  assert.equal(long.length, 120);
  assert.ok(long.endsWith("…"));
  const t = tracker();
  t.record({ type: "test:start", data: { file: path.join(cwd, "tests", "bad\nname.test.mjs"), nesting: 0, name: "n\r\nx" } });
  for (const line of t.reportLines("final")) assert.ok(!line.includes("\n") && !line.includes("\r"));
});

test("progress state tracks the running test, nested tests and the last finish time", () => {
  const now = clock(5_000);
  const state = createProgressState(now);
  assert.deepEqual(state.snapshot(), progress());
  state.testStarted("outer");
  now.advance(10);
  state.testStarted("inner\nname");
  assert.deepEqual(state.snapshot(), progress({ started: 2, active: 2, current: "inner name", currentSince: 5_010 }));
  now.advance(5);
  state.testFinished();
  assert.equal(state.snapshot().current, "outer");
  state.testFinished();
  state.testStarted(undefined);
  assert.equal(state.snapshot().current, "?");
  state.testFinished();
  assert.deepEqual(state.snapshot(), progress({ started: 3, finished: 3, lastFinishedAt: 5_015 }));
});

test("progress state pairs start and finish by test id, then by name, when tests finish in start order", () => {
  const now = clock(1_000);
  const state = createProgressState(now);
  const ctxA = {};
  const ctxB = {};
  state.testStarted("A", ctxA);
  now.advance(10);
  state.testStarted("B", ctxB);
  now.advance(10);
  // A started first and finishes first: B must stay current (a stack pop would drop B).
  state.testFinished(ctxA, "A");
  assert.deepEqual(state.snapshot(), progress({ started: 2, finished: 1, active: 1, current: "B", currentSince: 1_010, lastFinishedAt: 1_020 }));
  state.testFinished(ctxB, "B");
  assert.equal(state.snapshot().active, 0);
  // Without ids the name is used.
  state.testStarted("C");
  state.testStarted("D");
  state.testFinished(null, "C");
  assert.equal(state.snapshot().current, "D");
  // Unknown id and unknown name fall back to the newest entry.
  state.testFinished({}, "nope");
  assert.deepEqual(state.snapshot(), progress({ started: 4, finished: 4, lastFinishedAt: 1_020 }));
});

test("exited files: process time, time after the last test, slow file and exit-delay hints", () => {
  const now = clock();
  const t = tracker(now);
  const start = now();
  t.record({ type: "test:pass", data: { file: fileA, nesting: 0, name: "a", details: { duration_ms: 40_000 } } });
  t.record({ type: "test:pass", data: { file: fileB, nesting: 0, name: "b", details: { duration_ms: 1_000 } } });
  t.applyMarker(...marker("start", 11, fileA, start, start));
  t.applyMarker(...marker("exit", 11, fileA, start, start + 42_000, { code: 0, cpuMs: 39_000, progress: progress({ started: 1, finished: 1, lastFinishedAt: start + 41_000 }) }));
  t.applyMarker(...marker("start", 12, fileB, start, start));
  t.applyMarker(...marker("exit", 12, fileB, start, start + 15_000, { code: 0, progress: progress({ started: 1, finished: 1, lastFinishedAt: start + 2_000 }) }));
  now.advance(50_000);
  const lines = t.reportLines("final");
  assert.match(lines[2], /slowest 1\) tests\/a\.test\.mjs process=42\.0s body=40\.0s overhead=2\.0s after-last-test=1\.0s active-at-exit=0 cpu=39\.0s tests=1 fail=0 exit=0/);
  assert.match(lines[3], /slowest 2\) tests\/b\.test\.mjs process=15\.0s body=1\.0s overhead=14\.0s after-last-test=13\.0s active-at-exit=0 cpu=n\/a/);
  const hints = lines.at(-1);
  assert.match(hints, /SLOW_FILE\(tests\/a\.test\.mjs 42\.0s\)/);
  assert.match(hints, /EXIT_DELAY_AFTER_LAST_TEST\(cleanup, open handles or exit work: tests\/b\.test\.mjs \+13\.0s\)/);
  // With progress data the overhead fallback is not used.
  assert.doesNotMatch(hints, /PROBE_MISSING|PROCESS_OVERHEAD|NO_EXIT|MACHINE_LOAD/);
  assert.match(lines[0], /peak-concurrency=2/);
});

test("without progress data the process-minus-body fallback is used", () => {
  const t = tracker();
  const start = t.startedAt;
  t.record({ type: "test:pass", data: { file: fileB, nesting: 0, name: "b", details: { duration_ms: 1_000 } } });
  t.applyMarker(...marker("start", 13, fileB, start, start));
  t.applyMarker(...marker("exit", 13, fileB, start, start + 15_000, { code: 0 }));
  const hints = t.hints();
  assert.match(hints.join(" "), /PROCESS_OVERHEAD\(import or handles, no progress data: tests\/b\.test\.mjs \+14\.0s\)/);
  assert.doesNotMatch(hints.join(" "), /EXIT_DELAY_AFTER_LAST_TEST/);
});

test("a test still active at exit gives no after-last-test time and no exit-delay hint", () => {
  const now = clock();
  const t = tracker(now);
  const start = now();
  t.applyMarker(...marker("start", 14, fileA, start, start));
  t.applyMarker(...marker("exit", 14, fileA, start, start + 30_000, { code: 1, progress: progress({ started: 2, finished: 1, active: 1, current: "cut off", currentSince: start + 1_000, lastFinishedAt: start + 1_000 }) }));
  const exited = t.snapshot().exited[0];
  assert.equal(exited.activeAtExit, 1);
  assert.equal(exited.afterLastTestMs, null);
  const lines = t.reportLines("final");
  assert.match(lines.join("\n"), /after-last-test=n\/a active-at-exit=1/);
  assert.doesNotMatch(lines.at(-1), /EXIT_DELAY_AFTER_LAST_TEST/);
});

test("no exit marker: a running test and an idle process after tests are told apart", () => {
  const now = clock();
  const t = tracker(now, { liveness: (pid) => (pid === 21 ? "yes" : "no") });
  const start = now();
  t.applyMarker(...marker("start", 21, fileA, start, start));
  t.applyMarker(...marker("progress", 21, fileA, start, start + 1_000, { progress: progress({ started: 2, finished: 1, active: 1, current: "hangs", currentSince: start + 1_000, lastFinishedAt: start + 900 }) }));
  t.applyMarker(...marker("start", 22, fileB, start, start));
  t.applyMarker(...marker("progress", 22, fileB, start, start + 2_000, { progressFailures: 3, progress: progress({ started: 1, finished: 1, lastFinishedAt: start + 2_000 }) }));
  now.advance(11_000);
  // Thresholds: running test 60s, waiting after the last finish hook 10s.
  let hints = t.hints().join(" ");
  assert.doesNotMatch(hints, /NO_EXIT_TEST_RUNNING/);
  // b has waited 9s, below the 10s threshold.
  assert.doesNotMatch(hints, /NO_EXIT_AFTER_LAST_TEST/);
  now.advance(60_000);
  const lines = t.reportLines("near-deadline");
  const running = lines.find((line) => line.includes("no-exit-marker tests/a.test.mjs"));
  const idle = lines.find((line) => line.includes("no-exit-marker tests/b.test.mjs"));
  assert.match(running, /pid=21 age=71\.0s live=yes state=test-running for=70\.0s started=2 finished=1 current="hangs" progress-age=70\.0s/);
  assert.match(idle, /pid=22 age=71\.0s live=no state=after-last-test-hook for=69\.0s started=1 finished=1 progress-age=69\.0s/);
  // Failed progress writes are shown, so a stale state is not taken at face value.
  assert.match(idle, / progress-write-fails=3$/);
  assert.doesNotMatch(running, /progress-write-fails/);
  hints = lines.at(-1);
  assert.match(hints, /NO_EXIT_TEST_RUNNING\(tests\/a\.test\.mjs "hangs" 70\.0s\)/);
  assert.match(hints, /NO_EXIT_AFTER_LAST_TEST\(cleanup, open handles or exit work: tests\/b\.test\.mjs waiting 69\.0s finished=1\)/);
  // Labels say what was measured: no exit marker, liveness separately.
  assert.ok(!lines.some((line) => /\balive\b/.test(line)), lines.join("\n"));
});

test("after-last-test threshold is exactly 10s; a progress marker after exit cannot undo it", () => {
  const now = clock();
  const t = tracker(now);
  const start = now();
  t.applyMarker(...marker("start", 23, fileA, start, start));
  t.applyMarker(...marker("progress", 23, fileA, start, start, { progress: progress({ started: 1, finished: 1, lastFinishedAt: start }) }));
  now.advance(9_999);
  assert.doesNotMatch(t.hints().join(" "), /NO_EXIT_AFTER_LAST_TEST/);
  now.advance(1);
  assert.match(t.hints().join(" "), /NO_EXIT_AFTER_LAST_TEST/);
  t.applyMarker(...marker("exit", 23, fileA, start, start + 10_000, { code: 0, progress: progress({ started: 1, finished: 1, lastFinishedAt: start }) }));
  t.applyMarker(...marker("progress", 23, fileA, start, start + 1, { progress: progress({ started: 0 }) }));
  const exited = t.snapshot().exited[0];
  assert.equal(exited.afterLastTestMs, 10_000);
  assert.equal(exited.activeAtExit, 0);
  assert.equal(exited.progress.finished, 1);
});

test("malformed markers are counted, never treated as valid, and do not throw", () => {
  const t = tracker();
  assert.equal(t.applyMarker("start-5.json", "{not json"), false);
  assert.equal(t.applyMarker("start-5.json", JSON.stringify({ kind: "start", pid: 6, file: fileA, startedAt: 1, at: 1 })), false);
  assert.equal(t.applyMarker("exit-5.json", JSON.stringify({ kind: "exit", pid: 5, file: fileA, startedAt: Number.NaN, at: 1 })), false);
  assert.equal(t.applyMarker("start-5.json", JSON.stringify({ kind: "start", pid: 5, file: "", startedAt: 1, at: 1 })), false);
  assert.equal(t.applyMarker("start-5.json", "null"), false);
  assert.equal(t.applyMarker("progress-5.json", JSON.stringify({ kind: "progress", pid: 5, file: fileA, startedAt: 1, at: 1, progress: progress({ started: -1 }) })), false);
  assert.equal(t.applyMarker("progress-5.json", JSON.stringify({ kind: "progress", pid: 5, file: fileA, startedAt: 1, at: 1, progress: progress({ active: true }) })), false);
  assert.equal(t.applyMarker("progress-5.json", JSON.stringify({ kind: "progress", pid: 5, file: fileA, startedAt: 1, at: 1, progress: "x" })), false);
  assert.equal(t.applyMarker("start-5.json.tmp", "{}"), false);
  assert.equal(t.applyMarker("start-0.json", "{}"), false);
  assert.equal(t.unreadableMarkers, 8);
  assert.match(t.reportLines("final")[0], /processes=0 .*unreadable-markers=8/);
});

test("scanDir reads start/exit once, re-reads progress until exit, skips temp files, counts a missing directory", () => {
  withTempDir((dir) => {
    const t = tracker();
    const start = t.startedAt;
    writeFileSync(path.join(dir, "start-31.json"), marker("start", 31, fileA, start, start)[1]);
    writeFileSync(path.join(dir, "progress-31.json"), marker("progress", 31, fileA, start, start, { progress: progress({ started: 1, active: 1, current: "first", currentSince: start }) })[1]);
    writeFileSync(path.join(dir, "exit-31.json.tmp"), "{partial");
    writeFileSync(path.join(dir, "notes.txt"), "ignore");
    t.scanDir(dir);
    assert.equal(t.snapshot().noExit[0].progress.current, "first");
    writeFileSync(path.join(dir, "progress-31.json"), marker("progress", 31, fileA, start, start + 1, { progress: progress({ started: 2, finished: 1, active: 1, current: "second", currentSince: start + 1 }) })[1]);
    t.scanDir(dir);
    assert.equal(t.unreadableMarkers, 0);
    assert.equal(t.snapshot().noExit[0].progress.current, "second");
    writeFileSync(path.join(dir, "exit-31.json"), marker("exit", 31, fileA, start, start + 2_000, { code: 1, progress: progress({ started: 2, finished: 2, lastFinishedAt: start + 1_500 }) })[1]);
    t.scanDir(dir);
    const snap = t.snapshot();
    assert.equal(snap.noExit.length, 0);
    assert.equal(snap.exited[0].processMs, 2_000);
    assert.equal(snap.exited[0].afterLastTestMs, 500);
    assert.equal(snap.exited[0].code, 1);
    t.scanDir(path.join(dir, "missing"));
    t.scanDir(undefined);
    assert.equal(t.scanErrors, 1);
  });
});

test("load hints come from timer drift and system cpu share, with observed counts and no attributed share", () => {
  let busy = false;
  const cpus = () => [{ times: busy ? { user: 1950, nice: 0, sys: 0, idle: 1050, irq: 0 } : { user: 1000, nice: 0, sys: 0, idle: 1000, irq: 0 } }];
  const t = new FileTimingTracker({ now: clock(), cwd, platform: "linux", cpus });
  t.sampleLoad(30_000, 30_000);
  busy = true;
  t.sampleLoad(30_000, 31_999);
  assert.equal(Math.round(t.lastCpuPercent), 95);
  assert.equal(t.maxDriftMs, 1_999);
  assert.match(t.hints().join(" "), /MACHINE_LOAD\(cpu 95%, peak test processes 0, cores 1, source not attributed\)/);
  // Observed counts only: no share of the cpu is attributed to this run.
  assert.doesNotMatch(t.hints().join(" "), /up to|≈/);
  t.sampleLoad(30_000, 32_000);
  assert.match(t.hints().join(" "), /MACHINE_LOAD\(timer drift 2\.0s/);
  // Broken cpu data is ignored instead of becoming 0% or NaN.
  const broken = new FileTimingTracker({ now: clock(), cwd, platform: "linux", cpus: () => [{ times: { idle: Number.NaN } }] });
  broken.sampleLoad(30_000, 30_000);
  broken.sampleLoad(30_000, Number.NaN);
  assert.equal(broken.lastCpuPercent, null);
  assert.equal(broken.maxDriftMs, 0);
  assert.throws(() => new FileTimingTracker({ longAliveMs: -1 }), TypeError);
  assert.throws(() => new FileTimingTracker({ afterLastTestMs: Number.NaN }), TypeError);
});

test("runner sampler keeps load samples for the deadline report and stops once", () => {
  const now = clock();
  let cleared = 0;
  let tick = null;
  let user = 1000;
  let idle = 1000;
  const sampler = startRunnerSampler({
    now,
    startedAt: now(),
    sampleMs: 1_000,
    setIntervalFn: (fn) => {
      tick = fn;
      return { unref() {} };
    },
    clearIntervalFn: () => {
      cleared += 1;
    },
    trackerOptions: { cwd, platform: "linux", cpus: () => [{ times: { user, idle } }], liveness: () => "no" },
  });
  // 950 busy of 1000 ticks since the first sample: 95%.
  user = 1950;
  idle = 1050;
  now.advance(4_000);
  tick();
  sampler.stop();
  sampler.stop();
  assert.equal(cleared, 1);
  assert.equal(sampler.tracker.maxDriftMs, 3_000);
  assert.equal(sampler.tracker.loadSamples, 3);
  withTempDir((dir) => {
    const lines = deadlineReportLines(dir, { tracker: sampler.tracker });
    assert.match(lines[0], /report \(at-deadline, runner\)/);
    assert.match(lines[1], /load maxDrift=3\.0s cpuMax=95% cpuLast=95% cores=1 samples=3/);
    assert.match(lines.at(-1), /MACHINE_LOAD\(timer drift 3\.0s, cpu 95%, peak test processes 0, cores 1, source not attributed\)/);
  });
  assert.throws(() => startRunnerSampler({ sampleMs: 0 }), TypeError);
});

test("liveness check: yes / no / unknown", () => {
  assert.equal(processLiveness(process.pid), "yes");
  assert.equal(processLiveness(5, () => {
    throw Object.assign(new Error("gone"), { code: "ESRCH" });
  }), "no");
  assert.equal(processLiveness(5, () => {
    throw Object.assign(new Error("perm"), { code: "EPERM" });
  }), "yes");
  assert.equal(processLiveness(5, () => {
    throw new Error("other");
  }), "unknown");
  assert.equal(processLiveness(0), "unknown");
  assert.equal(processLiveness("12"), "unknown");
});

test("windows paths match case-insensitively between events and markers", () => {
  const t = new FileTimingTracker({ now: clock(), cwd: "C:\\Web", platform: "win32", cpus: () => null, liveness: () => "no" });
  const start = t.startedAt;
  t.record({ type: "test:pass", data: { file: "C:\\Web\\tests\\A.test.mjs", nesting: 0, details: { duration_ms: 10 } } });
  t.applyMarker(...marker("start", 41, "c:\\web\\tests\\a.test.mjs", start, start));
  assert.equal(t.snapshot().noExit[0].topTests, 1);
  assert.equal(t.snapshot().unmarkedFiles, 0);
});

test("reporter stream: heartbeat, one near-deadline report, final report, timer cleared", async () => {
  const now = clock();
  const t = tracker(now);
  let tick = null;
  let cleared = 0;
  const stream = createTimingReporter({
    tracker: t,
    dir: undefined,
    heartbeatMs: 1_000,
    snapshotAtMs: 2_000,
    setIntervalFn: (fn) => {
      tick = fn;
      return { unref() {} };
    },
    clearIntervalFn: () => {
      cleared += 1;
    },
  });
  const chunks = [];
  stream.on("data", (chunk) => chunks.push(String(chunk)));
  stream.write({ type: "test:pass", data: { file: fileA, nesting: 0, name: "x", details: { duration_ms: 5 } } });
  stream.write({ type: "test:summary", data: { file: fileA, duration_ms: 31_000 } });
  assert.equal(typeof tick, "function");
  now.advance(1_000);
  tick();
  now.advance(1_500);
  tick();
  now.advance(1_000);
  tick();
  await new Promise((resolve) => {
    stream.once("end", resolve);
    stream.end();
  });
  const text = chunks.join("");
  assert.ok(text.includes(`${LOG_PREFIX} slow-file tests/a.test.mjs run=31.0s tests=1`), text);
  assert.equal(text.match(/\+\d+\.\ds no-exit-marker=/g)?.length, 3);
  assert.match(text, /maxDrift=0\.5s/);
  assert.equal(text.match(/report \(near-deadline\)/g)?.length, 1);
  assert.equal(text.match(/report \(final\)/g)?.length, 1);
  assert.equal(cleared, 1);
  assert.throws(() => createTimingReporter({ heartbeatMs: 0 }), TypeError);
  assert.throws(() => createTimingReporter({ heartbeatMs: 1_000, snapshotAtMs: Number.NaN }), TypeError);
});

test("writeMarker is atomic; installProbe records progress and reports write failures without throwing", () => {
  withTempDir((dir) => {
    const target = writeMarker(dir, "start", { pid: 77, file: fileA, startedAt: 5, at: 6 });
    assert.equal(path.basename(target), "start-77.json");
    assert.deepEqual(readdirSync(dir), ["start-77.json"]);
    assert.throws(() => writeMarker(dir, "other", { pid: 77 }), TypeError);
    assert.throws(() => writeMarker(dir, "exit", { pid: 0 }), TypeError);

    const now = clock(10);
    let exitHandler = null;
    let hooks = null;
    installProbe({
      dir,
      file: fileB,
      pid: 78,
      now,
      startedAt: 9,
      cpuUsage: () => ({ user: 2_000_000, system: 500_000 }),
      onExit: (fn) => (exitHandler = fn),
      registerHooks: (onStart, onFinish) => (hooks = { onStart, onFinish }),
    });
    const ctx = {};
    // The progress marker is written synchronously inside the start hook,
    // before the test body runs, so a test that then blocks the event loop
    // is still recorded as running. No timer is involved.
    hooks.onStart("slow one", ctx);
    assert.ok(readdirSync(dir).includes("progress-78.json"));
    const t = tracker();
    t.scanDir(dir);
    assert.equal(t.snapshot(20).noExit.find((entry) => entry.pid === 78).progress.current, "slow one");
    now.advance(5);
    hooks.onFinish(ctx, "slow one");
    t.scanDir(dir);
    assert.equal(t.snapshot(20).noExit.find((entry) => entry.pid === 78).progress.finished, 1);
    exitHandler(3);
    t.scanDir(dir);
    const exited = t.snapshot(20).exited.find((entry) => entry.pid === 78);
    assert.equal(exited.processMs, 6);
    assert.equal(exited.afterLastTestMs, 0);
    assert.equal(exited.activeAtExit, 0);
    assert.equal(exited.writeFails, 0);
    assert.equal(exited.cpuMs, 2_500);
    assert.equal(exited.hooks, "on");
    assert.equal(exited.code, 3);

    const writes = [];
    const original = process.stderr.write;
    process.stderr.write = (chunk) => {
      writes.push(String(chunk));
      return true;
    };
    try {
      const missing = path.join(dir, "missing-dir");
      let missingExit = null;
      assert.doesNotThrow(() =>
        installProbe({
          dir: missing,
          file: fileB,
          pid: 79,
          onExit: (fn) => (missingExit = fn),
          registerHooks: () => {
            throw new Error("no hooks");
          },
        }),
      );
      assert.doesNotThrow(() => missingExit(0));
      // Hooks registered but the directory is gone: progress writes fail,
      // are reported once, and never throw into the test.
      let failingHooks = null;
      let failingExit = null;
      const failingState = installProbe({
        dir: missing,
        file: fileB,
        pid: 80,
        onExit: (fn) => (failingExit = fn),
        registerHooks: (onStart, onFinish) => (failingHooks = { onStart, onFinish }),
      });
      assert.doesNotThrow(() => failingHooks.onStart("a", {}));
      assert.doesNotThrow(() => failingHooks.onFinish(null, "a"));
      assert.doesNotThrow(() => failingExit(0));
      assert.equal(failingState.snapshot().finished, 1);
    } finally {
      process.stderr.write = original;
    }
    // pid 79: start + exit; pid 80: start + progress (once for two failures) + exit.
    assert.equal(writes.filter((line) => line.includes("probe could not write")).length, 5);
    assert.equal(writes.filter((line) => line.includes("could not write progress marker")).length, 1);
    assert.equal(writes.filter((line) => line.includes("could not register test hooks")).length, 1);
  });
});

test("prepareTiming makes a unique dir per run; removeTimingDir removes only that kind of dir", () => {
  withTempDir((root) => {
    const first = prepareTiming({ PATH: "x" }, { tmpRoot: root });
    const second = prepareTiming({ PATH: "x" }, { tmpRoot: root });
    assert.notEqual(first.dir, second.dir);
    assert.equal(first.env[TIMING_DIR_ENV], first.dir);
    assert.equal(first.env.PATH, "x");
    assert.deepEqual(first.args, buildTimingArgs());
    removeTimingDir(first.dir);
    assert.equal(existsSync(first.dir), false);
    assert.equal(existsSync(second.dir), true);

    const keep = path.join(root, "keep-me");
    mkdirSync(keep);
    removeTimingDir(keep);
    removeTimingDir(null);
    assert.equal(existsSync(keep), true);

    assert.equal(first.status, "ok");
    assert.deepEqual(prepareTiming({ [TIMING_SWITCH_ENV]: "0" }, { tmpRoot: root }), { dir: null, args: [], env: undefined, status: "off" });
    // LM39: this simulated failure used to print its warning straight into the
    // suite log, where it was read as the real runner losing its diagnostics.
    // The warning is captured here and checked instead.
    const writes = [];
    const original = process.stderr.write;
    process.stderr.write = (chunk) => {
      writes.push(String(chunk));
      return true;
    };
    let failed;
    try {
      failed = prepareTiming({}, {
        tmpRoot: root,
        makeTempDir: () => {
          throw Object.assign(new Error("denied"), { code: "EACCES" });
        },
      });
    } finally {
      process.stderr.write = original;
    }
    assert.deepEqual(failed, { dir: null, args: [], env: undefined, status: "failed(EACCES)" });
    assert.equal(writes.length, 1);
    assert.match(writes[0], /could not create a temp directory \(EACCES\)/);
  });
});

test("LM39 endLabel names how the run ended", () => {
  assert.equal(endLabel({ timedOut: true, exitCode: null }), "deadline");
  assert.equal(endLabel({ timedOut: false, interruptedBy: "SIGINT" }), "signal-SIGINT");
  assert.equal(endLabel({ error: new Error("x") }), "spawn-error");
  assert.equal(endLabel({ killFailed: true }), "kill-failed");
  assert.equal(endLabel({ exitCode: 0 }), "exit-0");
  assert.equal(endLabel({ exitCode: 1 }), "exit-1");
  assert.equal(endLabel({ exitCode: null, signal: "SIGTERM" }), "signal-SIGTERM");
  assert.equal(endLabel({}), "unknown");
  assert.equal(endLabel(null), "internal-error");
  assert.equal(endLabel(undefined), "internal-error");
});

test("LM39 run environment line prints presence flags only, never values", () => {
  const hidden = "C:/very/private/value-should-not-appear";
  const text = runEnvironmentText({
    env: { PYTEST_CURRENT_TEST: hidden, NODE_OPTIONS: hidden, OTHER: hidden },
    cwd: path.join("some", "where", "web"),
    version: "v22.0.0",
    platform: "win32",
    getPriority: () => 10,
    freemem: () => 25,
    totalmem: () => 100,
    tempStatus: "ok",
  });
  assert.doesNotMatch(text, /private/);
  assert.match(text, /^node=v22\.0\.0 platform=win32 cwd=web priority=10 mem-free=25% temp=ok /);
  assert.match(text, /pytest=set xdist=unset ci=unset node-options=set timing-dir-preset=unset env-vars=3$/);
  // Broken probes and odd inputs print "?" / "n/a" instead of throwing.
  const broken = runEnvironmentText({
    env: null,
    cwd: "",
    getPriority: () => {
      throw new Error("no");
    },
    freemem: () => Number.NaN,
    totalmem: () => 0,
  });
  assert.match(broken, /cwd=\? priority=\? mem-free=n\/a temp=\? .*env-vars=0$/);
  assert.match(runEnvironmentText({ freemem: () => -1, totalmem: () => 100 }), /mem-free=n\/a/);
});

test("LM39 summary lines are short, bounded, and name the end, slowest files and hints", () => {
  const now = clock();
  const cpuTimes = [
    [{ times: { user: 0, sys: 0, idle: 0 } }],
    [{ times: { user: 500, sys: 0, idle: 500 } }],
    [{ times: { user: 1000, sys: 0, idle: 1000 } }],
  ];
  let call = 0;
  const t = tracker(now, { cpus: () => cpuTimes[Math.min(call++, cpuTimes.length - 1)] });
  t.sampleLoad(1000, 1000);
  t.applyMarker(...marker("start", 11, fileA, now(), now()));
  now.advance(40_000);
  t.sampleLoad(1000, 1000);
  t.applyMarker(...marker("exit", 11, fileA, now() - 40_000, now(), { code: 0, cpuMs: 8_000, progress: progress({ started: 1, finished: 1, lastFinishedAt: now() }) }));
  t.applyMarker(...marker("start", 12, fileB, now() - 1_000, now() - 1_000));
  now.advance(1_000);
  t.sampleLoad(1000, 1000);
  const lines = summaryLines(t, { end: "deadline", envText: "node=v0", expectedFiles: 2 });
  assert.equal(lines.length, 3);
  assert.ok(lines.every((line) => line.startsWith(SUMMARY_PREFIX)));
  assert.ok(lines.every((line) => line.length <= SUMMARY_LINE_LIMIT));
  assert.match(lines[0], /end=deadline elapsed=41\.0s processes=2 exited=1 no-exit-marker=1 peak-concurrency=2 cores=1 cpuAvg=50% cpuMax=50% /);
  // b.test.mjs has a start marker only (no CPU value): the sum is partial, so
  // no share is printed (LM39 review F1).
  assert.match(
    lines[0],
    /file-cpu=8\.0s file-cpu-share=n\/a\(partial\) file-cpu-coverage=partial\(missing=1,not-final=0\) slowest: tests\/a\.test\.mjs 40\.0s \| no-exit: tests\/b\.test\.mjs unknown/,
  );
  assert.equal(lines[1], `${SUMMARY_PREFIX}-env node=v0`);
  assert.match(lines[2], /-hints .*SLOW_FILE\(tests\/a\.test\.mjs 40\.0s\)/);
  // Diagnostics off: the end and environment are still reported.
  assert.deepEqual(summaryLines(null, { end: "exit-0", envText: "x" }), [`${SUMMARY_PREFIX} end=exit-0 diagnostics=off`, `${SUMMARY_PREFIX}-env x`]);
  // A huge environment text is cut to the line limit.
  const long = summaryLines(null, { envText: "y".repeat(5_000) });
  assert.equal(long[1].length, SUMMARY_LINE_LIMIT);
});

test("LM39 file CPU share is printed only when every process gave a final CPU value", () => {
  const cpus = () => [{ times: { user: 0, sys: 0, idle: 0 } }];
  // Complete: both processes exited with a CPU value.
  const now = clock();
  const done = tracker(now, { cpus });
  done.sampleLoad(1000, 1000);
  done.applyMarker(...marker("start", 21, fileA, now(), now()));
  done.applyMarker(...marker("start", 22, fileB, now(), now()));
  now.advance(10_000);
  done.applyMarker(...marker("exit", 21, fileA, now() - 10_000, now(), { code: 0, cpuMs: 2_000, progress: progress() }));
  done.applyMarker(...marker("exit", 22, fileB, now() - 10_000, now(), { code: 0, cpuMs: 3_000, progress: progress() }));
  done.sampleLoad(1000, 1000);
  assert.match(summaryLines(done, { end: "exit-0", expectedFiles: 2 })[0], /file-cpu=5\.0s file-cpu-share=50% file-cpu-coverage=complete /);
  // LM39 review 2: without the expected file count the coverage is not proven.
  assert.match(summaryLines(done, { end: "exit-0" })[0], /file-cpu-share=n\/a\(partial\) file-cpu-coverage=partial\(missing=0,not-final=0,files=2\/\?\) /);

  // Not final: b.test.mjs is still running (blocked) and only its progress
  // marker has a CPU value, so the sum may be too low.
  const now2 = clock();
  const stale = tracker(now2, { cpus });
  stale.sampleLoad(1000, 1000);
  stale.applyMarker(...marker("start", 31, fileA, now2(), now2()));
  stale.applyMarker(...marker("start", 32, fileB, now2(), now2()));
  stale.applyMarker(
    ...marker("progress", 32, fileB, now2(), now2() + 1_000, {
      cpuMs: 500,
      progress: progress({ started: 1, active: 1, current: "blocks", currentSince: now2() + 1_000 }),
    }),
  );
  now2.advance(10_000);
  stale.applyMarker(...marker("exit", 31, fileA, now2() - 10_000, now2(), { code: 0, cpuMs: 2_000, progress: progress() }));
  stale.sampleLoad(1000, 1000);
  const staleSnap = stale.snapshot();
  assert.equal(staleSnap.fileCpuMissing, 0);
  assert.equal(staleSnap.fileCpuStale, 1);
  assert.match(summaryLines(stale, { end: "deadline", expectedFiles: 2 })[0], /file-cpu=2\.5s file-cpu-share=n\/a\(partial\) file-cpu-coverage=partial\(missing=0,not-final=1\) /);

  // No markers at all: nothing measured.
  const empty = tracker(clock(), { cpus });
  assert.match(summaryLines(empty, { end: "exit-0", expectedFiles: 2 })[0], /file-cpu=0\.0s file-cpu-share=n\/a file-cpu-coverage=none /);
});

test("LM39 review 2: a normal exit mixed with lost or missing markers never prints a share", () => {
  const cpus = () => [{ times: { user: 0, sys: 0, idle: 0 } }];
  const fileC = path.join(cwd, "tests", "c.test.mjs");
  const base = () => {
    const now = clock();
    const t = tracker(now, { cpus });
    t.sampleLoad(1000, 1000);
    t.applyMarker(...marker("start", 41, fileA, now(), now()));
    now.advance(10_000);
    t.applyMarker(...marker("exit", 41, fileA, now() - 10_000, now(), { code: 0, cpuMs: 2_000, progress: progress() }));
    t.sampleLoad(1000, 1000);
    return { now, t };
  };
  const share = (t, expectedFiles) => summaryLines(t, { end: "exit-0", expectedFiles })[0];

  // A alone with the right file count: complete (control case).
  assert.match(share(base().t, 1), /file-cpu-share=20% file-cpu-coverage=complete /);

  // B's markers never arrived: 1 of 2 files observed.
  assert.match(share(base().t, 2), /file-cpu-share=n\/a\(partial\) file-cpu-coverage=partial\(missing=0,not-final=0,files=1\/2\) /);

  // B's start and exit markers are broken (bad JSON / wrong shape): lost for good.
  const broken = base().t;
  assert.equal(broken.applyMarker("start-42.json", "{not json"), false);
  assert.equal(broken.applyMarker("exit-42.json", JSON.stringify({ kind: "exit", pid: 99, file: fileB })), false);
  // A broken progress marker is retried by the scanner, so it is not counted.
  assert.equal(broken.applyMarker("progress-43.json", "{"), false);
  assert.equal(broken.snapshot().finalMarkerErrors, 2);
  assert.match(share(broken, 1), /file-cpu-share=n\/a\(partial\) file-cpu-coverage=partial\(missing=0,not-final=0,bad-markers=2\) /);

  // C sent reporter events but left no marker at all.
  const unmarked = base().t;
  unmarked.record({ type: "test:pass", data: { file: fileC, name: "c", nesting: 0, details: { duration_ms: 5 } } });
  assert.match(share(unmarked, 1), /file-cpu-share=n\/a\(partial\) file-cpu-coverage=partial\(missing=0,not-final=0,unmarked=1\) /);

  // Odd expected counts are treated as unknown, never as proof.
  for (const odd of [undefined, null, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "1"]) {
    assert.match(share(base().t, odd), /file-cpu-coverage=partial\(missing=0,not-final=0,files=1\/\?\) /, String(odd));
  }
  assert.deepEqual(cpuCoverage(null, 1), { complete: false, text: "none" });
});

test("LM39 real runner normal exit: summary is last, 3 lines with diagnostics on, 2 lines with them off", () => {
  withTempDir((dir) => {
    const quick = path.join(dir, "fixture-ok.test.mjs");
    writeFileSync(quick, "import test from 'node:test';\ntest('ok', () => {});\n");
    const script =
      `const m = await import(${JSON.stringify(pathToFileURL(runnerPath).href)});` +
      `process.exitCode = await m.main(${JSON.stringify([quick])}, { loadSampleMs: 1000 });`;
    const runWith = (extra) =>
      spawnSync(process.execPath, ["--input-type=module", "-e", script], {
        cwd: dir,
        env: innerEnv(extra),
        encoding: "utf8",
        timeout: 60_000,
      });
    const lastLines = (text, n) => text.split(/\r?\n/).filter((line) => line.length > 0).slice(-n);

    const on = runWith({ [TIMING_SWITCH_ENV]: "1" });
    assert.equal(on.error, undefined);
    assert.equal(on.status, 0, `${on.stdout}\n${on.stderr}`);
    const [first, env, hints] = lastLines(on.stderr, 3);
    assert.match(first ?? "", /^\[test-timing\] summary end=exit-0 .*processes=1 exited=1 no-exit-marker=0 .*file-cpu-coverage=complete /, on.stderr);
    assert.match(env ?? "", /^\[test-timing\] summary-env .* temp=ok /, on.stderr);
    assert.match(hints ?? "", /^\[test-timing\] summary-hints /, on.stderr);

    const off = runWith({ [TIMING_SWITCH_ENV]: "0" });
    assert.equal(off.error, undefined);
    assert.equal(off.status, 0, `${off.stdout}\n${off.stderr}`);
    const offLines = lastLines(off.stderr, 2);
    assert.deepEqual(offLines[0], "[test-timing] summary end=exit-0 diagnostics=off", off.stderr);
    assert.match(offLines[1] ?? "", /^\[test-timing\] summary-env .* temp=off /, off.stderr);
    assert.doesNotMatch(off.stderr, /summary-hints/);
  });
});

test("runner test-only options are validated before anything runs", async () => {
  const writes = [];
  const original = process.stderr.write;
  process.stderr.write = (chunk) => {
    writes.push(String(chunk));
    return true;
  };
  let codes;
  try {
    codes = [
      await main(["tests/x.test.mjs"], { deadlineMs: 0 }),
      await main(["tests/x.test.mjs"], { deadlineMs: Number.NaN }),
      await main(["tests/x.test.mjs"], { deadlineMs: -1 }),
      await main(["tests/x.test.mjs"], { loadSampleMs: 1.5 }),
      await main(["tests/x.test.mjs"], { loadSampleMs: null }),
    ];
  } finally {
    process.stderr.write = original;
  }
  assert.deepEqual(codes, [USAGE_EXIT_CODE, USAGE_EXIT_CODE, USAGE_EXIT_CODE, USAGE_EXIT_CODE, USAGE_EXIT_CODE]);
  assert.equal(writes.filter((line) => line.includes("usage:")).length, 5);
});

test("marker-only deadline report lists processes without exit markers", () => {
  withTempDir((dir) => {
    const startedAt = 1_000_000;
    writeFileSync(path.join(dir, "start-51.json"), marker("start", 51, fileA, startedAt + 1_000, startedAt + 1_000)[1]);
    writeFileSync(path.join(dir, "start-52.json"), marker("start", 52, fileB, startedAt + 2_000, startedAt + 2_000)[1]);
    writeFileSync(path.join(dir, "exit-52.json"), marker("exit", 52, fileB, startedAt + 2_000, startedAt + 5_000, { code: 0 })[1]);
    const lines = deadlineReportLines(dir, { startedAt, now: () => startedAt + 300_000 });
    assert.match(lines[0], /report \(at-deadline, markers only\) elapsed=300\.0s .*exited=1 no-exit-marker=1/);
    assert.ok(lines.some((line) => /no-exit-marker .*a\.test\.mjs pid=51 age=299\.0s live=\w+ state=unknown/.test(line)), lines.join("\n"));
    assert.match(lines.at(-1), /NO_EXIT_OTHER/);
    assert.doesNotMatch(lines.at(-1), /PROCESS_OVERHEAD/);
  });
});

test("real node --test run: progress hooks measure the delay after tests in a lingering file", () => {
  withTempDir((dir) => {
    const markers = path.join(dir, "markers");
    mkdirSync(markers);
    const quick = path.join(dir, "fixture-quick.test.mjs");
    const linger = path.join(dir, "fixture-linger.test.mjs");
    writeFileSync(quick, "import test from 'node:test';\ntest('fixture passes', () => {});\n");
    // The test passes, then an open timer keeps the process up for 2.5s.
    writeFileSync(linger, "import test from 'node:test';\ntest('linger passes', () => { setTimeout(() => {}, 2500); });\n");
    // The test passes, then a slow root after() cleanup takes 2.5s: the time is
    // counted after the last finish hook too, so the hint must not claim handles.
    const cleanup = path.join(dir, "fixture-cleanup.test.mjs");
    writeFileSync(cleanup, "import test, { after } from 'node:test';\ntest('cleanup passes', () => {});\nafter(() => new Promise((resolve) => setTimeout(resolve, 2500)));\n");
    const run = spawnSync(process.execPath, [...buildTimingArgs(), "--test", quick, linger, cleanup], {
      cwd: dir,
      env: innerEnv({ [TIMING_DIR_ENV]: markers }),
      encoding: "utf8",
      timeout: 60_000,
    });
    assert.equal(run.error, undefined);
    assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
    assert.match(run.stdout, /fixture passes/);
    const report = timingLines(run.stderr);
    assert.ok(report.some((line) => line.includes("report (final)")), run.stderr);
    assert.ok(!report.some((line) => line.includes("PROBE_MISSING")), run.stderr);
    const quickLine = report.find((line) => / fixture-quick\.test\.mjs process=/.test(line));
    const lingerLine = report.find((line) => / fixture-linger\.test\.mjs process=/.test(line));
    const cleanupLine = report.find((line) => / fixture-cleanup\.test\.mjs process=/.test(line));
    assert.match(quickLine ?? "", /after-last-test=\d+\.\ds active-at-exit=0 cpu=\d+\.\ds tests=1 fail=0 exit=0/, run.stderr);
    const after = Number(/after-last-test=(\d+\.\d)s/.exec(lingerLine ?? "")?.[1]);
    assert.ok(after >= 2.0, `lingering file measured after-last-test=${after}\n${run.stderr}`);
    assert.match(cleanupLine ?? "", /active-at-exit=0 .*tests=1 fail=0 exit=0/, run.stderr);
    const cleanupAfter = Number(/after-last-test=(\d+\.\d)s/.exec(cleanupLine ?? "")?.[1]);
    assert.ok(cleanupAfter >= 2.0, `cleanup file measured after-last-test=${cleanupAfter}\n${run.stderr}`);
    // Below the 10s hint threshold, and the wording never claims open handles alone.
    assert.doesNotMatch(run.stderr, /handles kept open/);
    const names = readdirSync(markers).sort();
    assert.equal(names.filter((name) => /^start-\d+\.json$/.test(name)).length, 3, names.join(","));
    assert.equal(names.filter((name) => /^exit-\d+\.json$/.test(name)).length, 3, names.join(","));
  });
});

test("real runner deadline: report tells a hanging test from an idle process that never exits", () => {
  withTempDir((dir) => {
    const hang = path.join(dir, "fixture-hang.test.mjs");
    const idle = path.join(dir, "fixture-idle.test.mjs");
    writeFileSync(hang, "import test from 'node:test';\ntest('quick first', () => {});\ntest('hangs here', () => new Promise((resolve) => setTimeout(resolve, 60000)));\n");
    writeFileSync(idle, "import test from 'node:test';\ntest('idle passes', () => {});\nsetInterval(() => {}, 1000);\n");
    // A test that blocks the event loop synchronously: no timer could run, so
    // only a progress marker written inside the start hook can name it.
    const block = path.join(dir, "fixture-block.test.mjs");
    writeFileSync(block, "import test from 'node:test';\ntest('quick sync', () => {});\ntest('blocks sync', () => { const end = Date.now() + 60000; while (Date.now() < end) {} });\n");
    const script =
      `const m = await import(${JSON.stringify(pathToFileURL(runnerPath).href)});` +
      `process.exitCode = await m.main(${JSON.stringify([hang, idle, block])}, { deadlineMs: 6000, loadSampleMs: 1000 });`;
    const started = Date.now();
    const run = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
      cwd: dir,
      env: innerEnv({ [TIMING_SWITCH_ENV]: "1" }),
      encoding: "utf8",
      timeout: 60_000,
    });
    const elapsed = Date.now() - started;
    assert.equal(run.error, undefined);
    assert.equal(run.status, TIMEOUT_EXIT_CODE, `${run.stdout}\n${run.stderr}`);
    assert.ok(elapsed < 45_000, `did not wait for the 60s test (${elapsed}ms)`);
    const report = timingLines(run.stderr);
    const header = report.findIndex((line) => line.includes("report (at-deadline, runner)"));
    assert.ok(header >= 0, run.stderr);
    const tail = report.slice(header);
    assert.match(tail[1], /load maxDrift=\d+\.\ds cpuMax=(\d+%|n\/a) cpuLast=(\d+%|n\/a) cores=\d+ samples=\d+/);
    assert.ok(
      tail.some((line) => /no-exit-marker fixture-hang\.test\.mjs pid=\d+ age=\d+\.\ds live=(yes|no|unknown) state=test-running .*current="hangs here"/.test(line)),
      run.stderr,
    );
    assert.ok(
      tail.some((line) => /no-exit-marker fixture-idle\.test\.mjs pid=\d+ age=\d+\.\ds live=(yes|no|unknown) state=after-last-test-hook .*finished=1/.test(line)),
      run.stderr,
    );
    assert.ok(
      tail.some((line) => /no-exit-marker fixture-block\.test\.mjs pid=\d+ .*state=test-running .*started=2 finished=1 current="blocks sync"/.test(line)),
      run.stderr,
    );
    const hints = tail.find((line) => line.includes("hints:")) ?? "";
    assert.match(hints, /NO_EXIT_TEST_RUNNING\(.*fixture-hang\.test\.mjs "hangs here"/);
    assert.match(hints, /NO_EXIT_TEST_RUNNING\(.*fixture-block\.test\.mjs "blocks sync"/);
    assert.match(hints, /NO_EXIT_AFTER_LAST_TEST\(cleanup, open handles or exit work: .*fixture-idle\.test\.mjs waiting/);
    // The deadline report comes before the runner's own timeout message, at the end of the output.
    assert.ok(run.stderr.lastIndexOf("report (at-deadline, runner)") < run.stderr.lastIndexOf("whole-process deadline of 6000ms exceeded"));
    // The run's own temp directory was removed without error.
    assert.doesNotMatch(run.stderr, /could not remove timing directory/);
    // LM39: the short summary comes after everything else the runner prints.
    const tailLines = run.stderr.split(/\r?\n/).filter((line) => line.length > 0).slice(-3);
    assert.match(tailLines[0] ?? "", /^\[test-timing\] summary end=deadline .*processes=3 .*no-exit-marker=3 /, run.stderr);
    assert.match(tailLines[1] ?? "", /^\[test-timing\] summary-env node=v\d+.* temp=ok /, run.stderr);
    assert.match(tailLines[2] ?? "", /^\[test-timing\] summary-hints .*NO_EXIT_TEST_RUNNING/, run.stderr);
    assert.ok(run.stderr.lastIndexOf("whole-process deadline of 6000ms exceeded") < run.stderr.lastIndexOf("summary end=deadline"));
  });
});

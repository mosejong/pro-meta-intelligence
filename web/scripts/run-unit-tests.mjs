#!/usr/bin/env node
// Runs `node --test` over an explicit file list with a whole-process wall-clock
// deadline. `--test-timeout` only bounds test bodies; it does not stop a test
// process that stays alive on lingering handles after its tests finish. This
// wrapper bounds the child process itself and kills only the tree it spawned.
import { spawn } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import os, { constants as osConstants } from "node:os";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

import {
  DEFAULT_HEARTBEAT_MS,
  FileTimingTracker,
  LOG_PREFIX,
  SUMMARY_PREFIX,
  TIMING_DIR_ENV,
  buildTimingArgs,
  cpuBenchmark,
  deadlineReportLines,
  nodeEnvNamesText,
  runDetailLine,
  runEnvironmentText,
  runtimeDetailText,
  startRunnerSampler,
  summaryLines,
  timingEnabled,
} from "./test-timing.mjs";

export const DEFAULT_DEADLINE_MS = 300_000;
export const TIMEOUT_EXIT_CODE = 124;
export const USAGE_EXIT_CODE = 2;
export const NODE_TEST_FLAGS = Object.freeze([
  "--test",
  "--test-concurrency=4",
  "--test-timeout=120000",
]);

const HANDLED_SIGNALS = Object.freeze(["SIGINT", "SIGTERM"]);
const DEFAULT_KILL_GRACE_MS = 10_000;

export function buildNodeTestArgs(files) {
  if (!Array.isArray(files) || files.length === 0) {
    throw new TypeError("at least one test file is required");
  }
  for (const file of files) {
    if (typeof file !== "string" || file.length === 0) {
      throw new TypeError("test file paths must be non-empty strings");
    }
    if (file.startsWith("-")) {
      throw new TypeError("test file list must not contain flags");
    }
  }
  return [...NODE_TEST_FLAGS, ...files];
}

function taskkillPath() {
  const systemRoot = process.env.SystemRoot || process.env.windir || "C:\\Windows";
  return path.join(systemRoot, "System32", "taskkill.exe");
}

// Kills only the process tree rooted at `pid`, which must be a child this
// module spawned. Windows: taskkill /T on that PID. POSIX: the child was
// spawned detached as its own process group leader, so signal that group.
export function killProcessTree(pid, platform = process.platform) {
  if (!Number.isInteger(pid) || pid <= 0) {
    return Promise.resolve({ ok: false, detail: "no child pid" });
  }
  if (platform === "win32") {
    return new Promise((resolve) => {
      let killer;
      try {
        killer = spawn(taskkillPath(), ["/PID", String(pid), "/T", "/F"], {
          stdio: "ignore",
          windowsHide: true,
          shell: false,
        });
      } catch (error) {
        resolve({ ok: false, detail: `taskkill failed to start (${error?.code ?? "error"})` });
        return;
      }
      killer.once("error", (error) => {
        resolve({ ok: false, detail: `taskkill failed to start (${error?.code ?? "error"})` });
      });
      killer.once("exit", (code, signal) => {
        resolve({ ok: code === 0, detail: `taskkill exit ${code ?? signal}` });
      });
    });
  }
  try {
    process.kill(-pid, "SIGKILL");
    return Promise.resolve({ ok: true, detail: "SIGKILL sent to child process group" });
  } catch (error) {
    // ESRCH: the group is already gone.
    return Promise.resolve({ ok: error?.code === "ESRCH", detail: `group kill ${error?.code ?? "error"}` });
  }
}

/**
 * Spawns `command args` (no shell) and enforces a wall-clock deadline on the
 * whole child process. Resolves (never rejects) with a frozen result:
 * { exitCode, signal, error, timedOut, interruptedBy, killFailed, killDetail, pid }.
 */
export function runCommandWithDeadline(command, args, options = {}) {
  const {
    timeoutMs,
    cwd,
    env,
    stdio = "inherit",
    handleSignals = true,
    killGraceMs = DEFAULT_KILL_GRACE_MS,
    killTree = killProcessTree,
  } = options;

  if (typeof command !== "string" || command.length === 0) {
    throw new TypeError("command must be a non-empty string");
  }
  if (!Array.isArray(args) || args.some((arg) => typeof arg !== "string")) {
    throw new TypeError("args must be an array of strings");
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
    throw new TypeError("timeoutMs must be a positive integer");
  }
  if (!Number.isInteger(killGraceMs) || killGraceMs <= 0) {
    throw new TypeError("killGraceMs must be a positive integer");
  }

  const posix = process.platform !== "win32";

  return new Promise((resolve) => {
    let child = null;
    let settled = false;
    let timedOut = false;
    let interruptedBy = null;
    let terminating = false;
    let killDetail = null;
    let deadlineTimer = null;
    let graceTimer = null;
    const signalHandlers = [];

    const cleanup = () => {
      if (deadlineTimer !== null) clearTimeout(deadlineTimer);
      if (graceTimer !== null) clearTimeout(graceTimer);
      deadlineTimer = null;
      graceTimer = null;
      for (const [signal, handler] of signalHandlers) process.removeListener(signal, handler);
      signalHandlers.length = 0;
      if (child) {
        child.removeListener("exit", onExit);
        child.removeListener("error", onError);
      }
    };

    const settle = (fields) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(
        Object.freeze({
          exitCode: null,
          signal: null,
          error: null,
          killFailed: false,
          ...fields,
          timedOut,
          interruptedBy,
          killDetail,
          pid: child?.pid ?? null,
        }),
      );
    };

    const terminate = () => {
      if (terminating || settled) return;
      terminating = true;
      if (deadlineTimer !== null) {
        clearTimeout(deadlineTimer);
        deadlineTimer = null;
      }
      const pid = child?.pid;
      Promise.resolve()
        .then(() => killTree(pid))
        .then(
          (result) => {
            killDetail = result?.detail ?? null;
          },
          (error) => {
            killDetail = `kill failed (${error?.code ?? error?.message ?? "error"})`;
          },
        );
      graceTimer = setTimeout(() => {
        graceTimer = null;
        // The child did not exit after the kill attempt. Do not wait forever,
        // and do not pretend it succeeded: report killFailed.
        child?.unref();
        settle({ killFailed: true });
      }, killGraceMs);
    };

    function onExit(code, signal) {
      settle({ exitCode: code, signal });
    }

    function onError(error) {
      // Before a pid exists this is a spawn failure. After spawn, errors come
      // only from child.kill/send, which this module does not use.
      if (child && child.pid === undefined) settle({ error });
    }

    try {
      child = spawn(command, args, {
        cwd,
        env,
        stdio,
        detached: posix,
        windowsHide: true,
        shell: false,
      });
    } catch (error) {
      settle({ error });
      return;
    }

    child.once("exit", onExit);
    child.on("error", onError);
    if (settled) return;

    deadlineTimer = setTimeout(() => {
      deadlineTimer = null;
      timedOut = true;
      terminate();
    }, timeoutMs);

    if (handleSignals) {
      for (const signal of HANDLED_SIGNALS) {
        const handler = () => {
          if (interruptedBy === null) interruptedBy = signal;
          terminate();
        };
        signalHandlers.push([signal, handler]);
        process.on(signal, handler);
      }
    }
  });
}

export function resolveExitCode(result) {
  if (result.timedOut) return TIMEOUT_EXIT_CODE;
  if (result.interruptedBy) return 128 + (osConstants.signals[result.interruptedBy] ?? 0);
  if (result.error) return 1;
  if (result.killFailed) return 1;
  if (Number.isInteger(result.exitCode)) return result.exitCode;
  if (result.signal) return 128 + (osConstants.signals[result.signal] ?? 0);
  return 1;
}

function report(message) {
  process.stderr.write(`[run-unit-tests] ${message}\n`);
}

// Creates a fresh marker directory for this run only (unique per run, so
// concurrent runs never share one). If it cannot be created the tests still
// run, without diagnostics, and the reason is printed.
// `status` (LM39) is "ok", "off" (PMI_TEST_TIMING=0) or "failed(<code>)"; it
// is printed in the final summary so the log shows whether diagnostics ran.
export function prepareTiming(env, { makeTempDir = mkdtempSync, tmpRoot = os.tmpdir() } = {}) {
  if (!timingEnabled(env)) return { dir: null, args: [], env: undefined, status: "off" };
  let dir;
  try {
    dir = makeTempDir(path.join(tmpRoot, "pmi-test-timing-"));
  } catch (error) {
    const code = typeof error?.code === "string" ? error.code.slice(0, 20) : "error";
    report(`file timing diagnostics disabled: could not create a temp directory (${code})`);
    return { dir: null, args: [], env: undefined, status: `failed(${code})` };
  }
  return { dir, args: buildTimingArgs(), env: { ...env, [TIMING_DIR_ENV]: dir }, status: "ok" };
}

// LM39: label for how the run ended, used in the final summary line.
export function endLabel(result) {
  if (!result) return "internal-error";
  if (result.timedOut) return "deadline";
  if (result.interruptedBy) return `signal-${result.interruptedBy}`;
  if (result.error) return "spawn-error";
  if (result.killFailed) return "kill-failed";
  if (Number.isInteger(result.exitCode)) return `exit-${result.exitCode}`;
  if (result.signal) return `signal-${result.signal}`;
  return "unknown";
}

// Removes only the directory prepareTiming created. Failure is reported and
// does not change the exit code.
export function removeTimingDir(dir, remove = rmSync) {
  if (typeof dir !== "string" || !path.basename(dir).startsWith("pmi-test-timing-")) return;
  try {
    remove(dir, { recursive: true, force: true, maxRetries: 3 });
  } catch (error) {
    report(`could not remove timing directory ${dir} (${error?.code ?? "error"})`);
  }
}

// LM39b: one fixed file of the suite, run alone before the suite, so the same
// file's CPU and wall time can be compared between an AIWS run and a
// standalone run without contention from other test files. Diagnostic only:
// its result never changes the exit code (the file runs again in the suite),
// except when the run is cancelled or its process does not exit (see main).
export const REFERENCE_FILE = "tests/roster-search.test.mjs";
export const REFERENCE_TIMEOUT_MS = 60_000;

/** The spelling of `reference` used in `files`, or null when it is not one of them. */
export function pickReferenceFile(files, reference = REFERENCE_FILE) {
  if (!Array.isArray(files) || typeof reference !== "string" || reference.length === 0) return null;
  const wanted = path.normalize(reference);
  return files.find((file) => typeof file === "string" && file.length > 0 && path.normalize(file) === wanted) ?? null;
}

function referenceResult(status, fields = {}) {
  return { status, cpuMs: null, wallMs: null, pid: null, killDetail: null, interruptedBy: null, killFailed: false, ...fields };
}

/**
 * Runs `file` alone with the same node, flags and probe as the suite, output
 * discarded, bounded by `timeoutMs` (outside the suite deadline) plus the
 * kill grace of runCommandWithDeadline when it has to be killed. SIGINT/SIGTERM
 * during this run kill its process tree exactly like the suite's own handling.
 * Resolves (never rejects) with
 * { status, cpuMs, wallMs, pid, killDetail, interruptedBy, killFailed }:
 * status is "not-in-list", "failed(<code>)" (temp dir), "spawn-error",
 * "kill-failed", "signal-<name>", "timeout", "no-marker", "exit-<code>" or
 * "error(<code>)". CPU and wall time come from the probe's exit marker.
 * `interruptedBy` or `killFailed` means the suite must not start (see main);
 * both can be set at once (a signal, then a kill attempt that failed).
 */
export async function runReferenceFile(
  file,
  { env = process.env, timeoutMs = REFERENCE_TIMEOUT_MS, run = runCommandWithDeadline, makeTempDir = mkdtempSync, tmpRoot = os.tmpdir() } = {},
) {
  if (typeof file !== "string" || file.length === 0) return referenceResult("not-in-list");
  let dir;
  try {
    dir = makeTempDir(path.join(tmpRoot, "pmi-test-timing-ref-"));
  } catch (error) {
    const code = typeof error?.code === "string" ? error.code.slice(0, 20) : "error";
    return referenceResult(`failed(${code})`);
  }
  try {
    const probe = buildTimingArgs().filter((arg) => arg.startsWith("--import="));
    const result = await run(process.execPath, [...probe, ...buildNodeTestArgs([file])], {
      timeoutMs,
      env: { ...env, [TIMING_DIR_ENV]: dir },
      stdio: "ignore",
      // LM39b review 2: same signal handling as the suite (kill the tree, then report).
      handleSignals: true,
    });
    const tracker = new FileTimingTracker({ cpus: () => null });
    tracker.scanDir(dir);
    const entry = tracker.snapshot(tracker.now()).exited[0] ?? null;
    const interruptedBy = typeof result?.interruptedBy === "string" ? result.interruptedBy : null;
    const killFailed = result?.killFailed === true;
    let status;
    if (result?.error) status = "spawn-error";
    else if (killFailed) status = "kill-failed";
    else if (interruptedBy) status = `signal-${interruptedBy}`;
    else if (result?.timedOut) status = "timeout";
    else if (!entry) status = "no-marker";
    else status = endLabel(result);
    return referenceResult(status, {
      cpuMs: entry?.cpuMs ?? null,
      wallMs: entry?.processMs ?? null,
      pid: Number.isInteger(result?.pid) ? result.pid : null,
      killDetail: typeof result?.killDetail === "string" ? result.killDetail.slice(0, 120) : null,
      interruptedBy,
      killFailed,
    });
  } catch (error) {
    return referenceResult(`error(${String(error?.code ?? "x").slice(0, 8)})`);
  } finally {
    removeTimingDir(dir);
  }
}

/**
 * LM39c: exit code when the reference run stopped the runner. A process that
 * did not exit after the kill attempt is a failure (1) even when the run was
 * cancelled by a signal: the 128+signal code would read as a clean
 * cancellation while a process may still be running. A signal alone gives
 * 128+signal number, like the suite. Returns null when the suite may start.
 */
export function referenceStopExitCode(ref) {
  if (!ref || typeof ref !== "object") return null;
  if (ref.killFailed === true) return 1;
  if (typeof ref.interruptedBy === "string" && ref.interruptedBy.length > 0) {
    return resolveExitCode({ timedOut: false, interruptedBy: ref.interruptedBy, killFailed: false });
  }
  return null;
}

// `options` exists for tests only (short deadline / sample interval /
// reference file / injected benchmark and reference run); the CLI always uses
// the defaults.
export async function main(
  files,
  {
    deadlineMs = DEFAULT_DEADLINE_MS,
    loadSampleMs = DEFAULT_HEARTBEAT_MS,
    referenceFile = REFERENCE_FILE,
    benchmark = cpuBenchmark,
    referenceRun = runReferenceFile,
  } = {},
) {
  let nodeArgs;
  try {
    nodeArgs = buildNodeTestArgs(files);
    if (!Number.isInteger(deadlineMs) || deadlineMs <= 0) throw new TypeError("deadlineMs must be a positive integer");
    if (!Number.isInteger(loadSampleMs) || loadSampleMs <= 0) throw new TypeError("loadSampleMs must be a positive integer");
    if (typeof benchmark !== "function" || typeof referenceRun !== "function") throw new TypeError("benchmark and referenceRun must be functions");
  } catch (error) {
    report(`usage: node scripts/run-unit-tests.mjs <test files...> (${error.message})`);
    return USAGE_EXIT_CODE;
  }

  // LM37: per-file timing diagnostics (observation only; flags, deadline and
  // exit codes are unchanged). PMI_TEST_TIMING=0 turns them off.
  const timing = prepareTiming(process.env);
  // LM39b: fixed CPU workload in this process, before any test process starts
  // (outside the deadline). Off with the rest of the diagnostics.
  let bench;
  if (timing.dir) {
    try {
      bench = benchmark();
    } catch {
      bench = null;
    }
  }
  // LM39b: the same file alone, only when it is one of this run's files.
  let ref;
  if (timing.dir) {
    try {
      ref = await referenceRun(pickReferenceFile(files, referenceFile), { env: process.env });
    } catch {
      ref = referenceResult("error");
    }
  }
  // LM39b review 2: a signal during the reference run, or a reference process
  // that did not exit after the kill attempt, stops here: the suite is not
  // started (it would run next to a live process or after the user asked to stop).
  // LM39c: when both happen the kill failure wins: exit code 1, not 128+signal.
  const stopCode = referenceStopExitCode(ref);
  if (stopCode !== null) {
    removeTimingDir(timing.dir);
    const killFailed = ref.killFailed === true;
    const signal = typeof ref.interruptedBy === "string" && ref.interruptedBy.length > 0 ? ref.interruptedBy : null;
    if (killFailed) {
      report(
        `reference run of ${referenceFile} (pid ${ref.pid ?? "?"}) did not exit after the kill attempt ` +
          `${signal ? `that followed ${signal} ` : ""}(${ref.killDetail ?? "no detail"}); it may still be running. ` +
          "The test suite was not started. This is a failure.",
      );
    } else {
      report(`received ${signal} during the reference run; terminated its process tree (pid ${ref.pid ?? "?"}). The test suite was not started.`);
    }
    const endText = killFailed ? `reference-kill-failed${signal ? ` interrupted=${signal}` : ""}` : `reference-signal-${signal}`;
    process.stderr.write(`${SUMMARY_PREFIX} end=${endText} suite=not-started\n`);
    return stopCode;
  }
  const startedAt = Date.now();
  // The runner keeps its own load samples: the reporter is killed with the
  // process tree at the deadline, the runner is not.
  const sampler = timing.dir ? startRunnerSampler({ startedAt, sampleMs: loadSampleMs }) : null;
  let result;
  let summary = [];
  try {
    result = await runCommandWithDeadline(process.execPath, [...timing.args, ...nodeArgs], {
      timeoutMs: deadlineMs,
      env: timing.env,
    });
    sampler?.stop();
    if (sampler && (result.timedOut || result.interruptedBy)) {
      try {
        for (const line of deadlineReportLines(timing.dir, { tracker: sampler.tracker })) process.stderr.write(`${line}\n`);
      } catch (error) {
        report(`timing report failed (${error?.message ?? "error"}); exit code is unchanged`);
      }
    }
    // LM39: built before the marker directory is removed, printed last.
    try {
      if (sampler) sampler.tracker.scanDir(timing.dir);
      summary = summaryLines(sampler?.tracker ?? null, {
        end: endLabel(result),
        envText: `${runEnvironmentText({ tempStatus: timing.status })} ${runtimeDetailText({ bench, ref })}`,
        // LM39d: names only (never values), so the AIWS tail keeps them.
        namesText: nodeEnvNamesText(process.env),
        // LM39 review 2: file CPU share is "complete" only when every test
        // file given to the runner left markers. Distinct spellings only; an
        // over-count can only make the result more conservative (partial).
        expectedFiles: new Set(files).size,
      });
    } catch (error) {
      summary = [`${LOG_PREFIX} summary failed (${String(error?.message ?? "error").slice(0, 120)}); exit code is unchanged`];
    }
  } finally {
    sampler?.stop();
    removeTimingDir(timing.dir);
  }

  if (result.error) {
    report(`failed to start the node test process (${result.error.code ?? "error"})`);
  }
  if (result.timedOut) {
    report(
      `whole-process deadline of ${deadlineMs}ms exceeded; terminated child process tree ` +
        `(pid ${result.pid}, ${result.killDetail ?? "kill pending"}). This is a failure.`,
    );
  }
  if (result.interruptedBy) {
    report(`received ${result.interruptedBy}; terminated child process tree (pid ${result.pid}).`);
  }
  if (result.killFailed) {
    report(`child process tree (pid ${result.pid}) did not exit after the kill attempt; it may still be running.`);
  }
  // LM39b: full node variable name list (names only) for complete logs; the
  // summary carries only their count and fingerprint.
  if (timing.dir) {
    try {
      process.stderr.write(`${runDetailLine(process.env)}\n`);
    } catch {
      // Diagnostics never change the exit code.
    }
  }
  // LM39: AIWS keeps only the end of the log, so the summary goes last.
  for (const line of summary) process.stderr.write(`${line}\n`);

  return resolveExitCode(result);
}

function isMainModule() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return pathToFileURL(realpathSync(entry)).href === import.meta.url;
  } catch {
    return false;
  }
}

if (isMainModule()) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      report(`internal error: ${error?.message ?? error}`);
      process.exitCode = 1;
    },
  );
}

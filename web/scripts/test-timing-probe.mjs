// Loaded with --import by scripts/run-unit-tests.mjs (LM37). Inside each
// node:test file process it writes start/progress/exit markers into
// PMI_TEST_TIMING_DIR (see test-timing.mjs). Progress comes from root-level
// beforeEach/afterEach hooks and is written synchronously in each hook, so it
// reflects the real in-process test state regardless of how the parent buffers
// reporter events, even when a test then blocks the event loop. It does
// nothing in the runner parent process or when the directory variable is not
// set.
import process from "node:process";
import { performance } from "node:perf_hooks";
import path from "node:path";

import { TIMING_DIR_ENV, installProbe } from "./test-timing.mjs";

const dir = process.env[TIMING_DIR_ENV];
const isRunnerParent = process.execArgv.includes("--test");
const entry = process.argv[1];

if (typeof dir === "string" && dir.length > 0 && !isRunnerParent && typeof entry === "string" && entry.length > 0) {
  let nodeTest = null;
  let hookError = null;
  try {
    nodeTest = await import("node:test");
  } catch (error) {
    hookError = error;
  }
  installProbe({
    dir,
    file: path.resolve(entry),
    startedAt: performance.timeOrigin,
    registerHooks: (onStart, onFinish) => {
      if (!nodeTest) throw hookError ?? new Error("node:test unavailable");
      // The test context links a finish to its start (concurrent tests may
      // finish in any order); the name is the fallback.
      nodeTest.beforeEach((t) => onStart(t?.name, t ?? null));
      nodeTest.afterEach((t) => onFinish(t ?? null, t?.name));
    },
  });
}

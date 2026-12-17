// node:test custom reporter entry (LM37). scripts/run-unit-tests.mjs adds it
// next to the spec reporter; it writes per-file timing diagnostics to stderr.
import { DEFAULT_DEADLINE_MS } from "./run-unit-tests.mjs";
import { DEFAULT_HEARTBEAT_MS, createTimingReporter } from "./test-timing.mjs";

export default createTimingReporter({ snapshotAtMs: DEFAULT_DEADLINE_MS - DEFAULT_HEARTBEAT_MS });

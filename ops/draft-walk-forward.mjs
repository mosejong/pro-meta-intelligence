// CLI: node ops/draft-walk-forward.mjs DATASET_JSON OUTPUT_JSON [--unseal-holdout | --forward-from ISO8601]
// Protocol: docs/benchmarks/DRAFT_RULE_WALK_FORWARD_PROTOCOL_2026-11-23.md
// Replays walk_forward_dataset.py output through the unchanged production solo rules and two fixed
// baselines. The output is aggregate-only (no team IDs, no per-state rows) and must stay under outputs/
// until it is reviewed. The HOLDOUT split is replayed only with --unseal-holdout. --forward-from replays only
// first sets observed from that time (not before the 2026-11-24 rule freeze) into a separate FORWARD split
// (docs/benchmarks/DRAFT_RULE_FORWARD_PROTOCOL_2026-12-01.md).
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const lib = await import(new URL("../web/tests/draft-walk-forward-lib.mjs", import.meta.url).href);
const args = process.argv.slice(2);
const unsealHoldout = args.includes("--unseal-holdout");
const forwardAt = args.indexOf("--forward-from");
const forwardFrom = forwardAt >= 0 ? args[forwardAt + 1] : undefined;
if (forwardAt >= 0 && !forwardFrom) throw new Error("--forward-from needs an ISO-8601 time");
const [input, output, ...extra] = args.filter((arg, index) => arg !== "--unseal-holdout" && index !== forwardAt && index !== forwardAt + 1);
if (!input || !output || extra.length) throw new Error("Usage: node ops/draft-walk-forward.mjs DATASET_JSON OUTPUT_JSON [--unseal-holdout | --forward-from ISO8601]");
const outputs = resolve(fileURLToPath(new URL("../outputs/", import.meta.url)));
if (!resolve(output).startsWith(outputs + sep)) throw new Error("Write evaluation results under outputs/");

const dataset = JSON.parse(await readFile(resolve(input), "utf8"));
const { vite, api } = await lib.loadProductionApi();
try {
  const result = lib.evaluateWalkForward(dataset, api, { unsealHoldout, ...(forwardFrom ? { forwardFrom } : {}) });
  await mkdir(dirname(resolve(output)), { recursive: true });
  await writeFile(resolve(output), JSON.stringify(result, null, 2) + "\n");
  console.log("WALK_FORWARD_BRIEF " + JSON.stringify({ holdout_unsealed: result.holdout_unsealed, forward_window: result.forward_window ?? null, outcome_source: result.outcome_source.content_hash, splits: lib.briefOf(result) }, null, 1));
} finally { await vite.close(); }

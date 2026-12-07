// CLI: node scripts/room-smoke.mjs ENDPOINT --origin ORIGIN [--json OUTPUT]
//
// Read-only smoke check of a running friend-room server, as a browser on ORIGIN would see it. It never creates,
// joins or changes a room (no rate-limit use, no credentials): health and protocol, CORS preflight for the real
// site origin, refusal of a foreign origin, a JSON 404 for an unknown room and refusal of query-string secrets.
// Exit 0 = all checks pass, 1 = a check failed, 2 = usage error. Used by `npm run room:smoke`, the recovery
// runbook and the production watchdog (only when a room endpoint is configured).
import { writeFile } from "node:fs/promises";

const args = process.argv.slice(2);
const value = (flag) => { const index = args.indexOf(flag); return index >= 0 ? args[index + 1] : undefined; };
const endpointText = args.find((arg, index) => !arg.startsWith("--") && !["--origin", "--json"].includes(args[index - 1]));
const origin = value("--origin");
const output = value("--json");
const loopback = (host) => host === "localhost" || host === "[::1]" || /^127\.\d+\.\d+\.\d+$/.test(host);

// Usage errors stop before any request is made, so exiting at once leaves no network handles behind.
function usage(message) { console.error(`room-smoke: ${message}\nUsage: node scripts/room-smoke.mjs ENDPOINT --origin ORIGIN [--json OUTPUT]`); process.exit(2); }
let endpoint;
try { endpoint = new URL(endpointText ?? ""); } catch { usage("ENDPOINT must be an absolute URL"); }
if (endpoint.protocol !== "https:" && !(endpoint.protocol === "http:" && loopback(endpoint.hostname))) usage("ENDPOINT must be https (http only for loopback)");
if (endpoint.search || endpoint.hash) usage("ENDPOINT must not carry a query or fragment");
let originUrl;
try { originUrl = new URL(origin ?? ""); } catch { usage("--origin must be an exact origin"); }
if (originUrl.origin !== origin) usage("--origin must be an exact origin");
const base = endpoint.href.replace(/\/$/, "");
const FOREIGN = "https://room-smoke.invalid";
const UNKNOWN_ROOM = "AAAAAAAAAAAAAAAAAAAAAA"; // 22 characters, never issued (ids are random)

async function call(path, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(base + path, { ...init, signal: controller.signal, redirect: "manual", cache: "no-store" });
    // Always consume or cancel the body so no socket is left mid-read when the script ends.
    let body = null;
    if (response.headers.get("content-type")?.includes("application/json")) { try { body = await response.json(); } catch { body = null; } }
    else { try { await response.body?.cancel(); } catch { /* already closed */ } }
    return { status: response.status, headers: response.headers, body };
  } finally { clearTimeout(timer); }
}

const checks = [];
async function check(id, run) {
  try { const detail = await run(); checks.push({ id, ok: detail.ok, observed: detail.observed }); }
  catch (error) { checks.push({ id, ok: false, observed: { error: error?.name === "AbortError" ? "TIMEOUT" : "REQUEST_FAILED" } }); }
}

await check("HEALTH", async () => {
  const r = await call("/health", { headers: { Origin: origin } });
  return { ok: r.status === 200 && r.body?.status === "ok" && r.body?.protocol === 1 && ["ephemeral", "file"].includes(r.body?.storage),
    observed: { status: r.status, protocol: r.body?.protocol ?? null, storage: r.body?.storage ?? null } };
});
await check("CORS_PREFLIGHT_SITE", async () => {
  const r = await call("/v1/rooms", { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type,authorization" } });
  const allowOrigin = r.headers.get("access-control-allow-origin");
  const methods = (r.headers.get("access-control-allow-methods") ?? "").toUpperCase();
  const headers = (r.headers.get("access-control-allow-headers") ?? "").toLowerCase();
  return { ok: r.status === 204 && allowOrigin === origin && methods.includes("POST") && headers.includes("authorization") && headers.includes("content-type"),
    observed: { status: r.status, allow_origin_matches: allowOrigin === origin } };
});
await check("FOREIGN_ORIGIN_REFUSED", async () => {
  const r = await call("/health", { headers: { Origin: FOREIGN } });
  return { ok: r.status === 403 && r.body?.error?.code === "ORIGIN_DENIED" && !r.headers.get("access-control-allow-origin"), observed: { status: r.status, code: r.body?.error?.code ?? null } };
});
await check("UNKNOWN_ROOM_JSON_404", async () => {
  const r = await call(`/v1/rooms/${UNKNOWN_ROOM}`, { headers: { Origin: origin } });
  return { ok: r.status === 404 && typeof r.body?.error?.code === "string" && r.headers.get("cache-control")?.includes("no-store"), observed: { status: r.status, code: r.body?.error?.code ?? null } };
});
await check("QUERY_SECRETS_REFUSED", async () => {
  const r = await call("/health?token=smoke", { headers: { Origin: origin } });
  return { ok: r.status === 400 && r.body?.error?.code === "QUERY_NOT_ALLOWED", observed: { status: r.status, code: r.body?.error?.code ?? null } };
});

const ok = checks.every((item) => item.ok);
// The endpoint host is printed (it is the public address); no tokens exist in this check.
const summary = { schema: "room-smoke-v1", endpoint_host: endpoint.host, origin, checked_at: new Date().toISOString(), status: ok ? "HEALTHY" : "UNHEALTHY",
  failed_checks: checks.filter((item) => !item.ok).map((item) => item.id), checks };
if (output) await writeFile(output, JSON.stringify(summary, null, 2) + "\n");
for (const item of checks) console.log(`${item.ok ? "PASS" : "FAIL"} ${item.id} ${JSON.stringify(item.observed)}`);
console.log(`RESULT: ${summary.status}`);
// Set the code and let Node exit on its own once fetch sockets close: an immediate process.exit() while the
// HTTP client is still closing handles aborted with a libuv assertion on Windows (observed in review).
process.exitCode = ok ? 0 : 1;

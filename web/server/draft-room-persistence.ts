import { createHash, randomBytes } from "node:crypto";
import { closeSync, chmodSync, fsyncSync, lstatSync, openSync, readFileSync, realpathSync, renameSync, unlinkSync, writeSync, type Stats } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { championAssetId } from "../app/champion-assets";
import { SHARE_CHAMPIONS } from "../app/share-champion-ids";
import { applyDraftSelection, completeFearlessGame, DRAFT_MODEL_VERSION, fearlessLocks, type DraftGame, type DraftSelection } from "../app/draft-agent";
import { isRadarReport, type RadarReport } from "../app/radar-types";
import type { RoomSnapshot } from "./draft-room-store";

/**
 * Opt-in, single-process, single-writer local file backend for DraftRoomStore.
 * The file holds live seat credentials (host/guest/invite/view). It is server-only sensitive data:
 * it is NOT encrypted, is written with POSIX mode 0600 (no equivalent ACL hardening on Windows),
 * and must never live under a public/static/deploy directory.
 *
 * State v3 (written by this version) is v2 plus one room field, `guest_retry_sha256`: null, or the SHA-256 (hex)
 *   of the room id and the join retry key the RED seat was taken with (never the key itself). It lets the same
 *   browser recover its RED seat after a join response was lost; legacy seats (null) cannot be claimed later.
 * State v2 (read only, rooms load with guest_retry_sha256 = null):
 *   { schema, version: 2, feed, saved_at, reports, rooms }
 *   - `reports`: [{ identity, report }] - every public report a live room was created with plus the active
 *     one, each stored once (keyed by the sha256 of its JSON text, which `identity.sha256` must equal).
 *   - `feed`: the identity of the ACTIVE report (the one new rooms were created with when the file was saved).
 *     It must reference a stored report. On start the report the server is started with (the feed file)
 *     becomes active instead; the stored active report is kept only while a live room still uses it and is
 *     dropped on the next write otherwise. A reload replaces the active report through a normal write.
 *   - `rooms`: each room's credentials/snapshot/actions plus `report_sha256`, the report it was created with.
 *     Its draft is re-validated against THAT report on load.
 *   Only reports referenced by a live room or the active hash are written. A write that would exceed
 *   MAX_STATE_BYTES is refused (the mutation fails); live rooms are never deleted to make space.
 * State v1 (older single-feed files) still loads only when the starting report, or (LM29) the unmodified feed file
 * the starting report was derived from (`legacy`), has exactly the file's feed identity; loading never rewrites the file. The next real mutation writes v3 (a v2 file whose active report differs
 * from the starting one is saved as v3 on start, as before).
 */
export const STATE_SCHEMA = "draft-room-state";
export const STATE_VERSION = 3;
/** v2: per-report rooms without join retry digests. */
export const PREVIOUS_STATE_VERSION = 2;
export const LEGACY_STATE_VERSION = 1;
export const MAX_STATE_BYTES = 8 * 1024 * 1024;
export const MAX_PERSISTED_ROOMS = 1000;
export const MAX_PERSISTED_ACTIONS = 256;

export class PersistenceError extends Error {
  constructor(public code: string, message: string) { super(message); this.name = "PersistenceError"; }
}
export interface DraftRoomPersistence {
  readonly mode: "file";
  /** Returns null only when no state file exists yet. Any other problem throws (fail closed). */
  load(): string | null;
  /** Atomically replaces the state or throws; a throw must leave the previous file intact. */
  save(text: string): void;
}
export type PersistedRoom = {
  snapshot: RoomSnapshot; host: string; guest: string | null; invite: string; view: string;
  actions: [string, string][];
};
/**
 * A room as stored in state v3: the v1 fields, the hash of the report the room was created with (v2) and the join
 * retry digest of its RED seat (v3; null for legacy seats, empty seats and rooms read from v1/v2 files).
 */
export type StoredRoom = { report_sha256: string; guest_retry_sha256: string | null } & PersistedRoom;
export type FeedIdentity = { sha256: string; patch_id: string; cutoff: string; model_version: string };
/** A validated report with its identity and the exact JSON text the hash was computed over. */
export type StoredReport = { identity: FeedIdentity; report: RadarReport; text: string };
/** `active` is the hash of the report the file marks as active for new rooms (v1: the identical starting report). */
export type RestoredState = { version: 1 | 2 | 3; rooms: StoredRoom[]; reports: Map<string, StoredReport>; active: string };

export function storedReport(report: RadarReport): StoredReport {
  const text = JSON.stringify(report);
  return { report, text, identity: { sha256: createHash("sha256").update(text).digest("hex"), patch_id: report.patch_id, cutoff: report.cutoff, model_version: DRAFT_MODEL_VERSION } };
}
export function feedIdentity(report: RadarReport): FeedIdentity {
  return storedReport(report).identity;
}
export const actionFingerprint = (kind: unknown, championId: unknown) =>
  createHash("sha256").update(JSON.stringify([kind, championId ?? null])).digest("base64url");

// A function declaration (not an arrow const) so `if (bad) fail(...)` narrows types for the compiler.
function fail(code: string): never {
  throw new PersistenceError(code, `Draft room state rejected (${code}); the file was left unchanged.`);
}
const isActionEntry = (value: unknown): value is [string, string] =>
  Array.isArray(value) && value.length === 2 && typeof value[0] === "string" && typeof value[1] === "string" &&
  ACTION_KEY.test(value[0]) && FINGERPRINT.test(value[1]);
const TOKEN = /^[A-Za-z0-9_-]{32}$/, RETRY_DIGEST = /^[0-9a-f]{64}$/, ROOM_ID = /^[A-Za-z0-9_-]{22}$/, ACTION_KEY = /^(BLUE|RED):[A-Za-z0-9_-]{12,80}$/, FINGERPRINT = /^[A-Za-z0-9_-]{43}$/;
const canonical = new Map(SHARE_CHAMPIONS.flatMap(([name, id]) => [[championAssetId(name).toLowerCase(), id], [id.toLowerCase(), id]] as [string, string][]));
const record = (value: unknown, keys: string[], code: string): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(code);
  const own = Object.keys(value as object);
  if (own.length !== keys.length || !keys.every(key => own.includes(key))) fail(code);
  return value as Record<string, unknown>;
};
const isoTime = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(Date.parse(value)).toISOString() === value;
const SELECTION_KEYS = ["side", "kind", "slot", "phase", "turn", "champion_id"];
function storedSelections(value: unknown, max: number): DraftSelection[] {
  if (!Array.isArray(value) || value.length > max) fail("ILLEGAL_DRAFT");
  return (value as unknown[]).map(item => {
    const selection = record(item, SELECTION_KEYS, "ILLEGAL_DRAFT");
    const id = selection.champion_id;
    if (typeof id !== "string" || id.length > 80 || canonical.get(championAssetId(id).toLowerCase()) !== id) fail("ILLEGAL_DRAFT");
    return selection as unknown as DraftSelection;
  });
}

/** Re-derives the draft with the same validators the live store uses; any divergence is illegal. */
function validateDraft(snapshot: Record<string, unknown>, report: RadarReport) {
  const teams = report.opponent_prep?.teams ?? [];
  const blue = snapshot.blueTeamId, red = snapshot.redTeamId, first = snapshot.firstPickSide;
  if (typeof blue !== "string" || typeof red !== "string" || blue === red || !teams.some(t => t.team_id === blue) || !teams.some(t => t.team_id === red)) fail("ILLEGAL_DRAFT");
  if (first !== "BLUE" && first !== "RED") fail("ILLEGAL_DRAFT");
  if (!Array.isArray(snapshot.games) || snapshot.games.length > 9) fail("ILLEGAL_DRAFT");
  let games: DraftGame[] = [];
  for (const raw of snapshot.games as unknown[]) {
    const game = record(raw, ["blue_team_id", "red_team_id", "selections"], "ILLEGAL_DRAFT");
    if (game.blue_team_id !== blue || game.red_team_id !== red) fail("ILLEGAL_DRAFT");
    const stored = { blue_team_id: blue as string, red_team_id: red as string, selections: storedSelections(game.selections, 20) };
    const next = completeFearlessGame(games, stored);
    if (next === games || !isDeepStrictEqual(next.at(-1), stored)) fail("ILLEGAL_DRAFT");
    games = next;
  }
  const stored = storedSelections(snapshot.selections, 20), locks = fearlessLocks(games);
  let replay: DraftSelection[] = [];
  for (const selection of stored) {
    const next = applyDraftSelection(replay, selection.champion_id, locks, first as "BLUE" | "RED");
    if (next === replay) fail("ILLEGAL_DRAFT");
    replay = next;
  }
  if (!isDeepStrictEqual(replay, stored)) fail("ILLEGAL_DRAFT");
}

/**
 * State v3 text. Report bodies are spliced in from their cached JSON text (the exact bytes that were hashed),
 * so a write does not re-serialize megabytes of unchanged public data.
 */
export function encodeState(active: FeedIdentity, reports: StoredReport[], rooms: StoredRoom[], now: number) {
  if (rooms.length > MAX_PERSISTED_ROOMS) fail("STATE_TOO_LARGE");
  const keys = new Set(reports.map(stored => stored.identity.sha256));
  if (keys.size !== reports.length || !keys.has(active.sha256) || rooms.some(room => !keys.has(room.report_sha256))) fail("STATE_CORRUPT");
  const head = JSON.stringify({ schema: STATE_SCHEMA, version: STATE_VERSION, feed: active, saved_at: new Date(now).toISOString() });
  const parts = reports.map(stored => `{"identity":${JSON.stringify(stored.identity)},"report":${stored.text}}`);
  const text = `${head.slice(0, -1)},"reports":[${parts.join(",")}],"rooms":${JSON.stringify(rooms)}}`;
  if (Buffer.byteLength(text, "utf8") > MAX_STATE_BYTES) fail("STATE_TOO_LARGE");
  return text;
}

/**
 * `legacy` (optional): the unmodified feed file report when the starting report was derived from it (LM29 adds
 * the custom teams). A v1 file written on that feed still vouches for its rooms with that exact report.
 */
type DecodeContext = { report: RadarReport; identity: FeedIdentity; now: number; ttlMs: number; maxRooms: number; legacy?: StoredReport };
const IDENTITY_KEYS = ["sha256", "patch_id", "cutoff", "model_version"];
const ROOM_KEYS = ["snapshot", "host", "guest", "invite", "view", "actions"];
const SNAPSHOT_KEYS = ["id", "revision", "patch_id", "cutoff", "model_version", "blueTeamId", "redTeamId", "firstPickSide", "selections", "games", "seats", "status", "expiresAt"];

/** Validates one room against the report it was created with; returns null when it has already expired. */
function decodeRoom(room: Record<string, unknown>, report: RadarReport, context: DecodeContext, ids: Set<string>, secrets: Set<string>): PersistedRoom | null {
  const snapshot = record(room.snapshot, SNAPSHOT_KEYS, "STATE_CORRUPT");
  if (typeof snapshot.id !== "string" || !ROOM_ID.test(snapshot.id) || ids.has(snapshot.id)) fail("STATE_CORRUPT");
  ids.add(snapshot.id as string);
  if (snapshot.patch_id !== report.patch_id || snapshot.cutoff !== report.cutoff || snapshot.model_version !== DRAFT_MODEL_VERSION) fail("FEED_MISMATCH");
  if (!Number.isSafeInteger(snapshot.revision) || (snapshot.revision as number) < 0) fail("STATE_CORRUPT");
  const tokens = [room.host, room.invite, room.view, ...(room.guest === null ? [] : [room.guest])];
  for (const token of tokens) {
    if (typeof token !== "string" || !TOKEN.test(token) || secrets.has(token)) fail("CREDENTIAL_INVALID");
    secrets.add(token as string);
  }
  const seats = record(snapshot.seats, ["BLUE", "RED"], "STATE_CORRUPT");
  if (seats.BLUE !== true || seats.RED !== (room.guest !== null)) fail("CREDENTIAL_INVALID");
  validateDraft(snapshot, report);
  const status = !seats.RED ? "WAITING" : (snapshot.selections as unknown[]).length === 20 ? "COMPLETE" : "DRAFTING";
  if (snapshot.status !== status) fail("ILLEGAL_DRAFT");
  if (!isoTime(snapshot.expiresAt)) fail("STATE_CORRUPT");
  const expiresAt = Date.parse(snapshot.expiresAt as string);
  if (expiresAt > context.now + context.ttlMs) fail("EXPIRY_INVALID");
  if (!Array.isArray(room.actions) || room.actions.length > MAX_PERSISTED_ACTIONS) fail("STATE_CORRUPT");
  const keys = new Set<string>();
  for (const action of room.actions as unknown[]) {
    if (!isActionEntry(action)) fail("STATE_CORRUPT");
    const [key] = action;
    if (keys.has(key) || (key.startsWith("RED:") && room.guest === null)) fail("STATE_CORRUPT");
    keys.add(key);
  }
  if (expiresAt <= context.now) return null;
  const { snapshot: kept, host, guest, invite, view, actions } = structuredClone(room) as unknown as PersistedRoom;
  return { snapshot: kept, host, guest, invite, view, actions };
}

/** Every stored report must pass the public report validator and hash to its own key. */
function decodeReports(value: unknown): Map<string, StoredReport> {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_PERSISTED_ROOMS + 1) fail("STATE_CORRUPT");
  const reports = new Map<string, StoredReport>();
  for (const raw of value as unknown[]) {
    const item = record(raw, ["identity", "report"], "STATE_CORRUPT");
    const identity = record(item.identity, IDENTITY_KEYS, "STATE_CORRUPT");
    if (IDENTITY_KEYS.some(key => typeof identity[key] !== "string")) fail("STATE_CORRUPT");
    if (identity.model_version !== DRAFT_MODEL_VERSION) fail("FEED_MISMATCH");
    if (!isRadarReport(item.report) || !item.report.opponent_prep) fail("REPORT_INVALID");
    const stored = storedReport(item.report);
    if (!isDeepStrictEqual(identity, stored.identity)) fail("REPORT_MISMATCH");
    if (reports.has(stored.identity.sha256)) fail("STATE_CORRUPT");
    reports.set(stored.identity.sha256, stored);
  }
  return reports;
}

/**
 * Validates the whole file before anything is restored (fail closed, never a partial restore).
 * Expired rooms are validated, then dropped, never extended.
 */
export function decodeState(text: string, context: DecodeContext): RestoredState {
  if (Buffer.byteLength(text, "utf8") > MAX_STATE_BYTES) fail("STATE_TOO_LARGE");
  let data: unknown;
  try { data = JSON.parse(text); } catch { fail("STATE_CORRUPT"); }
  if (!data || typeof data !== "object" || Array.isArray(data)) fail("STATE_CORRUPT");
  const { schema, version } = data as Record<string, unknown>;
  if (schema !== STATE_SCHEMA || (version !== STATE_VERSION && version !== PREVIOUS_STATE_VERSION && version !== LEGACY_STATE_VERSION)) fail("STATE_SCHEMA");
  const legacy = version === LEGACY_STATE_VERSION, withRetry = version === STATE_VERSION;
  const top = record(data, legacy ? ["schema", "version", "feed", "saved_at", "rooms"] : ["schema", "version", "feed", "saved_at", "reports", "rooms"], "STATE_CORRUPT");
  const feed = record(top.feed, IDENTITY_KEYS, "STATE_CORRUPT");
  let reports: Map<string, StoredReport>;
  // v1 rooms use the starting report, or (LM29) the unmodified feed file the starting report was derived from.
  const fromFeedFile = legacy && context.legacy !== undefined && isDeepStrictEqual(feed, context.legacy.identity);
  const v1 = { identity: fromFeedFile ? context.legacy!.identity : context.identity, report: fromFeedFile ? context.legacy!.report : context.report };
  if (legacy) {
    // v1 had one feed and no report body: only the identical report can vouch for its rooms.
    if (!isDeepStrictEqual(feed, v1.identity)) fail("FEED_MISMATCH");
    reports = new Map([[v1.identity.sha256, fromFeedFile ? context.legacy! : storedReport(v1.report)]]);
  } else {
    reports = decodeReports(top.reports);
    const active = typeof feed.sha256 === "string" ? reports.get(feed.sha256) : undefined;
    if (!active || !isDeepStrictEqual(feed, active.identity)) fail("FEED_MISMATCH");
  }
  if (!isoTime(top.saved_at)) fail("STATE_CORRUPT");
  if (!Array.isArray(top.rooms) || top.rooms.length > Math.min(MAX_PERSISTED_ROOMS, context.maxRooms)) fail("ROOM_LIMIT");
  const ids = new Set<string>(), secrets = new Set<string>(), referenced = new Set<string>([feed.sha256 as string]), rooms: StoredRoom[] = [];
  for (const raw of top.rooms as unknown[]) {
    const room = record(raw, legacy ? ROOM_KEYS : withRetry ? ["report_sha256", ...ROOM_KEYS, "guest_retry_sha256"] : ["report_sha256", ...ROOM_KEYS], "STATE_CORRUPT");
    // A retry digest belongs to a taken RED seat only; v1/v2 rooms never had one and are not given one.
    const retry = withRetry ? room.guest_retry_sha256 : null;
    if (retry !== null && (typeof retry !== "string" || !RETRY_DIGEST.test(retry) || room.guest === null)) fail("CREDENTIAL_INVALID");
    const sha = legacy ? v1.identity.sha256 : room.report_sha256;
    const stored = typeof sha === "string" ? reports.get(sha) : undefined;
    if (!stored) fail("REPORT_MISSING");
    referenced.add(stored.identity.sha256);
    const kept = decodeRoom(room, stored.report, context, ids, secrets);
    if (kept) rooms.push({ report_sha256: stored.identity.sha256, guest_retry_sha256: retry as string | null, ...kept });
  }
  // Every stored report must be in use; an orphan body is never something this store writes.
  if ([...reports.keys()].some(key => !referenced.has(key))) fail("STATE_CORRUPT");
  return { version: legacy ? 1 : withRetry ? 3 : 2, rooms, reports, active: feed.sha256 as string };
}

/** Directory names that are (or are built into) statically served output in this project or common hosts. */
const PUBLIC_SEGMENT = /^(public|static|static-site|\.site-public|www|htdocs|_site|build|out|dist(-.*)?|\.next|\.output|\.vercel|\.netlify)$/i;
const fold = (value: string) => process.platform === "win32" ? value.toLowerCase() : value;
const inside = (root: string, path: string) => {
  const rel = relative(fold(root), fold(path));
  // Only an exact ".." segment escapes the root; a child named "..cache" is still inside it.
  const escapes = rel === ".." || rel.startsWith(".." + sep);
  return rel === "" || (!escapes && !isAbsolute(rel));
};
/** Resolves symlinks/junctions of the nearest existing ancestor so aliases cannot hide a public target. */
function realTarget(path: string) {
  const rest: string[] = [];
  let current = path;
  for (;;) {
    try { return join(realpathSync.native(current), ...rest.reverse()); }
    catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "ENOENT" && code !== "ENOTDIR") fail("INVALID_PATH");
      const parent = dirname(current);
      if (parent === current) fail("INVALID_PATH");
      rest.push(basename(current)); current = parent;
    }
  }
}
function assertServerOnly(path: string, forbiddenRoots: string[]) {
  for (const candidate of new Set([path, realTarget(path)])) {
    if (candidate.split(/[\\/]+/).slice(0, -1).some(part => PUBLIC_SEGMENT.test(part))) fail("PUBLIC_PATH");
    for (const root of forbiddenRoots) {
      if (inside(root, candidate) || inside(realTarget(root), candidate)) fail("PUBLIC_PATH");
    }
  }
}
/**
 * Rejects paths that could be served statically, including via a symlink/junction parent. The check is
 * repeated before every load/save because a link can be swapped after startup. Single writer only.
 * `forbiddenRoots` adds deployment roots explicitly.
 */
export function createFileRoomPersistence(filePath: string, options: { forbiddenRoots?: string[]; maxBytes?: number } = {}): DraftRoomPersistence {
  if (typeof filePath !== "string" || !filePath.trim()) fail("INVALID_PATH");
  const path = resolve(filePath), maxBytes = Math.min(options.maxBytes ?? MAX_STATE_BYTES, MAX_STATE_BYTES);
  const roots = (options.forbiddenRoots ?? []).map(root => resolve(root));
  assertServerOnly(path, roots);
  return {
    mode: "file",
    load() {
      assertServerOnly(path, roots);
      let stat: Stats;
      try { stat = lstatSync(path); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; fail("STATE_UNREADABLE"); }
      if (!stat.isFile()) fail("STATE_UNREADABLE");
      if (stat.size > maxBytes) fail("STATE_TOO_LARGE");
      let bytes: Buffer;
      try { bytes = readFileSync(path); } catch { fail("STATE_UNREADABLE"); }
      if (bytes.length > maxBytes) fail("STATE_TOO_LARGE");
      try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { fail("STATE_CORRUPT"); }
    },
    save(text) {
      assertServerOnly(path, roots);
      const bytes = Buffer.from(text, "utf8");
      if (bytes.length > maxBytes) fail("STATE_TOO_LARGE");
      const temp = join(dirname(path), `.${basename(path)}.${randomBytes(6).toString("hex")}.tmp`);
      let fd: number | undefined;
      try {
        fd = openSync(temp, "wx", 0o600);
        for (let offset = 0; offset < bytes.length;) offset += writeSync(fd, bytes, offset, bytes.length - offset);
        fsyncSync(fd); closeSync(fd); fd = undefined;
        renameSync(temp, path);
      } catch {
        if (fd !== undefined) { try { closeSync(fd); } catch { /* already closed */ } }
        try { unlinkSync(temp); } catch { /* not created */ }
        fail("STATE_WRITE_FAILED");
      }
      try { chmodSync(path, 0o600); } catch { /* best effort; Windows ignores POSIX modes */ }
    },
  };
}

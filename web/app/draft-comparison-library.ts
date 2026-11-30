import { MAX_DRAFT_COMPARISON_BYTES, replayDraftComparison, type DraftComparisonReplay } from "./draft-comparison";
import { PRACTICE_NAME_MAX, validatePracticeName } from "./draft-practice-library";

/**
 * On-device library of saved draft A/B comparisons (IndexedDB, separate database from the practice library).
 *
 * The stored body is exactly the text of the existing "A/B 비교 JSON 저장" export (`serializeDraftComparison`):
 * the public analysis snapshot plus both frozen inputs and the recorded result. Nothing new is invented here:
 * saving requires that text to replay (`replayDraftComparison`), and opening replays it again and returns the
 * same read-only result as opening the JSON file. Opening never touches the current draft, roster, baseline A,
 * assumption values/seed or a room. No experiment result, season effect or win rate is stored.
 *
 * Limits: at most COMPARISON_LIMIT entries, names validated like practice names (trim, 1–50 code points, no
 * control/bidi characters, unique by NFC/case), bodies up to the export limit (16MB). Damaged entries are listed
 * and stay until deleted; a failed or refused save leaves every existing entry as it was.
 */
export const COMPARISON_DB_NAME = "pro-meta-draft-comparison-library";
export const COMPARISON_DB_VERSION = 1;
export const COMPARISON_LIMIT = 5;
export const COMPARISON_TIMEOUT_MS = 10_000;
export const COMPARISON_ENTRY_VERSION = 1;
const ENTRIES = "entries";
const BODIES = "bodies";

export type ComparisonSummary = { patch_id: string; cutoff: string; blue: string; red: string; game_number: number; comparison_schema: string };
export type ComparisonEntry = { schema_version: typeof COMPARISON_ENTRY_VERSION; id: string; name: string; created_at: string; summary: ComparisonSummary };
export type ComparisonList = { entries: ComparisonEntry[]; damaged: string[] };
export type ComparisonErrorCode =
  | "NAME_EMPTY" | "NAME_TOO_LONG" | "NAME_INVALID_CHARS" | "NAME_DUPLICATE" | "LIMIT" | "INVALID" | "TOO_LARGE"
  | "QUOTA" | "BLOCKED" | "TIMEOUT" | "UNAVAILABLE" | "NOT_FOUND" | "CORRUPT" | "FAILED";
export class ComparisonLibraryError extends Error {
  constructor(readonly code: ComparisonErrorCode, readonly detail?: string) { super(code); }
}
export const COMPARISON_ERROR_TEXT: Record<ComparisonErrorCode, string> = {
  NAME_EMPTY: "비교 이름을 입력하세요.",
  NAME_TOO_LONG: `비교 이름은 ${PRACTICE_NAME_MAX}자 이하로 입력하세요.`,
  NAME_INVALID_CHARS: "이름에 쓸 수 없는 문자가 있습니다.",
  NAME_DUPLICATE: "같은 이름의 비교가 이미 있습니다.",
  LIMIT: `비교 보관함은 최대 ${COMPARISON_LIMIT}개입니다. 기존 비교를 삭제한 뒤 저장하세요.`,
  INVALID: "지금 A/B 비교를 저장할 수 없습니다.",
  TOO_LARGE: "비교가 16MB를 넘어 저장하지 않았습니다.",
  QUOTA: "이 기기의 저장 공간이 부족해 저장하지 못했습니다. 기존 항목은 그대로입니다.",
  BLOCKED: "다른 탭이 보관함을 사용 중입니다. 다른 탭을 닫고 다시 시도하세요.",
  TIMEOUT: "보관함 응답이 늦어 중단했습니다. 기존 항목은 그대로입니다.",
  UNAVAILABLE: "이 브라우저에서는 기기 보관함을 쓸 수 없습니다. JSON 저장을 이용하세요.",
  NOT_FOUND: "보관한 비교를 찾지 못했습니다.",
  CORRUPT: "보관한 비교가 손상되어 열지 않았습니다. 삭제할 수 있습니다.",
  FAILED: "보관함 작업에 실패했습니다. 기존 항목은 그대로입니다.",
};
export const comparisonErrorText = (error: unknown) => {
  if (!(error instanceof ComparisonLibraryError)) return COMPARISON_ERROR_TEXT.FAILED;
  return error.detail ? `${COMPARISON_ERROR_TEXT[error.code]} ${error.detail}` : COMPARISON_ERROR_TEXT[error.code];
};

const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const exactKeys = (value: Record<string, unknown>, keys: readonly string[]) => Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
const ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;
const SUMMARY_KEYS = ["patch_id", "cutoff", "blue", "red", "game_number", "comparison_schema"] as const;
/** Summary text limit. Anything the replay accepts but that exceeds it is refused at save time (never written). */
export const SUMMARY_TEXT_MAX = 1000;
const shortText = (value: unknown) => typeof value === "string" && value.length > 0 && value.length <= SUMMARY_TEXT_MAX;

function nameCheck(raw: unknown, existing: readonly string[] = []) {
  const checked = validatePracticeName(raw, existing);
  return checked.ok ? checked : { ok: false as const, code: checked.code as ComparisonErrorCode };
}

/** Untrusted stored entry → typed entry or null (damaged or unsupported). */
export function parseComparisonEntry(value: unknown): ComparisonEntry | null {
  if (!record(value) || !exactKeys(value, ["schema_version", "id", "name", "created_at", "summary"])) return null;
  if (value.schema_version !== COMPARISON_ENTRY_VERSION || typeof value.id !== "string" || !ID_PATTERN.test(value.id)) return null;
  const name = nameCheck(value.name);
  if (!name.ok || name.name !== value.name) return null;
  if (typeof value.created_at !== "string" || Number.isNaN(Date.parse(value.created_at)) || new Date(value.created_at).toISOString() !== value.created_at) return null;
  const summary = value.summary;
  if (!record(summary) || !exactKeys(summary, SUMMARY_KEYS) || !shortText(summary.patch_id) || !shortText(summary.cutoff) || !shortText(summary.blue) || !shortText(summary.red)
    || !Number.isSafeInteger(summary.game_number) || (summary.game_number as number) < 1 || (summary.game_number as number) > 100 || !shortText(summary.comparison_schema)) return null;
  return { schema_version: COMPARISON_ENTRY_VERSION, id: value.id, name: name.name, created_at: value.created_at,
    summary: { patch_id: summary.patch_id as string, cutoff: summary.cutoff as string, blue: summary.blue as string, red: summary.red as string, game_number: summary.game_number as number, comparison_schema: summary.comparison_schema as string } };
}

type Replayed = Extract<DraftComparisonReplay, { ok: true }>;
const summaryOf = (replay: Replayed): ComparisonSummary => ({ patch_id: replay.a.patch, cutoff: replay.a.cutoff, blue: replay.a.teams.BLUE.name, red: replay.a.teams.RED.name, game_number: replay.a.games.length + 1, comparison_schema: replay.schema });
const sameSummary = (a: ComparisonSummary, b: ComparisonSummary) => SUMMARY_KEYS.every((key) => a[key] === b[key]);

function replayText(text: unknown): Replayed | { ok: false; code: ComparisonErrorCode; message: string } {
  if (typeof text !== "string") return { ok: false, code: "CORRUPT", message: "" };
  if (new TextEncoder().encode(text).byteLength > MAX_DRAFT_COMPARISON_BYTES) return { ok: false, code: "TOO_LARGE", message: "" };
  let result: DraftComparisonReplay;
  try { result = replayDraftComparison(text); } catch { return { ok: false, code: "CORRUPT", message: "" }; }
  return result.ok ? result : { ok: false, code: "CORRUPT", message: result.message };
}

function storageCode(error: unknown): ComparisonErrorCode {
  if (error instanceof ComparisonLibraryError) return error.code;
  const name = record(error) || error instanceof Error ? (error as { name?: unknown }).name : undefined;
  return name === "QuotaExceededError" ? "QUOTA" : "FAILED";
}
function defaultId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
type LibraryOptions = { indexedDB?: () => IDBFactory | undefined; timeoutMs?: number; now?: () => Date; newId?: () => string };

export function createComparisonLibrary(options: LibraryOptions = {}) {
  const factory = options.indexedDB ?? (() => (typeof indexedDB === "undefined" ? undefined : indexedDB));
  const timeoutMs = options.timeoutMs ?? COMPARISON_TIMEOUT_MS;
  const now = options.now ?? (() => new Date());
  const newId = options.newId ?? defaultId;

  /** Bounded open; a late success after timeout/blocked is closed and never used. */
  function open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = (code: ComparisonErrorCode) => { if (!settled) { settled = true; clearTimeout(timer); reject(new ComparisonLibraryError(code)); } };
      const timer = setTimeout(() => fail("TIMEOUT"), timeoutMs);
      try {
        const idb = factory();
        if (!idb) { fail("UNAVAILABLE"); return; }
        const request = idb.open(COMPARISON_DB_NAME, COMPARISON_DB_VERSION);
        request.onupgradeneeded = () => {
          if (settled) { request.transaction?.abort(); return; }
          const db = request.result;
          if (!db.objectStoreNames.contains(ENTRIES)) db.createObjectStore(ENTRIES, { keyPath: "id" });
          if (!db.objectStoreNames.contains(BODIES)) db.createObjectStore(BODIES);
        };
        request.onsuccess = () => {
          if (settled) { request.result.close(); return; }
          settled = true; clearTimeout(timer); resolve(request.result);
        };
        request.onerror = () => fail("UNAVAILABLE");
        request.onblocked = () => fail("BLOCKED");
      } catch { fail("UNAVAILABLE"); }
    });
  }

  /** One bounded transaction over both stores; resolves only on `complete` (committed). */
  async function run<T>(mode: IDBTransactionMode, work: (tx: IDBTransaction, set: (value: T) => void, abort: (code: ComparisonErrorCode) => void) => void): Promise<T> {
    const db = await open();
    try {
      return await new Promise<T>((resolve, reject) => {
        let settled = false;
        let value: T | undefined;
        let failure: ComparisonErrorCode | null = null;
        const finish = (fn: () => void) => { if (!settled) { settled = true; clearTimeout(timer); fn(); } };
        let tx: IDBTransaction;
        const timer = setTimeout(() => { finish(() => reject(new ComparisonLibraryError("TIMEOUT"))); try { tx?.abort(); } catch { /* already finished */ } }, timeoutMs);
        try { tx = db.transaction([ENTRIES, BODIES], mode); }
        catch (error) { finish(() => reject(new ComparisonLibraryError(storageCode(error)))); return; }
        // A failing request's error bubbles to tx.onerror before the transaction aborts (tx.error can still be null
        // then). Keep that error and settle on abort, so e.g. QuotaExceededError is reported as QUOTA, not FAILED.
        let requestError: unknown = null;
        tx.oncomplete = () => finish(() => failure ? reject(new ComparisonLibraryError(failure)) : resolve(value as T));
        tx.onerror = (event: Event) => { requestError ??= (event?.target as { error?: unknown } | null)?.error ?? tx.error; };
        tx.onabort = () => finish(() => reject(new ComparisonLibraryError(failure ?? storageCode(tx.error ?? requestError))));
        try { work(tx, (next) => { value = next; }, (code) => { failure = code; try { tx.abort(); } catch { /* already finished */ } }); }
        catch (error) { failure = storageCode(error); try { tx.abort(); } catch { /* already finished */ } }
      });
    } finally { db.close(); }
  }

  async function list(): Promise<ComparisonList> {
    return run<ComparisonList>("readonly", (tx, set) => {
      const request = tx.objectStore(ENTRIES).getAll();
      request.onsuccess = () => {
        const entries: ComparisonEntry[] = [], damaged: string[] = [];
        for (const raw of Array.isArray(request.result) ? request.result : []) {
          const entry = parseComparisonEntry(raw);
          if (entry) entries.push(entry);
          else damaged.push(record(raw) && typeof raw.id === "string" && ID_PATTERN.test(raw.id) ? raw.id : "");
        }
        entries.sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
        set({ entries, damaged });
      };
    });
  }

  /**
   * Saves the exact export text. It must replay before anything is written; limit and duplicate names are
   * checked inside the same readwrite transaction, so a refused save writes nothing.
   */
  async function save(rawName: string, text: string): Promise<ComparisonEntry> {
    const name = nameCheck(rawName);
    if (!name.ok) throw new ComparisonLibraryError(name.code);
    const replay = replayText(text);
    if (!replay.ok) throw new ComparisonLibraryError(replay.code === "CORRUPT" ? "INVALID" : replay.code, replay.message || undefined);
    const id = newId();
    if (!ID_PATTERN.test(id)) throw new ComparisonLibraryError("FAILED");
    const entry: ComparisonEntry = { schema_version: COMPARISON_ENTRY_VERSION, id, name: name.name, created_at: now().toISOString(), summary: summaryOf(replay) };
    // The entry must pass the same validator that list/open use; otherwise it would be saved but never openable.
    const readable = parseComparisonEntry(structuredClone(entry));
    if (!readable || JSON.stringify(readable) !== JSON.stringify(entry)) throw new ComparisonLibraryError("INVALID", "팀 이름 등 요약 정보가 보관함 형식을 벗어납니다. JSON 저장을 이용하세요.");
    return run<ComparisonEntry>("readwrite", (tx, set, abort) => {
      const entries = tx.objectStore(ENTRIES);
      const request = entries.getAll();
      request.onsuccess = () => {
        const existing = Array.isArray(request.result) ? request.result : [];
        // Damaged records still occupy a slot until the user deletes them.
        if (existing.length >= COMPARISON_LIMIT) { abort("LIMIT"); return; }
        const names = existing.map(parseComparisonEntry).filter((item): item is ComparisonEntry => item !== null).map((item) => item.name);
        if (!nameCheck(entry.name, names).ok) { abort("NAME_DUPLICATE"); return; }
        entries.add(entry);
        tx.objectStore(BODIES).add(text, id);
        set(entry);
      };
    });
  }

  /** Reads and replays one saved comparison (read-only result, same as opening the JSON file). */
  async function open_(id: string): Promise<{ entry: ComparisonEntry; replay: Replayed }> {
    if (typeof id !== "string" || !ID_PATTERN.test(id)) throw new ComparisonLibraryError("NOT_FOUND");
    const raw = await run<{ entry: unknown; body: unknown }>("readonly", (tx, set) => {
      const result: { entry: unknown; body: unknown } = { entry: undefined, body: undefined };
      const entryRequest = tx.objectStore(ENTRIES).get(id);
      const bodyRequest = tx.objectStore(BODIES).get(id);
      entryRequest.onsuccess = () => { result.entry = entryRequest.result; set(result); };
      bodyRequest.onsuccess = () => { result.body = bodyRequest.result; set(result); };
    });
    if (raw.entry === undefined && raw.body === undefined) throw new ComparisonLibraryError("NOT_FOUND");
    const entry = parseComparisonEntry(raw.entry);
    if (!entry || entry.id !== id) throw new ComparisonLibraryError("CORRUPT");
    const replay = replayText(raw.body);
    if (!replay.ok) throw new ComparisonLibraryError(replay.code === "TOO_LARGE" ? "CORRUPT" : replay.code, replay.message || undefined);
    if (!sameSummary(entry.summary, summaryOf(replay))) throw new ComparisonLibraryError("CORRUPT");
    return { entry, replay };
  }

  /** Deletes one comparison (entry and body together); damaged entries with an id are deletable. */
  async function remove(id: string): Promise<void> {
    if (typeof id !== "string" || !ID_PATTERN.test(id)) throw new ComparisonLibraryError("NOT_FOUND");
    await run<void>("readwrite", (tx, set) => {
      tx.objectStore(ENTRIES).delete(id);
      tx.objectStore(BODIES).delete(id);
      set(undefined);
    });
  }

  return { list, save, open: open_, remove };
}
export type ComparisonLibrary = ReturnType<typeof createComparisonLibrary>;

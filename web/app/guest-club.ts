import { basisKey, ROSTER_ROLES, validateRosters, type RosterBasis, type RosterIndex, type RosterSlots, type RosterState } from "./roster-scenario";
import { emptySeasonSlots, isCardHash, validateSeasonLineup, type SeasonSlots, type SeasonCardCatalog, type TeamSeasonSlots } from "./season-player-cards";

export const CLUB_STORAGE_KEY = "pro-meta-guest-clubs-v1";
export const MAX_CLUBS = 10;
const MAX_BYTES = 768 * 1024;
export type GuestClub = { id: string; revision: number; name: string; headCoach: string; assistantCoach: string; baseTeamId: string; basis: RosterBasis; slots: RosterSlots; seasonSlots?: SeasonSlots; createdAt: string; updatedAt: string };
export type ClubLibrary = { artifact_type: "guest-clubs"; schema_version: 2; clubs: GuestClub[] };
const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const text = (x: unknown, limit = 60): x is string => typeof x === "string" && x.length <= limit && !Array.from(x).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);
const date = (x: unknown): x is string => typeof x === "string" && x.length <= 40 && Number.isFinite(Date.parse(x));
const uuid = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(x);
export function parseClubLibrary(raw: string | null): ClubLibrary {
  if (raw === null) return { artifact_type: "guest-clubs", schema_version: 2, clubs: [] };
  if (new TextEncoder().encode(raw).byteLength > MAX_BYTES) throw new Error("구단 저장 자료가 너무 큽니다. 기존 자료를 유지합니다.");
  let x: unknown;
  try { x = JSON.parse(raw); } catch { throw new Error("저장된 구단 자료를 읽지 못했습니다. 기존 자료를 유지합니다."); }
  if (!object(x) || x.artifact_type !== "guest-clubs" || ![1, 2].includes(x.schema_version as number) || !Array.isArray(x.clubs) || x.clubs.length > MAX_CLUBS) throw new Error("지원하지 않는 구단 저장 형식입니다. 기존 자료를 유지합니다.");
  const ids = new Set<string>();
  for (const c of x.clubs) {
    if (!object(c) || !uuid(c.id) || ids.has(c.id) || !Number.isSafeInteger(c.revision) || (c.revision as number) < 1 || !text(c.name, 40) || !c.name.trim() || !text(c.headCoach) || !text(c.assistantCoach) || !text(c.baseTeamId, 256) || !c.baseTeamId || !date(c.createdAt) || !date(c.updatedAt) || Date.parse(c.updatedAt) < Date.parse(c.createdAt)) throw new Error("구단 정보가 올바르지 않습니다. 기존 자료를 유지합니다.");
    ids.add(c.id);
    const b = c.basis;
    if (!object(b) || !text(b.patch_id, 80) || !date(b.cutoff) || typeof b.fixture_only !== "boolean" || !Array.isArray(b.source_versions) || b.source_versions.length > 100 || !b.source_versions.every(s => text(s, 1024))) throw new Error("구단의 자료 기준을 확인하지 못했습니다.");
    if (!object(c.slots) || Object.keys(c.slots).length !== 5 || !ROSTER_ROLES.every(role => Object.hasOwn(c.slots as object, role))) throw new Error("구단 선수 자리가 올바르지 않습니다.");
    const players = new Set<string>();
    for (const role of ROSTER_ROLES) {
      const p = c.slots[role];
      if (p === null) continue;
      if (!object(p) || Object.keys(p).length !== 2 || !text(p.source_team_id, 256) || !p.source_team_id || !text(p.player_id, 256) || !p.player_id || players.has(p.player_id)) throw new Error("구단 선수 정보가 중복되거나 올바르지 않습니다.");
      players.add(p.player_id);
    }
    if (c.seasonSlots !== undefined) {
      if (x.schema_version === 1 || !object(c.seasonSlots) || Object.keys(c.seasonSlots).length !== 5 || !ROSTER_ROLES.every(r => Object.hasOwn(c.seasonSlots as object, r))) throw new Error("시즌 선수 저장 형식이 올바르지 않습니다.");
      for (const role of ROSTER_ROLES) {
        const ref = c.seasonSlots[role]; if (ref === null) continue;
        if (!object(ref) || Object.keys(ref).length !== 3 || !isCardHash(ref.catalog_id) || !isCardHash(ref.card_id) || !text(ref.player_id, 256) || !ref.player_id || c.slots[role] !== null || players.has(ref.player_id)) throw new Error("시즌 선수가 중복되거나 자리가 올바르지 않습니다.");
        players.add(ref.player_id);
      }
    }
  }
  return { ...x, schema_version: 2 } as ClubLibrary;
}

/** A saved club never silently migrates to another evidence snapshot or moves an opponent. */
export function applyGuestClub(club: GuestClub, teamId: string, state: RosterState, basis: RosterBasis, index: RosterIndex, catalog?: SeasonCardCatalog | null, seasonLineups: TeamSeasonSlots = {}): RosterState {
  if (basisKey(club.basis) !== basisKey(basis)) throw new Error("저장 때와 자료 기준이 달라 불러오지 않았습니다. 기존 구단은 보관됩니다.");
  if (!Object.hasOwn(state, teamId)) throw new Error("적용할 진영을 찾지 못했습니다.");
  const next = structuredClone(state);
  next[teamId] = structuredClone(club.slots);
  const checked = validateRosters(next, Object.keys(next), index);
  if (!checked.ok) throw new Error(checked.code === "DUPLICATE_PLAYER" ? "상대 로스터와 같은 선수가 있어 불러오지 않았습니다. 상대 선수를 먼저 바꿔 주세요." : checked.error);
  validateSeasonLineup(club.seasonSlots ?? emptySeasonSlots(), checked.value, teamId, catalog, seasonLineups);
  for (const [otherTeam, refs] of Object.entries(seasonLineups)) if (otherTeam !== teamId) validateSeasonLineup(refs, checked.value, otherTeam, catalog, { ...seasonLineups, [teamId]: club.seasonSlots ?? emptySeasonSlots() });
  return checked.value;
}

/**
 * LM41d: suspected cause of the 2026-12-20 E2E failure (two tabs saved, the first tab listed one
 * club). Each tab (renderer process) may read localStorage from its own cached copy that another
 * tab's write reaches asynchronously; a Web Lock orders writers but does not wait for that copy, so a
 * writer could rebuild the library without a club just saved elsewhere. Not proven in the real
 * browser (the E2E stopped at the list count, before the storage check) — the guard below holds
 * whatever the exact lag is.
 *
 * Guard: a commit record in IndexedDB (one browser-side store for all tabs) holds the last library
 * text written under the lock. Under the lock a writer
 *  1. checks a leftover intent first: a record with `next` means "about to write `next` over `raw`".
 *     If this tab shows `next` (within `waitMs`), that write landed and `next` becomes the record.
 *     Otherwise nothing is recorded or written and the save is held (LM41d2): a tab showing `raw`
 *     may be a tab whose copy has not received a change that other tabs already show (the landed
 *     `next`, or an unrecorded edit next to a refused intent), or the write may never have landed —
 *     the current implementation cannot tell these apart automatically, so it holds. localStorage is
 *     never written here, so an intent is never applied by another save,
 *  2. waits until its localStorage shows exactly the recorded text — if it never does within
 *     `waitMs`, nothing is written (no guessing which text is newer),
 *  3. runs the change on a staged copy, records the intent (`raw` → `next`), writes localStorage,
 *     then records `next` as done; success is reported only after "done" is recorded. A crash before
 *     that leaves the old text (held at step 1) or the new text (kept at step 1), never success.
 * A damaged record (wrong shape, or a `raw`/`next` text that is not a valid library) is an error:
 * nothing is written, both stores stay as they are. Right before localStorage is written, it is
 * compared with the text read at step 3 again; a change made meanwhile is kept, recorded, and the
 * save refused.
 * Limit: a change made without the lock (manual edit, an app version before LM41d) that leaves no
 * trace in the record (no intent, record unchanged) cannot be detected automatically by the current
 * implementation in a tab whose copy has not received it, so that tab's save can replace it. When an
 * intent is left next to such a change, the save is held instead (step 1).
 */
export const CLUB_COMMIT_DB = "pro-meta-guest-clubs-commit";
export const CLUB_COMMIT_WAIT_MS = 3000;
const COMMIT_STORE = "commit";
const COMMIT_ID = "library";
const COMMIT_POLL_MS = 20;
const NO_MATCH: unique symbol = Symbol("no match");

/** `raw`: last written library text (`null` = no library). `next` present: a write was in progress. */
export type ClubCommit = { raw: string | null; next?: string | null };
/** `read` returns the stored value as is (`undefined` = no record yet); it is checked by parseClubCommit. */
export type ClubCommitStore = { read(): Promise<unknown>; write(commit: ClubCommit): Promise<void> };
export type ClubStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type ClubLocks = { request<R>(name: string, callback: () => Promise<R>): Promise<R> };
export type ClubLockDeps = { locks?: ClubLocks | null; storage?: ClubStorage; commits?: ClubCommitStore; waitMs?: number; sleep?: (ms: number) => Promise<void> };

const UNSUPPORTED = "이 브라우저에서는 안전한 구단 저장을 지원하지 않습니다. 최신 브라우저로 이용해 주세요.";
export const CLUB_COMMIT_DAMAGED = "다른 탭과 맞추는 구단 저장 정보가 손상되어 저장하지 않았습니다. 기존 구단은 그대로입니다.";
export const CLUB_NOT_CAUGHT_UP = "다른 탭에서 바꾼 구단 목록이 아직 이 탭에 반영되지 않아 저장하지 않았습니다. 기존 구단은 그대로입니다. 잠시 뒤 다시 시도하거나 새로고침해 주세요.";
/** LM41d2: a leftover intent while this tab shows the old text — not decidable automatically, so held. */
export const CLUB_INTENT_HELD = "끝나지 않은 이전 저장이 있는데 이 탭에는 그 전 목록이 보여, 어느 목록이 맞는지 자동으로 판단할 수 없어 저장을 보류했습니다. 기존 구단과 이전 저장 정보는 그대로입니다. 다른 탭을 확인하거나 새로고침한 뒤 다시 시도해 주세요.";
const RECOVERY_FAILED = "중단된 이전 저장을 마무리하지 못해 이번 변경을 저장하지 않았습니다. 새로고침한 뒤 다시 시도해 주세요.";
const INTENT_FAILED = "다른 탭과 맞추는 저장 정보를 기록하지 못해 저장하지 않았습니다. 기존 구단은 그대로입니다.";
const UNDO_FAILED = "저장하지 못했습니다. 기존 구단은 그대로입니다. 저장 정보를 정리하지 못해 이번 변경은 나중에도 적용되지 않지만, 이 기기에서 다음 구단 저장은 보류될 수 있습니다.";
const DONE_FAILED = "구단은 이 탭에 저장했지만 다른 탭과 맞추는 정보를 마무리하지 못했습니다. 이 구단이 보이는 탭에서 다음에 저장하면 마무리됩니다. 목록을 늦게 받은 탭의 저장은 보류됩니다.";
const OTHER_KEY = "구단 저장 중에 다른 저장 항목은 바꿀 수 없습니다.";

const CONFLICT = "저장하는 사이 이 기기의 구단 목록이 다른 곳에서 바뀌어 저장하지 않았습니다. 바뀐 목록은 그대로 두었습니다. 새로고침한 뒤 목록을 확인해 주세요.";
const CONFLICT_KEPT = "저장하는 사이 이 기기의 구단 목록이 다른 곳에서 바뀌어 저장하지 않았습니다. 바뀐 목록은 그대로 두었고 이번 변경은 나중에도 적용되지 않습니다. 저장 정보를 정리하지 못해, 이 기기에서 다음 구단 저장은 보류될 수 있습니다.";

/** A recorded text must itself be a readable library (`null` = none); otherwise the record is damaged. */
const libraryText = (x: unknown): x is string | null => {
  if (x === null) return true;
  if (typeof x !== "string") return false;
  try { parseClubLibrary(x); return true; } catch { return false; }
};
/**
 * `undefined` → no record. Any other shape, or a `raw`/`next` text that is not a valid library
 * (bad JSON, schema, size), is damage and throws — never read as empty, never written to localStorage.
 */
export function parseClubCommit(value: unknown): ClubCommit | undefined {
  if (value === undefined) return undefined;
  if (!object(value) || !Object.keys(value).every(k => k === "raw" || k === "next") || !Object.hasOwn(value, "raw") || !libraryText(value.raw)) throw new Error(CLUB_COMMIT_DAMAGED);
  if (value.next === undefined) return { raw: value.raw };
  if (!libraryText(value.next)) throw new Error(CLUB_COMMIT_DAMAGED);
  return { raw: value.raw, next: value.next };
}

function openCommitDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error(UNSUPPORTED)); return; }
    let request: IDBOpenDBRequest;
    try { request = indexedDB.open(CLUB_COMMIT_DB, 1); } catch { reject(new Error(UNSUPPORTED)); return; }
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(COMMIT_STORE)) request.result.createObjectStore(COMMIT_STORE); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error(UNSUPPORTED));
    request.onblocked = () => reject(new Error("다른 탭이 구단 저장 정보를 갱신하는 중입니다. 잠시 뒤 다시 시도해 주세요."));
  });
}

/** IndexedDB-backed commit record (browser only). The value is returned unchecked; parseClubCommit decides. */
export function browserClubCommits(): ClubCommitStore {
  const run = async <R>(mode: IDBTransactionMode, step: (store: IDBObjectStore) => IDBRequest | null, pick: (request: IDBRequest | null) => R): Promise<R> => {
    const db = await openCommitDb();
    try {
      return await new Promise<R>((resolve, reject) => {
        const tx = db.transaction(COMMIT_STORE, mode);
        const request = step(tx.objectStore(COMMIT_STORE));
        tx.oncomplete = () => resolve(pick(request));
        tx.onerror = () => reject(tx.error ?? new Error("구단 저장 정보를 기록하지 못했습니다."));
        tx.onabort = () => reject(tx.error ?? new Error("구단 저장 정보 기록이 중단되었습니다."));
      });
    } finally { db.close(); }
  };
  return {
    read: () => run<unknown>("readonly", store => store.get(COMMIT_ID), request => request?.result),
    write: (commit) => run("readwrite", store => {
      store.put(commit.next === undefined ? { raw: commit.raw } : { raw: commit.raw, next: commit.next }, COMMIT_ID);
      return null;
    }, () => undefined),
  };
}

const defaultSleep = (ms: number) => new Promise<void>(resolve => { setTimeout(resolve, ms); });

/** The action changes only this staged copy; withClubWriteLock writes the result after recording the intent. */
function stagedStorage(real: ClubStorage) {
  let staged: { value: string | null } | null = null;
  const storage: ClubStorage = {
    getItem: (k) => (k === CLUB_STORAGE_KEY && staged ? staged.value : real.getItem(k)),
    setItem: (k, v) => { if (k !== CLUB_STORAGE_KEY) throw new Error(OTHER_KEY); staged = { value: String(v) }; },
    removeItem: (k) => { if (k !== CLUB_STORAGE_KEY) throw new Error(OTHER_KEY); staged = { value: null }; },
  };
  return { storage, staged: () => staged };
}
function put(storage: ClubStorage, value: string | null) {
  if (value === null) storage.removeItem(CLUB_STORAGE_KEY); else storage.setItem(CLUB_STORAGE_KEY, value);
}

/**
 * All UI writers use the same origin-wide lock; no unsafe fallback on older browsers. `action` gets a
 * staged storage and must make its change there (see the LM41d note above for the steps).
 */
export async function withClubWriteLock<T>(action: (storage: ClubStorage) => T, deps: ClubLockDeps = {}): Promise<T> {
  const locks = deps.locks !== undefined ? deps.locks : typeof navigator === "undefined" ? null : (navigator.locks as unknown as ClubLocks | undefined) ?? null;
  if (!locks?.request) throw new Error(UNSUPPORTED);
  const storage = deps.storage ?? (typeof window === "undefined" ? undefined : window.localStorage);
  if (!storage) throw new Error(UNSUPPORTED);
  const commits = deps.commits ?? browserClubCommits();
  const waitMs = Number.isFinite(deps.waitMs) && (deps.waitMs as number) >= 0 ? deps.waitMs as number : CLUB_COMMIT_WAIT_MS;
  const sleep = deps.sleep ?? defaultSleep;
  return locks.request(CLUB_STORAGE_KEY, async () => {
    const current = () => storage.getItem(CLUB_STORAGE_KEY);
    /** Polls until `ok(current())` and returns the matching text; `NO_MATCH` once `waitMs` has passed. */
    const waitFor = async (ok: (value: string | null) => boolean): Promise<string | null | typeof NO_MATCH> => {
      for (let waited = 0; ; waited += COMMIT_POLL_MS) {
        const value = current();
        if (ok(value)) return value;
        if (waited >= waitMs) return NO_MATCH;
        await sleep(COMMIT_POLL_MS);
      }
    };
    let commit = parseClubCommit(await commits.read());
    // 1. A leftover intent (tab closed between the steps, or a refused save whose intent could not be
    //    withdrawn). localStorage is never written here. `next` shown → that write landed and is
    //    recorded. `raw` shown (LM41d2) → held: this copy may lack a change other tabs show, or the
    //    write never landed; the current implementation cannot tell which automatically, so neither
    //    the record nor localStorage is touched (the edited list and the intent both stay).
    if (commit?.next !== undefined) {
      const { raw, next } = commit as { raw: string | null; next: string | null };
      const shown = await waitFor(value => value === next);
      if (shown === NO_MATCH) throw new Error(current() === raw ? CLUB_INTENT_HELD : CLUB_NOT_CAUGHT_UP);
      try { await commits.write({ raw: next }); } catch { throw new Error(RECOVERY_FAILED); }
      commit = { raw: next };
    }
    // 2. Never build on a copy that differs from the recorded text.
    if (commit) {
      const committed = commit.raw;
      if ((await waitFor(value => value === committed)) === NO_MATCH) throw new Error(CLUB_NOT_CAUGHT_UP);
    }
    // 3. Change a staged copy, record the intent, write, record done.
    const before = current();
    const stage = stagedStorage(storage);
    const result = action(stage.storage);
    const staged = stage.staged();
    if (!staged || staged.value === before) return result;
    const after = staged.value;
    try { await commits.write({ raw: before, next: after }); } catch { throw new Error(INTENT_FAILED); }
    // Writing the intent is asynchronous: a change made meanwhile without the lock (manual edit, an
    // older app tab) is never overwritten. It came after `before`, which matched the record, so it is
    // recorded as the new text (other tabs then wait for it instead of building on `before`); a text
    // that is not a valid library is not recorded and the record goes back to `before`. If that record
    // cannot be written, the intent stays — `after` was never written to localStorage and step 1 never
    // writes it, so the refused change is not applied later; step 1 then holds saves in tabs showing
    // `before` (they may lack the edit), so the edit is not overwritten through that intent either.
    const changed = current();
    if (changed !== before) {
      try { await commits.write({ raw: libraryText(changed) ? changed : before }); } catch { throw new Error(CONFLICT_KEPT); }
      throw new Error(CONFLICT);
    }
    try { put(storage, after); }
    catch (e) {
      // localStorage refused the write, so it still holds `before`; undo the intent. If even that
      // fails, step 1 holds later saves (it cannot tell this case from a late copy).
      try { await commits.write({ raw: before }); } catch { throw new Error(UNDO_FAILED); }
      throw e;
    }
    // Saved here. Until "done" is recorded, a tab whose copy still shows `before` holds at step 1
    // and a tab showing `after` finishes it; success is not reported, the failure is.
    try { await commits.write({ raw: after }); } catch { throw new Error(DONE_FAILED); }
    return result;
  });
}

/** Caller holds withClubWriteLock and passes its staged storage. Denied/full storage never reports success. */
export function saveGuestClub(storage: Pick<Storage, "getItem" | "setItem">, club: GuestClub): ClubLibrary {
  const library = parseClubLibrary(storage.getItem(CLUB_STORAGE_KEY));
  if (library.clubs.some(c => c.id === club.id)) throw new Error("이미 저장된 구단입니다.");
  if (library.clubs.length >= MAX_CLUBS) throw new Error("구단은 최대 10개까지 저장할 수 있습니다.");
  const next = parseClubLibrary(JSON.stringify({ ...library, clubs: [...library.clubs, club] }));
  storage.setItem(CLUB_STORAGE_KEY, JSON.stringify(next));
  return next;
}
export function deleteGuestClub(storage: Pick<Storage, "getItem" | "setItem">, id: string): ClubLibrary {
  const library = parseClubLibrary(storage.getItem(CLUB_STORAGE_KEY));
  if (!library.clubs.some(c => c.id === id)) throw new Error("이미 삭제된 구단입니다. 목록을 다시 확인해 주세요.");
  const next = { ...library, clubs: library.clubs.filter(c => c.id !== id) };
  storage.setItem(CLUB_STORAGE_KEY, JSON.stringify(next));
  return next;
}

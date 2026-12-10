/**
 * LM22 launch usage-stats adapter (GoatCounter count endpoint, no third-party script).
 *
 * Off by default: without a valid VITE_GOATCOUNTER_CODE build variable nothing is sent, nothing is
 * stored and no script is inserted. Creating the account, entering the site code and turning the
 * connection on are owner-approved steps (U-LM-8, with LM10), not part of this module.
 *
 * What may leave the browser (and nothing else, docs/ANALYTICS_AND_MONETIZATION.md "PII 금지"):
 * - page view: `p` = `location.pathname` only (no search string such as `team`/`opponent`/`view`,
 *   never the hash, so `#draft=`/`#room=` boards and rooms are not sent; a path that is not one of
 *   the fixed page paths becomes OTHER_PATH) and `r` = the entry address `ref` value picked from
 *   REF_ALLOWLIST (anything else → `etc`; no `ref` → no `r`, `document.referrer` is never read);
 * - one of the four USAGE_EVENTS, with no other property.
 * No fingerprinting (no screen size, title, language, user agent or random visitor id): the only
 * local record is the last visit date (YYYY-MM-DD) used for `return_7d`.
 */

export const USAGE_EVENTS = ["draft_completed", "scenario_compared", "share_link_created", "return_7d"] as const;
export type UsageEvent = (typeof USAGE_EVENTS)[number];
export const REF_ALLOWLIST = ["yt", "ig", "tt", "inven", "etc"] as const;
export type RefCode = (typeof REF_ALLOWLIST)[number];

export const OPT_OUT_STORAGE = "pmi.usage-stats.opt-out";
export const LAST_VISIT_STORAGE = "pmi.usage-stats.last-visit";
export const RETURN_WINDOW_DAYS = 7;
/** Per page load, so a repeatedly pressed button is not counted without limit. */
export const MAX_SENDS_PER_EVENT = 20;
export const OTHER_PATH = "/(other)";

// GoatCounter site codes are subdomain labels.
const SITE_CODE = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/;
// Fixed page paths only (static-site pages, with or without the Pages base and `index.html`).
// Any other path — names, team or room ids, typed text — is sent as OTHER_PATH.
const PAGE_PATH = /^(\/pro-meta-intelligence)?\/(?:(team|t1|creator|radar|draft|proof)(?:\/(?:index\.html)?)?|index\.html)?$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export type UsageStorage = { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void };
export type UsageLocation = { readonly pathname: string; readonly search: string };
export type UsageAnalytics = { active(): boolean; pageview(): void; track(event: UsageEvent): void };

/** Valid GoatCounter site code from the build variable, else null (= adapter off). */
export function usageSiteCode(raw: unknown = (import.meta as { env?: Record<string, unknown> }).env?.VITE_GOATCOUNTER_CODE): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toLowerCase();
  return SITE_CODE.test(code) ? code : null;
}

export function usageEndpoint(siteCode: string): string {
  return `https://${siteCode}.goatcounter.com/count`;
}

/** `location.pathname` as sent: a known page path in canonical form (`<base>/<page>/`), else OTHER_PATH. */
export function usagePath(pathname: unknown): string {
  if (typeof pathname !== "string" || pathname.length > 64) return OTHER_PATH;
  const m = PAGE_PATH.exec(pathname);
  if (!m) return OTHER_PATH;
  return `${m[1] ?? ""}/${m[2] ? `${m[2]}/` : ""}`;
}

type CountedSelection = { readonly champion_id: string; readonly side?: string; readonly kind?: string };
/**
 * `draft_completed` bookkeeping. `finishing` is the 19-selection board on which the last selection
 * was confirmed (by the user, the automatic opponent or a room SELECT). COUNT only when the board
 * then becomes those 19 plus one; KEEP while it is still the same 19 (a room waits for the server);
 * anything else (restore, import, link, undo, reset) clears it without counting.
 */
export function draftCompletionStep(finishing: readonly CountedSelection[] | null, next: readonly CountedSelection[]): "COUNT" | "KEEP" | "CLEAR" {
  if (!finishing || finishing.length !== 19 || !Array.isArray(next)) return "CLEAR";
  const same = finishing.every((item, i) => next[i] !== undefined && next[i].champion_id === item.champion_id && next[i].side === item.side && next[i].kind === item.kind);
  if (!same) return "CLEAR";
  return next.length === 20 ? "COUNT" : next.length === 19 ? "KEEP" : "CLEAR";
}

/** Entry `ref` → allowlisted code; unknown values → `etc`; no `ref` → null (nothing sent). */
export function usageRef(search: unknown): RefCode | null {
  if (typeof search !== "string" || !search) return null;
  let value: string | null;
  try { value = new URLSearchParams(search).get("ref"); } catch { return null; }
  if (value === null) return null;
  const code = value.trim().toLowerCase();
  return (REF_ALLOWLIST as readonly string[]).includes(code) ? code as RefCode : "etc";
}

/** Local calendar date YYYY-MM-DD, or null for an invalid date. */
export function localDate(now: Date): string | null {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function dayNumber(date: unknown): number | null {
  if (typeof date !== "string") return null;
  const m = DATE.exec(date);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mo - 1, d);
  const back = new Date(ms);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return ms / 86_400_000;
}

/** Whole days from `earlier` to `later` (both YYYY-MM-DD), or null when either is not a real date. */
export function daysBetween(earlier: unknown, later: unknown): number | null {
  const a = dayNumber(earlier), b = dayNumber(later);
  return a === null || b === null ? null : b - a;
}

// Opt-out lives in localStorage. Only when storage cannot be written does the choice fall back to
// memory (null = storage decides), so it still holds for this page load.
let memoryOptOut: boolean | null = null;
const listeners = new Set<() => void>();

export function readOptOut(storage: UsageStorage | null): boolean {
  if (memoryOptOut !== null) return memoryOptOut;
  if (!storage) return true;
  // Unreadable storage cannot show a stored refusal, so it fails closed (treated as opted out).
  try { return storage.getItem(OPT_OUT_STORAGE) === "1"; } catch { return true; }
}

/** '이용 통계 보내지 않기'. Turning it on also forgets the stored last visit date. */
export function setOptOut(storage: UsageStorage | null, optOut: boolean): void {
  try {
    if (!storage) throw new Error("no storage");
    if (optOut) { storage.setItem(OPT_OUT_STORAGE, "1"); storage.removeItem(LAST_VISIT_STORAGE); }
    else storage.removeItem(OPT_OUT_STORAGE);
    memoryOptOut = null;
  } catch { memoryOptOut = optOut; }
  for (const notify of listeners) notify();
}

export function subscribeOptOut(notify: () => void): () => void {
  listeners.add(notify);
  const onStorage = (event: StorageEvent) => { if (event.key === null || event.key === OPT_OUT_STORAGE) notify(); };
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => { listeners.delete(notify); if (typeof window !== "undefined") window.removeEventListener("storage", onStorage); };
}

export function createUsageAnalytics({ siteCode, storage, location, send, now = () => new Date() }: {
  siteCode: string | null; storage: UsageStorage | null; location: UsageLocation | null; send: (url: string) => void; now?: () => Date;
}): UsageAnalytics {
  // Only the explicit argument counts (undefined never falls back to the build variable here).
  const code = siteCode == null ? null : usageSiteCode(siteCode);
  const sent = new Map<UsageEvent, number>();
  let viewed = false;
  const active = () => code !== null && !readOptOut(storage);
  const emit = (query: string) => { try { send(`${usageEndpoint(code!)}?${query}`); } catch { /* never breaks the page */ } };

  function track(event: UsageEvent) {
    if (!active() || !(USAGE_EVENTS as readonly string[]).includes(event)) return;
    const count = sent.get(event) ?? 0;
    if (count >= MAX_SENDS_PER_EVENT) return;
    sent.set(event, count + 1);
    emit(`p=${encodeURIComponent(event)}&e=true`);
  }

  function pageview() {
    if (viewed || !active() || !location) return;
    viewed = true;
    const ref = usageRef(location.search);
    emit(`p=${encodeURIComponent(usagePath(location.pathname))}${ref ? `&r=${ref}` : ""}`);
    const today = localDate(now());
    if (!today || !storage) return;
    let last: string | null = null;
    try { last = storage.getItem(LAST_VISIT_STORAGE); } catch { return; }
    try { storage.setItem(LAST_VISIT_STORAGE, today); } catch { return; }
    const days = daysBetween(last, today);
    if (days !== null && days >= 1 && days <= RETURN_WINDOW_DAYS) track("return_7d");
  }

  return { active, pageview, track };
}

/**
 * Cookie-less, referrer-less GET through the given `fetcher` (required, no default: only the browser
 * wiring in usageAnalytics() passes the real `fetch`). Not a function → nothing is sent (no image or
 * script fallback).
 */
export function beacon(url: string, fetcher: unknown): void {
  if (typeof fetcher !== "function") return;
  try {
    void Promise.resolve((fetcher as typeof fetch)(url, { method: "GET", mode: "no-cors", credentials: "omit", referrerPolicy: "no-referrer", keepalive: true, cache: "no-store" })).catch(() => undefined);
  } catch { /* never breaks the page */ }
}

export function browserUsageStorage(): UsageStorage | null {
  try { return typeof window !== "undefined" ? window.localStorage : null; } catch { return null; }
}

const INERT: UsageAnalytics = { active: () => false, pageview: () => undefined, track: () => undefined };
let shared: UsageAnalytics | null = null;

/** The page's adapter; inert during server rendering. */
export function usageAnalytics(): UsageAnalytics {
  if (typeof window === "undefined") return INERT;
  shared ??= createUsageAnalytics({ siteCode: usageSiteCode(), storage: browserUsageStorage(), location: window.location, send: (url) => beacon(url, typeof fetch === "function" ? fetch : undefined) });
  return shared;
}

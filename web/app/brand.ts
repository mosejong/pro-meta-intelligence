// LM25: one place for the service brand (Banpix, approved 2026-12-10/11). App code (.ts/.tsx screens,
// page metadata, legal notices) imports these constants. Strings that cannot import this module (the
// locale dictionary label in locale-messages.ts, the static entry pages under web/static-site/ and
// web/public/manifest.webmanifest) are written out and checked against these constants by
// web/tests/brand.test.mjs. Storage keys (`pmi.*`), the Python package name and the deployed URL
// path (`/pro-meta-intelligence/`) are internal identifiers and are not renamed here: renaming storage keys
// would drop saved drafts, and the URL path belongs to the deployment work (LM10).
// Logo and favicon images are the approved copies in docs/brand/banpix_v2/ (see web/prepare-public.ts);
// brand colours reuse the existing tokens in web/app/globals.css (decision §3, no new colours).

/** Service name (Latin). */
export const BRAND_NAME = "Banpix";

/** Service name, Korean reading. */
export const BRAND_NAME_KO = "밴픽스";

/** Upper-case word mark used in compact headers and image footers. */
export const BRAND_WORDMARK = "BANPIX";

/**
 * Published file name of the approved slot mark (A안, docs/brand/banpix_v2/favicon_192.png, transparent
 * background). web/prepare-public.ts copies the approved file to this name at build time; the artwork itself
 * is never redrawn in code.
 */
export const BRAND_MARK_FILE = "icon-192.png";

/**
 * Mark image URL under the site root href used by the page links (e.g. "../" → "../icon-192.png",
 * "./" → "./icon-192.png"). A missing or blank root falls back to "/".
 */
export function brandMarkSrc(rootHref?: string | null): string {
  const root = typeof rootHref === "string" && rootHref.trim() ? rootHref.trim() : "/";
  return `${root.endsWith("/") ? root : `${root}/`}${BRAND_MARK_FILE}`;
}

/** One-line service introduction (approved copy, BANPIX_BRAND_DECISION.md §6). */
export const BRAND_INTRO_KO = "Banpix(밴픽스)는 프로 경기 기록으로 밴픽을 다시 짜 보고, 선택마다 결과가 어떻게 달라지는지 비교하는 무료 분석 도구입니다.";

/**
 * Short introduction paragraph (approved copy, BANPIX_BRAND_DECISION.md §6), split into its sentences.
 * Each sentence was checked against the code (LM25 auto-fix 2/3):
 * - HOOK "그 밴 하나가 없었다면?" and LOAD_PRO "…프로 경기 밴픽을 그대로 불러와 한 수씩 바꿔 보세요." —
 *   NOT shown: no feature loads a recorded pro game's ban/pick order into the board (draft-lab.tsx builds
 *   drafts from the user's own selections, saved practices and share links; pick change via onChangePick
 *   changes picks of the user's own draft, not bans of a pro game). Left out by the operations decision
 *   (2026-12-11, option A); the approved wording itself is not rewritten.
 * - COMPARE: A/B runs side by side (experiment-comparison-panel.tsx "기준 A"/"실행 B"), practice picks
 *   from team priority-pick records and patch pick frequency (solo-draft.ts), share link
 *   (draft-share-panel.tsx "밴픽 링크 복사").
 * - FREE: no login code, the partnership/ad placement renders nothing (partnership-placement.tsx).
 */
export const BRAND_INTRO_SHORT_SENTENCES = {
  HOOK: "그 밴 하나가 없었다면?",
  LOAD_PRO: "Banpix에서 프로 경기 밴픽을 그대로 불러와 한 수씩 바꿔 보세요.",
  COMPARE: "챔피언 선택 빈도와 팀별 경향을 근거로 두 시나리오를 나란히 비교하고, 내 밴픽을 링크로 저장·공유할 수 있습니다.",
  FREE: "로그인 없이 무료, 광고 없음.",
} as const;

/** The verified part of the short introduction shown on screen (approved wording, unchanged). */
export const BRAND_INTRO_SHORT_SHOWN_KO = `${BRAND_INTRO_SHORT_SENTENCES.COMPARE} ${BRAND_INTRO_SHORT_SENTENCES.FREE}`;

/** Slogan (Korean). */
export const BRAND_SLOGAN_KO = "밴픽, 결과까지 미리 본다";

/** Slogan (English). */
export const BRAND_SLOGAN_EN = "Draft it. See it play out.";

/** Home page title and site-wide share card title: "Banpix · 밴픽, 결과까지 미리 본다". */
export const BRAND_SITE_TITLE = `${BRAND_NAME} · ${BRAND_SLOGAN_KO}`;

/** The old service name. Kept only so tests can prove it no longer appears on screens or metadata. */
export const RETIRED_BRAND_NAME = "Pro Meta Intelligence";

/** "<page> · Banpix" page title; a missing or blank page name gives the bare brand name. */
export function brandTitle(page?: string | null): string {
  const name = typeof page === "string" ? page.trim() : "";
  return name ? `${name} · ${BRAND_NAME}` : BRAND_NAME;
}

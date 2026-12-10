/**
 * LM23 launch switch for the creator feature (2026-12-10 owner decision ③, LAUNCH_DECISION D4 A+E).
 *
 * The creator export lab is the only place that loads Data Dragon splash art and writes it into
 * user-downloadable PNG files (docs/SOURCE_DEPENDENCY_MAP_2026-12-04.md 4장). For the first launch
 * it is off by default; one build variable turns all three entry points back on together:
 * ① menu/header/home links to the creator page ② the `/creator/` page itself (shows a "준비 중"
 * notice instead) ③ rendering of `CreatorExportLab` on any page.
 *
 * Only the exact text "true" (case and surrounding spaces ignored) turns it on. Anything else —
 * unset, empty, "1", "yes", non-string — keeps it off, so a typo can never switch it on by accident.
 */

export const CREATOR_ENV_NAME = "VITE_CREATOR_ENABLED";

export const CREATOR_UNAVAILABLE_TITLE = "크리에이터 기능은 준비 중입니다";
export const CREATOR_UNAVAILABLE_DETAIL = "첫 출시에서는 모의 밴픽과 분석 화면만 제공합니다. 영상 장면 만들기와 이미지 저장은 아직 열지 않았습니다.";

/** Whether a raw build-variable value turns the creator feature on (pure: no default from the environment). */
export function creatorEnabled(raw: unknown): boolean {
  return typeof raw === "string" && raw.trim().toLowerCase() === "true";
}

/** The build-time switch (default off). The environment is read only here. */
export const CREATOR_ENABLED = creatorEnabled((import.meta as { env?: Record<string, unknown> }).env?.VITE_CREATOR_ENABLED);

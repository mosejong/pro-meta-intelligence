/**
 * LM24 launch switch for the official match schedule (2026-12-10 owner decision ②, LAUNCH_DECISION D2-A).
 *
 * The schedule collector (`schedule-refresh.yml`) and the OE collector are stopped for the first
 * launch, so the published `schedule.json`/`schedule-changes.json` would only get older. To keep an
 * old schedule from looking current, the default build neither requests those two files nor shows
 * any schedule area: the trust-bar schedule signal, the team-lens schedule state, the quick-start
 * "next match" card, the "next official fixture" box and the match-day panel.
 *
 * Only the exact text "true" (case and surrounding spaces ignored) turns it on. Anything else —
 * unset, empty, "1", "yes", non-string — keeps it off (same rule as `creator-launch.ts`).
 */

export const SCHEDULE_ENV_NAME = "VITE_SCHEDULE_ENABLED";

/** Whether a raw build-variable value turns the schedule areas on (pure: no default from the environment). */
export function scheduleEnabled(raw: unknown): boolean {
  return typeof raw === "string" && raw.trim().toLowerCase() === "true";
}

/** The build-time switch (default off). The environment is read only here. */
export const SCHEDULE_ENABLED = scheduleEnabled((import.meta as { env?: Record<string, unknown> }).env?.VITE_SCHEDULE_ENABLED);

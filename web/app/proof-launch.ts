/**
 * LM30 launch switch for the '연구 자료 · 검증 상태' (`/proof/`) page (2026-12-17 owner approval "ㅇㅇ").
 *
 * The proof page is a submission/review document, not a feature for ordinary users. For the launch it
 * is hidden by default; one build variable turns every entry back on together:
 * ① the header research menu and the bottom "전체 메뉴" link ② the two DraftLab links
 * ('예측 검증 결과', '현재 제품 검증 상태 →') ③ the `/proof/` page itself (shows a short notice instead).
 *
 * The page code (`submission-proof.tsx`), its static entry (`static-site/proof/index.html`) and the
 * documents stay in the repository unchanged, so a review build can still show them.
 *
 * Only the exact text "true" (case and surrounding spaces ignored) turns it on. Anything else —
 * unset, empty, "1", "yes", non-string — keeps it off, so a typo can never switch it on by accident.
 */

export const PROOF_ENV_NAME = "VITE_PROOF_ENABLED";

export const PROOF_UNAVAILABLE_TITLE = "이 화면은 일반 메뉴에서 제공하지 않습니다";
export const PROOF_UNAVAILABLE_DETAIL = "검증 상태 화면은 제출·검토용 자료입니다. 모의 밴픽과 분석 화면은 그대로 이용할 수 있습니다.";

/** Whether a raw build-variable value turns the proof page on (pure: no default from the environment). */
export function proofEnabled(raw: unknown): boolean {
  return typeof raw === "string" && raw.trim().toLowerCase() === "true";
}

/** The build-time switch (default off). The environment is read only here. */
export const PROOF_ENABLED = proofEnabled((import.meta as { env?: Record<string, unknown> }).env?.VITE_PROOF_ENABLED);

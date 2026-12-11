// LM26: one place for the bottom legal notice shown on the home (product-home.tsx), the analysis pages
// (radar-dashboard.tsx) and the draft studio (draft-lab.tsx). Wording follows the original texts recorded
// in Business-HQ projects/lol-manager/IP_TERMS_REVIEW_2026-12-10.md 3-1 (copy supplied by the operations
// session, 2026-12-10) and docs/SOURCE_POLICY_EVIDENCE_2026-12-07.md (Riot developer policy notice, Legal Jibber Jabber 6절).

import { BRAND_NAME } from "./brand";

/** Product name slot. LM25: filled from the brand module (Banpix); the notice wording below is unchanged. */
export const LEGAL_PRODUCT_NAME = BRAND_NAME;

/** Image source line (Korean UI). */
export const IMAGE_SOURCE_NOTE = "챔피언 이름·이미지는 Riot Games Data Dragon을 통해 제공됩니다.";

/** Riot developer policy non-affiliation notice, original wording ("Riot Games properties"). */
export const RIOT_NON_AFFILIATION_NOTICE = `${LEGAL_PRODUCT_NAME} isn't endorsed by Riot Games and doesn't reflect the views`
  + " or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties."
  + " Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.";

/**
 * Riot fan content policy ("Legal Jibber Jabber") 6절 notice, English original (kept for cross-checking;
 * not shown on the Korean screens). Source: Business-HQ IP_TERMS_REVIEW_2026-12-10.md 3-1 copy.
 */
export const FAN_CONTENT_NOTICE_EN = `${LEGAL_PRODUCT_NAME} was created under Riot Games' "Legal Jibber Jabber" policy`
  + " using assets owned by Riot Games. Riot Games does not endorse or sponsor this project.";

/**
 * Same notice, Riot's official Korean wording (IP_TERMS_REVIEW 3-1). Shown on the Korean screens.
 * Wording and curly quotes are verbatim; only the project-name slot is filled (particle "은" kept as in the original).
 */
export const FAN_CONTENT_NOTICE = `${LEGAL_PRODUCT_NAME}은 라이엇 게임즈의 “지식재산 이용 정책”에 따라 라이엇 게임즈 소유의`
  + " 자산을 이용하여 제작되었습니다. 라이엇 게임즈는 이 프로젝트를 지지하거나 후원하지 않습니다.";

/** Match data source attribution. */
export const MATCH_DATA_SOURCE_NOTE = "경기 자료: Oracle's Elixir";

/** The notice lines, in display order (shared by every screen). */
export const LEGAL_NOTICE_LINES = [
  `${IMAGE_SOURCE_NOTE} ${RIOT_NON_AFFILIATION_NOTICE}`,
  FAN_CONTENT_NOTICE,
  MATCH_DATA_SOURCE_NOTE,
] as const;

/** Paragraphs only, so each screen keeps its own container (section or studio footer). */
export function LegalNoticeLines() {
  return <>{LEGAL_NOTICE_LINES.map((line) => <p key={line}>{line}</p>)}</>;
}

/** Standalone notice block used by the home and the analysis pages. */
export function RiotLegalNotice() {
  return <section className="legal-notice" aria-label="Riot Games 비제휴 고지"><LegalNoticeLines /></section>;
}

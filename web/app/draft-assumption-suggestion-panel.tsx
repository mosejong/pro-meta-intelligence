import {
  SUGGESTION_COEFFICIENT_NOTE,
  SUGGESTION_RULES_VERSION,
  VERIFIED_PREDICTION_NOTE,
  type TeamSuggestion,
} from "./draft-assumption-suggestion";

/** LM20b display parts for the draft → assumption suggestion (display only; no model call). */

export const SUGGESTION_BOUNDARY =
  `밴픽 → 가정값 기본 제안(${SUGGESTION_RULES_VERSION}): 현재 밴픽·역할 배정·로스터와 분석 자료의 팀 우선 픽·선수 관측 챔피언으로 입력란 기본값을 채웁니다. ${SUGGESTION_COEFFICIENT_NOTE} 제안값은 고칠 수 있고, 모델은 입력란의 가정값만 읽습니다.`;
export const RESULT_KIND_NOTE = `${VERIFIED_PREDICTION_NOTE} · 아래 실행 결과는 사용자 가정 기반 결과입니다.`;

export function SuggestionReasons({ team }: { team: TeamSuggestion }) {
  return team.reasons.length
    ? <ul className="draft-suggestion-reasons">{team.reasons.map((item) => <li key={item.rule} data-rule={item.rule}>{item.text}</li>)}</ul>
    : <p className="draft-suggestion-reasons">작성 규칙에 해당하는 밴픽 근거가 없어 세 가정 모두 0(중립)입니다.</p>;
}

/**
 * Shown when no suggestion can be made. Matches what the inputs actually hold: teams the user edited keep their
 * text; the others use 0 (neutral). `editedTeams` counts edited teams among the two shown (non-integers → 0).
 */
export function suggestionUnavailableNote(message: string, editedTeams: number): string {
  const edited = Number.isSafeInteger(editedTeams) && editedTeams > 0 ? editedTeams : 0;
  const tail = edited === 0 ? "입력란은 0(중립)에서 시작합니다."
    : edited >= 2 ? "직접 고친 입력값은 그대로 둡니다."
    : "직접 고친 입력값은 그대로 두고, 고치지 않은 팀은 0(중립)을 씁니다.";
  return `${typeof message === "string" && message ? `${message} ` : ""}${tail}`;
}

/** Boundary shown once above the suggestion-filled inputs. */
export function SuggestionBoundary() {
  return <div className="draft-suggestion-boundary">
    <p>{SUGGESTION_BOUNDARY}</p>
    <p data-testid="result-kind-note"><b>{RESULT_KIND_NOTE}</b></p>
  </div>;
}

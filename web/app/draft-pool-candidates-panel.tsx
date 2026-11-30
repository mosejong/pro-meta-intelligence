"use client";
import type { PoolChampionState } from "./player-pool-evidence";
import type { PoolCandidateView } from "./draft-pool-candidates";
import { ROSTER_ROLES, type RosterRole } from "./roster-scenario";
import "./draft-pool-candidates.css";

const roleLabels: Record<string, string> = { TOP: "탑", JUNGLE: "정글", MID: "미드", BOTTOM: "바텀", SUPPORT: "서포터" };
const roleLabel = (role: string | null) => role ? roleLabels[role] ?? `역할 미확인(${role})` : "미확인";
const stateLabels: Record<PoolChampionState, string> = {
  AVAILABLE: "선택 가능",
  FEARLESS_LOCKED: "이전 세트 픽 잠금",
  BANNED_NOW: "이번 세트 밴",
  PICKED_NOW: "이번 세트 픽",
};
const noDataText = {
  NO_ROSTER: "로스터를 확인하는 중이거나 아직 없어요.",
  BASIS_MISMATCH: "로스터가 지금 자료·팀 조합과 달라 쓰지 않아요.",
  EMPTY_SLOT: "이 슬롯에 배정한 현재 선수가 없어요.",
  UNRESOLVED: "이 선수의 기록을 지금 자료에서 확인할 수 없어요.",
  EMPTY_LIST: "이 선수의 관측 챔피언 목록이 없어요(미확인).",
} as const;
const day = (iso: string) => iso.slice(0, 10);

/**
 * Manual candidate exploration from the acting team's assigned player. A candidate click only stages the pending
 * card through the existing chooser; the explicit confirm button stays the only way to lock a pick. Switching the
 * slot or closing this view changes nothing on the board.
 */
export function DraftPoolCandidatesPanel({ view, teamName, sideLabel, kindLabel, role, onRole, nameOf, pending, disabled, onChoose, onClose, solo }: {
  view: PoolCandidateView;
  teamName: string;
  sideLabel: string;
  kindLabel: string;
  role: RosterRole;
  onRole: (role: RosterRole) => void;
  nameOf: (championId: string) => string;
  pending: string | null;
  /** The picker's own gate (turn, permission, solo my-turn); candidates follow it exactly. */
  disabled: boolean;
  onChoose: (pickerId: string) => void;
  onClose: () => void;
  solo: boolean;
}) {
  if (view.status === "OUT_OF_SCOPE" && view.reason !== "SEASON_SLOT") return null;
  const back = <button type="button" className="draft-pool-back" onClick={onClose}>전체 챔피언 검색으로</button>;
  return <section className="draft-pool-search" lang="ko" aria-label="내 배정 선수의 관측 목록">
    <header>
      <h3>{sideLabel} {teamName} · {kindLabel} 차례 · 배정 선수 관측 목록</h3>
      <label>슬롯<select aria-label="관측 목록 슬롯" value={role} onChange={(event) => onRole(event.target.value as RosterRole)}>
        {ROSTER_ROLES.map((item) => <option key={item} value={item}>{roleLabels[item]}</option>)}
      </select></label>
    </header>
    {view.status === "OUT_OF_SCOPE" && <div className="draft-pool-empty" role="status" data-reason="SEASON_SLOT"><p>시즌 선수 자리는 이 관측 목록 범위 밖이에요. 전체 검색으로 고르세요.</p>{back}</div>}
    {view.status === "NO_DATA" && <div className="draft-pool-empty" role="status" data-reason={view.reason}><p>{noDataText[view.reason]} 전체 검색으로 고르세요.</p>{back}</div>}
    {view.status === "READY" && (() => {
      const { evidence, basis, candidates } = view;
      const player = evidence.player!;
      return <>
        <dl className="draft-pool-source">
          <dt>대상 선수</dt><dd><b>{player.player_name}</b> <small>ID {player.player_id}</small></dd>
          <dt>관측 원팀</dt><dd data-from-other={evidence.from_other_team ? "true" : "false"}>{evidence.source_team_name}{evidence.from_other_team ? " 기록 · 이 팀 실적 아님(가상 이동)" : ""}</dd>
          <dt>관측 역할</dt><dd data-role-match={evidence.role_matches ? "true" : "false"}>{roleLabel(evidence.observed_role)}{evidence.role_matches ? "" : ` · 배정 ${roleLabel(role)}와 다름(미검증)`}</dd>
          <dt>표본</dt><dd>{evidence.sample_games}경기{evidence.window ? ` · 팀 관측 ${day(evidence.window.first_observed_at)}~${day(evidence.window.last_observed_at)}` : ""}</dd>
          <dt>자료 기준</dt><dd>PATCH {basis.patch_id} · {basis.cutoff.slice(0, 16).replace("T", " ")}{basis.maximum_games_per_team !== null ? ` · 팀당 최대 ${basis.maximum_games_per_team}경기` : ""}</dd>
          <dt>목록</dt><dd data-list={evidence.list_state}>요약 목록 {evidence.listed_count}개 · 남은 {evidence.available_count}개{evidence.list_state === "LIMITED" ? " · 제한된 목록" : ""} · 목록 밖은 0회가 아니라 미확인</dd>
        </dl>
        <ul className="draft-pool-candidates" aria-label={`${player.player_name} 관측 후보`}>
          {candidates.map((candidate) => {
            const usable = candidate.state === "AVAILABLE" && candidate.picker_id !== null && !disabled;
            const name = nameOf(candidate.picker_id ?? candidate.champion_id);
            const reason = candidate.picker_id === null ? "챔피언 목록에 없음" : stateLabels[candidate.state];
            return <li key={candidate.champion_id} data-state={candidate.state}>
              <button type="button" disabled={!usable} aria-pressed={candidate.picker_id !== null && pending === candidate.picker_id}
                aria-label={`${name} 후보 올리기 · ${candidate.game_count}경기 관측 · ${reason}`} onClick={() => { if (usable) onChoose(candidate.picker_id!); }}>
                <b>{name}</b><span>{candidate.game_count}경기 관측 · 근거 {candidate.evidence_event_ids.length}건</span><small>{reason}</small>
              </button>
            </li>;
          })}
        </ul>
      </>;
    })()}
    <p className="draft-pool-note">후보를 누르면 확정 대기 카드에만 올라가요. 아래 확정 버튼을 눌러야 {kindLabel}이 돼요. 관측 횟수는 선수 요약 기록일 뿐 승률·숙련도·추천 순위가 아니에요.{solo ? " 자동 상대는 이 편집 로스터를 쓰지 않아요." : ""}</p>
  </section>;
}

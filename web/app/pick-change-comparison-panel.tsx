"use client";
import { useMemo } from "react";
import { comparePickChange, type PickChangeInput, type PickChangeOrigin, type PickChangeSlot } from "./pick-change-comparison";
import type { DraftChampionObservation } from "./draft-result-report";
import "./pick-change-comparison.css";

const sideLabel = (side: "BLUE" | "RED") => side === "BLUE" ? "블루" : "레드";
const roleName: Record<string, string> = { TOP: "탑", JUNGLE: "정글", MID: "미드", BOTTOM: "바텀", SUPPORT: "서포터" };

function count(value: number | null, denominator: number) {
  // A champion missing from the bounded summary is unknown, never zero.
  return value === null ? `미확인 (요약에 없음 · 전체 ${denominator}경기)` : `${value}/${denominator}경기 관측`;
}

function SlotView({ label, slot, teamName, otherName, kind, positionsRecorded }: {
  label: string; slot: PickChangeSlot & { name: string }; teamName: string; otherName: string; kind: "PICK" | "BAN"; positionsRecorded: boolean;
}) {
  const o: DraftChampionObservation = slot.observation;
  return <div className="pick-change-compare-slot" data-version={label === "원안" ? "a" : "b"}>
    <span className="pick-change-compare-version">{label}</span>
    <strong>{slot.name}</strong>
    <dl>
      <dt>{teamName} 기록</dt><dd>{count(o.own_games, o.own_game_count)}</dd>
      <dt>{otherName} 기록</dt><dd>{count(o.opponent_games, o.opponent_game_count)}</dd>
      <dt>관측 역할</dt><dd>{o.roles.length ? o.roles.map((role) => roleName[role] ?? role).join(" · ") : "미확인"}</dd>
      <dt>근거</dt><dd>{o.evidence_ids.length ? `공개 경기 근거 ${o.evidence_ids.length}건` : "미확인"}</dd>
      {kind === "PICK" && <><dt>내가 배정한 역할</dt><dd data-assigned={slot.assigned_role ?? "none"}>{slot.assigned_role
        ? roleName[slot.assigned_role] : positionsRecorded ? "미배정" : "배정 기록 없음"}</dd></>}
    </dl>
  </div>;
}

/**
 * Read-only 원안 ↔ 수정안 view for "이 픽 바꾸기". Opening it changes nothing: the board, autosave, earlier runs,
 * assumption A and the general A/B baseline are untouched. Shown only for a complete changed draft.
 */
export function PickChangeComparisonPanel({ origin, current, nameOf, onAdopt, onRestore }: {
  origin: PickChangeOrigin;
  current: PickChangeInput;
  nameOf: (championId: string) => string;
  onAdopt: () => void;
  onRestore: () => void;
}) {
  const { report, blueTeam, redTeam, selections, games, firstPickSide, positions } = current;
  const comparison = useMemo(() => comparePickChange(origin, { report, blueTeam, redTeam, selections, games, firstPickSide, positions }),
    [origin, report, blueTeam, redTeam, selections, games, firstPickSide, positions]);
  if (!comparison.ok && comparison.reason === "INCOMPLETE") return null;
  const picks = comparison.ok ? comparison.rows.filter((row) => row.kind === "PICK").length : 0;
  const bans = comparison.ok ? comparison.rows.length - picks : 0;
  return <section className="pick-change-compare" lang="ko" aria-labelledby="pick-change-compare-title">
    <h2 id="pick-change-compare-title">원안과 수정안 비교</h2>
    {!comparison.ok ? <p role="alert">{comparison.message}</p> : <details>
      <summary>바뀐 픽 {picks}개 · 바뀐 밴 {bans}개 · 같은 슬롯 {comparison.unchangedCount}개 — 펼쳐서 나란히 보기</summary>
      {comparison.firstPickChanged && <p>선픽 진영이 원안과 달라요.</p>}
      {comparison.rows.length ? <ol className="pick-change-compare-rows">{comparison.rows.map((row) => <li key={`${row.side}-${row.kind}-${row.slot}`} className={row.side.toLowerCase()}>
        <h3>{sideLabel(row.side)} {row.team.name} {row.kind === "PICK" ? "픽" : "밴"} {row.slot} <small>(원안 {row.turn_a}턴 · 수정안 {row.turn_b}턴)</small></h3>
        <div className="pick-change-compare-pair">
          <SlotView label="원안" slot={{ ...row.a, name: nameOf(row.a.champion_id) }} teamName={row.team.name} otherName={row.other.name} kind={row.kind} positionsRecorded={comparison.positions.a} />
          <SlotView label="수정안" slot={{ ...row.b, name: nameOf(row.b.champion_id) }} teamName={row.team.name} otherName={row.other.name} kind={row.kind} positionsRecorded={comparison.positions.b} />
        </div>
      </li>)}</ol> : <p>원안과 같은 밴픽이에요.</p>}
      <ul className="pick-change-compare-notes">
        <li>원안은 픽을 바꾸기 시작할 때의 밴픽·직접 배정한 역할·분석 자료 기준으로 고정했어요. 이후 자료·로스터·역할을 바꿔도 원안은 바뀌지 않아요.</li>
        <li>내가 배정한 역할: 원안은 {comparison.positions.a ? "당시 직접 배정한 역할" : "당시 배정 기록 없음"}, 수정안은 {comparison.positions.b ? "지금 직접 배정한 역할" : "배정 기록 없음"}이에요. 픽에서 역할을 추정하거나 원안 역할을 옮겨 오지 않아요. 관측 역할은 공개 자료에서 그 팀이 쓴 역할이에요.</li>
        <li>로스터(선수)는 원안에 기록하지 않아 이 비교 범위 밖이에요.</li>
        <li>관측 횟수는 공개 자료 요약의 기존 값이고, 요약에 없으면 0이 아니라 미확인이에요. 우열·승률·점수 변화나 이 픽 하나의 효과는 계산하지 않아요.</li>
      </ul>
    </details>}
    <div className="pick-change-compare-actions">
      <button type="button" onClick={onAdopt}>수정안 채택(이대로 두기)</button>
      <button type="button" onClick={onRestore}>원래 밴픽으로 돌아가기</button>
    </div>
  </section>;
}

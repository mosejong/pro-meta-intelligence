"use client";

import type { RosterSlotRecord } from "./roster-comparison";
import { ROSTER_ROLES, type RosterRole } from "./roster-scenario";
import { MIXED_SEASON_SCOPE, type SimulationInputSnapshot } from "./simulation-scenario";

/** Shown with every mixed CURRENT/SEASON input, before the run and on its frozen result. */
export const MIXED_SCOPE_NOTICE = "명단·밴픽은 고정 참고 문맥이며 선수·챔피언·시즌 효과나 실제 승률은 계산하지 않고, 직접 가정·재현 번호·정해진 규칙만 사용합니다.";

const roleLabels: Record<RosterRole, string> = { TOP: "탑", JUNGLE: "정글", MID: "미드", BOTTOM: "바텀", SUPPORT: "서포터" };
const SIDES = ["BLUE", "RED"] as const;
const sideLabel = (side: "BLUE" | "RED") => side === "BLUE" ? "블루" : "레드";

/**
 * Read-only view of exactly what a run was fixed with, from its own detached snapshot only: per team and role the
 * assigned champion, the fixed player (display name, player ID, observed source team) and the data basis (patch,
 * cutoff, model, source versions). Nothing is filled from the current report, roster or catalog; a missing value is
 * shown as not recorded. Display names can repeat, so every player also shows its ID. The content depends on the
 * snapshot alone (identical before and after the current input changes); the run's identity line says when the
 * current input differs.
 */
export function ExperimentFixedInput({ snapshot, nameOf }: {
  snapshot: SimulationInputSnapshot;
  nameOf: (championId: string) => string;
}) {
  const { draft } = snapshot;
  const slotOf = (teamId: string, role: RosterRole): RosterSlotRecord | null => draft.roster?.teams?.[teamId]?.[role] ?? null;
  const mixed = snapshot.scope === MIXED_SEASON_SCOPE ? snapshot.mixed ?? null : null;
  const seasonOf = (teamId: string, role: RosterRole) => mixed?.cards.find((card) => card.team_id === teamId && card.role === role) ?? null;
  return <div className="experiment-fixed-input" data-scope={mixed ? "mixed" : "current"}>
    {mixed && <p className="experiment-fixed-input-scope" role="note"><b>현재·시즌 선수 혼합 명단</b> · {MIXED_SCOPE_NOTICE}</p>}
    <div className="experiment-fixed-input-teams">{SIDES.map((side) => {
      const team = draft.teams[side];
      return <table key={side} className={side.toLowerCase()} data-team-id={team.id}>
        <caption>{sideLabel(side)} {team.name} · 고정 선수·역할</caption>
        <thead><tr><th scope="col">역할</th><th scope="col">챔피언</th><th scope="col">선수</th><th scope="col">관측 출처 팀</th></tr></thead>
        <tbody>{ROSTER_ROLES.map((role) => {
          const slot = slotOf(team.id, role);
          const season = slot ? null : seasonOf(team.id, role);
          const champion = snapshot.roles?.[team.id]?.[role];
          return <tr key={role} data-role={role} data-kind={season ? "SEASON" : slot ? "CURRENT" : "NONE"}>
            <th scope="row">{roleLabels[role]}</th>
            <td>{champion ? nameOf(champion) : "미기록"}</td>
            <td>{slot ? <><span>{slot.player_name}</span> <small data-player-id={slot.player_id}>ID {slot.player_id}</small></>
              : season ? <><span>{season.player_name}</span> <small data-player-id={season.player_id}>{season.season} 시즌 · 카드 {season.card_id.slice(0, 12)}… · ID {season.player_id}</small></> : "미기록"}</td>
            <td>{slot ? slot.source_team_id === team.id ? `${slot.source_team_name} (같은 팀)` : `${slot.source_team_name} (가상 변경)`
              : season ? `${season.team_names.join("·") || "팀 미기록"} (${season.season} 시즌 자료)` : "미기록"}</td>
          </tr>;
        })}</tbody>
      </table>;
    })}</div>
    <dl className="experiment-fixed-input-basis">
      <dt>패치</dt><dd>{snapshot.patch || "미기록"}</dd>
      <dt>자료 기준 시각</dt><dd>{snapshot.cutoff || "미기록"}</dd>
      <dt>모델</dt><dd>{snapshot.model || "미기록"}</dd>
      {mixed && <><dt>시즌 자료 기준 시각</dt><dd>{mixed.context.catalog_cutoff}</dd>
        <dt>준비 시각(as-of)</dt><dd>{mixed.context.analysis_as_of}</dd>
        <dt>시즌 자료 provenance</dt><dd>{mixed.context.catalog_provenance_digest.slice(0, 16)}…</dd>
        <dt>관측 문맥 키</dt><dd>{mixed.context.context_key.slice(0, 16)}…</dd></>}
      <dt>출처 버전</dt><dd>{snapshot.sourceVersions?.length ? <ul>{snapshot.sourceVersions.map((source) => <li key={source}>{source}</li>)}</ul> : "미기록"}</dd>
    </dl>
    <p className="experiment-fixed-input-note">선수는 실행 당시 공개 자료의 관측 기록에서 고정한 참조이며, 이 가정 모델은 선수 실력·챔피언 효과·실제 승률을 계산하지 않습니다.</p>
  </div>;
}

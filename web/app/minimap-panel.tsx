"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { championImageUrl, minimapImageUrl } from "./champion-assets";
import type { CoreTeamId, ExperimentRun } from "./experiment-replay";
import {
  clampMinute,
  drawMinimap,
  eventAtPoint,
  MINIMAP_CANVAS_SIZE,
  minimapEventDetail,
  minimapEventMarkers,
  minimapEventsUpTo,
  minimapEventText,
  minimapLayout,
  minimapChoice,
  minimapPositionsText,
  minimapRecordOfRun,
  sidesOfRun,
  visibleSelection,
  type MinimapImages,
} from "./minimap-view";
import "./minimap-panel.css";

type MinimapPanelProps = {
  /** Frozen run from the replay panel. Render with `key={run.runId}` so a new run starts unselected. */
  run: ExperimentRun;
  /** Shown minute of the shared playback (the replay time bar). */
  minute: number;
  nameOf: (championId: string) => string;
  /** Moves the shared time bar (pause + seek in the replay panel). */
  onSeek: (minute: number) => void;
};

const EMPTY_IMAGES: MinimapImages = { map: null, icons: new Map() };

export const MAP_NOT_APPROVED_NOTE = "미니맵 그림은 사용 확인 전이라 단순 지도로 표시합니다.";
export const MAP_LOAD_FAILED_NOTE = "미니맵 그림을 불러오지 못해 단순 지도로 표시합니다.";

/**
 * LM34a: the note under the map. No address (not approved) → "not confirmed" note; address + load failed →
 * "could not load" note; address and not failed (loading or loaded) → no note. Only `mapFailed === true` counts.
 */
export function minimapMapNote(mapUrl: string | null, mapFailed: boolean): string | null {
  if (typeof mapUrl !== "string" || mapUrl === "") return MAP_NOT_APPROVED_NOTE;
  return mapFailed === true ? MAP_LOAD_FAILED_NOTE : null;
}

/**
 * LM34: plays the LM33 minimap record of one run on Summoner's Rift with Canvas 2D. Follows the replay time
 * bar; clicking an event (list or map marker) shows its champions. Display only: nothing here re-runs or
 * changes the run. Icons and (LM34a, approved) the map picture load from Data Dragon at view time; if the map
 * picture is missing or fails, a plain Canvas map is drawn. Nothing is stored.
 */
export function MinimapPanel({ run, minute, nameOf, onSeek }: MinimapPanelProps) {
  const record = useMemo(() => minimapRecordOfRun(run), [run]);
  const sides = useMemo(() => sidesOfRun(run), [run]);
  const [selected, setSelected] = useState<number | null>(null);
  const [images, setImages] = useState<MinimapImages>(EMPTY_IMAGES);
  const [mapFailed, setMapFailed] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const teamName = (team: string) => Object.hasOwn(run.teams, team) ? run.teams[team as CoreTeamId].name : team;

  // Pictures are fetched by the browser only (no SSR, no storage). Late loads after unmount/new run are ignored.
  useEffect(() => {
    if (!record || typeof Image === "undefined") return;
    let live = true;
    const load = (src: string, done: (image: HTMLImageElement | null) => void) => {
      const image = new Image();
      image.decoding = "async";
      image.onload = () => { if (live) done(image); };
      image.onerror = () => { if (live) done(null); };
      image.src = src;
    };
    // The map picture is requested only when an address exists (minimapImageUrl() is null if not approved).
    // On error images.map stays null, so drawMinimap keeps the plain map, and the failure note is shown.
    const mapUrl = minimapImageUrl();
    if (mapUrl) {
      load(mapUrl, (image) => {
        if (image) setImages((current) => ({ ...current, map: image }));
        else setMapFailed(true);
      });
    }
    for (const champion of new Set(record.frames[0]?.positions.map((p) => p.champion) ?? [])) {
      load(championImageUrl(champion), (image) => {
        if (image) setImages((current) => ({ ...current, icons: new Map(current.icons).set(champion, image) }));
      });
    }
    return () => { live = false; };
  }, [record]);

  const shown = record ? clampMinute(record, minute) : 0;
  const markers = useMemo(() => record ? minimapLayout(record, shown, sides) : [], [record, shown, sides]);
  const eventMarkers = useMemo(() => record ? minimapEventMarkers(record, shown, sides) : [], [record, shown, sides]);
  const selection = record ? visibleSelection(record, selected, shown) : null;
  const selectedIndex = selection ? selected : null;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!ctx) return;
    drawMinimap(ctx, MINIMAP_CANVAS_SIZE, markers, eventMarkers, selectedIndex, images, nameOf);
  }, [markers, eventMarkers, selectedIndex, images, nameOf]);

  if (!record) {
    return <section className="minimap-panel" aria-label="미니맵 재생">
      <p className="minimap-unavailable" role="note">이 실행은 미니맵으로 보여 줄 수 없습니다. 두 팀 챔피언 10명이 역할마다 하나씩, 서로 다르게 정해져 있어야 합니다.</p>
    </section>;
  }

  const list = minimapEventsUpTo(record, shown);
  const mapNote = minimapMapNote(minimapImageUrl(), mapFailed);
  const detail = selection ? minimapEventDetail(selection, sides, teamName, nameOf) : null;
  // One rule for list buttons and map markers: select + pause/seek the shared time bar (no re-run).
  const choose = (index: number | null) => {
    const choice = minimapChoice(record, index);
    if (!choice) return;
    setSelected(choice.index);
    onSeek(choice.minute);
  };
  // Mouse/touch shortcut on the picture; the event list below is the keyboard path to the same selection.
  const pointAt = (event: PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (!(box.width > 0) || !(box.height > 0)) return;
    const hit = eventAtPoint(eventMarkers, { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height });
    choose(hit);
  };

  return <section className="minimap-panel" aria-labelledby={`minimap-title-${run.runId}`}>
    <h4 id={`minimap-title-${run.runId}`}>미니맵으로 보기 <small>모델 시각 {shown}분</small></h4>
    <p className="minimap-boundary" role="note">가상 경기 기록을 구역(탑·미드·바텀·정글·드래곤·바론) 단위로 지도에 펼친 그림입니다. 실제 경기 동선이나 리플레이가 아니며, 같은 구역 안의 자리는 보기 좋게 나란히 놓은 것입니다.</p>
    <div className="minimap-body">
      <figure className="minimap-figure">
        <canvas ref={canvasRef} className="minimap-canvas" width={MINIMAP_CANVAS_SIZE} height={MINIMAP_CANVAS_SIZE}
          role="img" aria-label={minimapPositionsText(markers, shown, teamName, nameOf)} onPointerDown={pointAt} />
        <figcaption>
          <ul className="minimap-legend">
            {(["BLUE", "RED"] as const).map((side) => {
              const core = (Object.keys(sides) as CoreTeamId[]).find((id) => sides[id] === side);
              return <li key={side} className={`minimap-legend-${side.toLowerCase()}`}>{core ? teamName(core) : side === "BLUE" ? "블루" : "레드"}</li>;
            })}
            <li className="minimap-legend-fight">교전</li>
            <li className="minimap-legend-objective">오브젝트</li>
            <li className="minimap-legend-siege">기지 공격</li>
          </ul>
          {mapNote && <span className="minimap-fallback-note">{mapNote}</span>}
        </figcaption>
      </figure>
      <div className="minimap-events">
        <p className="minimap-events-help">사건을 누르면 참가 챔피언을 보여 주고 그 시각으로 이동합니다.</p>
        <ol className="minimap-event-list" aria-label="지금까지의 미니맵 사건 (최근 순)">{list.length
          ? list.map(({ index, event }) => <li key={index}>
            <button type="button" aria-pressed={selectedIndex === index} data-event-index={index} data-kind={event.kind}
              onClick={() => choose(index)}>{minimapEventText(event, teamName)}</button>
          </li>)
          : <li className="minimap-event-empty">아직 교전·오브젝트 사건이 없습니다.</li>}
        </ol>
        <div className="minimap-event-detail" aria-live="polite">
          {detail ? <>
            <p><b>{detail.title}</b></p>
            {detail.groups.length ? <ul>{detail.groups.map((group) => <li key={group.team} className={`minimap-detail-${group.side.toLowerCase()}`}>
              <b>{group.name}</b>{" "}
              {group.champions.map((c) => `${c.label}(${c.role}${c.dead ? ", 처치됨" : ""})`).join(", ")}
            </li>)}</ul> : <p>참가 챔피언 없음</p>}
          </> : <p className="minimap-event-detail-empty">선택한 사건이 없습니다.</p>}
        </div>
      </div>
    </div>
  </section>;
}

export default MinimapPanel;

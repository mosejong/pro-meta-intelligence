/**
 * LM34 minimap playback (display only, pure). Turns the LM33 record of one frozen experiment run into
 * Canvas 2D draw data: champion markers per minute, event markers, click hit tests and Korean texts.
 *
 * - The record is rebuilt from the run's own model input and champion roles; it must reproduce the run's
 *   team result exactly, otherwise nothing is shown (no drifting picture next to the numbers).
 * - Coordinates are a display rule on a 0..1 square (blue base bottom-left, red base top-right). The LM33
 *   record has zones only; side shifts, the own-jungle point and the spread inside a zone are drawn here
 *   and never feed back into the record. Not real pathing, a replay or a prediction.
 * - Nothing here draws random numbers; the same run and minute always give the same picture.
 */
import { CORE_TEAM_IDS, isTrustedRun, type CoreTeamId, type ExperimentRun } from "./experiment-replay";
import {
  isMinimapInput,
  MINIMAP_ROLES,
  simulateMinimap,
  type MinimapChampion,
  type MinimapEvent,
  type MinimapInput,
  type MinimapResult,
  type MinimapZone,
} from "./minimap-simulation";
import type { RosterRole } from "./roster-scenario";

export type MinimapSide = "BLUE" | "RED";
export type MinimapPoint = { x: number; y: number };
export type MinimapSides = Record<string, MinimapSide>;

/** Internal canvas resolution (square). CSS scales it; hit tests use 0..1 coordinates. */
export const MINIMAP_CANVAS_SIZE = 640;
export const MINIMAP_HIT_RADIUS = 0.05;
/** Icon radius. With SPREAD below, five icons of one team on one circle keep centres ≥ one icon diameter apart. */
export const MINIMAP_ICON_RADIUS = 0.026;

/** Zone centres on the 0..1 map. JUNGLE has one point per side (each team's own jungle). */
export const ZONE_ANCHORS: Readonly<Record<Exclude<MinimapZone, "JUNGLE">, MinimapPoint>> = Object.freeze({
  TOP: { x: 0.15, y: 0.15 }, MID: { x: 0.5, y: 0.5 }, BOT: { x: 0.85, y: 0.85 }, DRAGON: { x: 0.67, y: 0.7 }, BARON: { x: 0.33, y: 0.3 },
});
export const JUNGLE_ANCHORS: Readonly<Record<MinimapSide, MinimapPoint>> = Object.freeze({ BLUE: { x: 0.3, y: 0.62 }, RED: { x: 0.7, y: 0.38 } });
/** Each team stands a little toward its own base inside a shared zone. */
const SIDE_SHIFT = 0.035;
/**
 * Radius of the circle on which champions of one team in one spot are spread. Five on the circle are
 * 2·SPREAD·sin(π/5) ≈ 0.0705 apart, more than the icon diameter 2·0.026 = 0.052 (same team never overlaps).
 * The two teams of one fight stand 2·SIDE_SHIFT apart along the diagonal and may touch; that is the clash.
 */
export const MINIMAP_SPREAD = 0.06;
const SPREAD = MINIMAP_SPREAD;
const SIEGE_SHIFT = 0.08;
const OBJECTIVE_SHIFT = 0.05;
const EDGE = 0.03;

export const ZONE_LABELS: Readonly<Record<MinimapZone, string>> = Object.freeze({
  TOP: "탑", MID: "미드", BOT: "바텀", JUNGLE: "정글", DRAGON: "드래곤 둥지", BARON: "바론 둥지",
});
export const ROLE_LABELS: Readonly<Record<RosterRole, string>> = Object.freeze({ TOP: "탑", JUNGLE: "정글", MID: "미드", BOTTOM: "바텀", SUPPORT: "서포터" });
export const SIDE_COLORS: Readonly<Record<MinimapSide, string>> = Object.freeze({ BLUE: "#4ea1ff", RED: "#ff5f5f" });

/** Minimap input of a trusted run: its exact model input plus the run's champion per role (team_a/team_b). */
export function minimapInputOfRun(run: unknown): MinimapInput | null {
  if (!isTrustedRun(run)) return null;
  const roles: Record<string, Record<RosterRole, string>> = {};
  for (const core of CORE_TEAM_IDS) {
    const all = run.snapshot.roles;
    const sourceId = run.teams[core].sourceId;
    const source = all && typeof all === "object" && Object.hasOwn(all, sourceId) ? all[sourceId] : null;
    if (!source || typeof source !== "object") return null;
    roles[core] = Object.fromEntries(MINIMAP_ROLES.map((role) => [role, Object.hasOwn(source, role) ? source[role] : undefined])) as Record<RosterRole, string>;
  }
  const value = { manager: structuredClone(run.input), roles };
  return isMinimapInput(value) ? value : null;
}

/** LM33 record of a trusted run, or null when it cannot be built or does not match the run's team result. */
export function minimapRecordOfRun(run: unknown): MinimapResult | null {
  const input = minimapInputOfRun(run);
  if (!input) return null;
  let record: MinimapResult;
  try { record = simulateMinimap(input); } catch { return null; }
  const fixed = run as ExperimentRun;
  if (record.team.winner !== fixed.result.winner || record.team.minute !== fixed.endMinute ||
    record.frames.length !== fixed.endMinute + 1 || JSON.stringify(record.team.events) !== JSON.stringify(fixed.result.events)) return null;
  return record;
}

/** Side of each core team at run time (team_a/team_b → BLUE/RED). */
export function sidesOfRun(run: ExperimentRun): MinimapSides {
  return Object.fromEntries(CORE_TEAM_IDS.map((core) => [core, run.teams[core].sideAtRun])) as Record<CoreTeamId, MinimapSide>;
}

/** Shown frame index: whole minute inside 0..last frame. NaN, ±Infinity and non-numbers → 0. */
export function clampMinute(record: Pick<MinimapResult, "frames">, minute: unknown): number {
  const last = Math.max(0, record.frames.length - 1);
  if (typeof minute !== "number" || !Number.isFinite(minute)) return 0;
  return Math.max(0, Math.min(last, Math.floor(minute)));
}

const sideOf = (sides: MinimapSides, team: string): MinimapSide => Object.hasOwn(sides, team) && sides[team] === "RED" ? "RED" : "BLUE";
const otherSide = (side: MinimapSide): MinimapSide => side === "BLUE" ? "RED" : "BLUE";
const clamp01 = (value: number) => Math.max(EDGE, Math.min(1 - EDGE, value));
const point = (x: number, y: number): MinimapPoint => ({ x: clamp01(x), y: clamp01(y) });
/** Toward own base: blue base is bottom-left (x−, y+), red base top-right (x+, y−). */
const towardBase = (p: MinimapPoint, side: MinimapSide, distance: number): MinimapPoint =>
  side === "BLUE" ? { x: p.x - distance, y: p.y + distance } : { x: p.x + distance, y: p.y - distance };

/** Centre of a zone for a team on that side (own jungle for JUNGLE). */
export function zoneAnchor(zone: MinimapZone, side: MinimapSide): MinimapPoint {
  const p = zone === "JUNGLE" ? JUNGLE_ANCHORS[side] : ZONE_ANCHORS[zone];
  return { x: p.x, y: p.y };
}

/** The other team of a two-team record. */
function loserOf(event: MinimapEvent, sides: MinimapSides): string | null {
  return Object.keys(sides).find((team) => team !== event.winner) ?? null;
}

/**
 * Where an event is drawn. Display rule: a JUNGLE fight is in the losing team's jungle (the winner went in),
 * a siege is on the losing side of that lane, an objective marker sits just beside its pit. END → null.
 */
export function eventAnchor(event: MinimapEvent, sides: MinimapSides): MinimapPoint | null {
  if (event.kind === "END" || event.zone === null) return null;
  const winnerSide = sideOf(sides, event.winner);
  const loser = loserOf(event, sides);
  const loserSide = loser === null ? otherSide(winnerSide) : sideOf(sides, loser);
  if (event.kind === "FIGHT") { const p = zoneAnchor(event.zone, loserSide); return point(p.x, p.y); }
  if (event.kind === "SIEGE") { const p = towardBase(zoneAnchor(event.zone, loserSide), loserSide, SIEGE_SHIFT); return point(p.x, p.y); }
  const p = zoneAnchor(event.zone, winnerSide);
  return point(p.x + OBJECTIVE_SHIFT, p.y - OBJECTIVE_SHIFT);
}

export type MinimapMarker = MinimapChampion & { side: MinimapSide; zone: MinimapZone; x: number; y: number; fighting: boolean; dead: boolean };

const championKey = (c: Pick<MinimapChampion, "team" | "role">) => `${c.team}\u0000${c.role}`;

/**
 * Ten champion markers at a minute. A fight participant of that minute stands at the fight point; everyone
 * else at their zone. Same team at the same point is spread on a small circle in role order.
 */
export function minimapLayout(record: MinimapResult, minute: unknown, sides: MinimapSides): MinimapMarker[] {
  const m = clampMinute(record, minute);
  const frame = record.frames[m];
  if (!frame) return [];
  const fight = record.events.find((e) => e.minute === m && e.kind === "FIGHT") ?? null;
  const fightPoint = fight ? eventAnchor(fight, sides) : null;
  const inFight = new Set(fight ? fight.participants.map(championKey) : []);
  const dead = new Set(fight ? fight.deaths.map(championKey) : []);
  const base = frame.positions.map((p) => {
    const side = sideOf(sides, p.team);
    const fighting = Boolean(fightPoint) && inFight.has(championKey(p));
    const centre = fighting && fightPoint ? fightPoint : zoneAnchor(p.zone, side);
    return { p, side, fighting, centre: towardBase(centre, side, SIDE_SHIFT) };
  });
  const groups = new Map<string, number[]>();
  base.forEach((b, i) => {
    const key = `${b.p.team}\u0000${b.centre.x.toFixed(4)},${b.centre.y.toFixed(4)}`;
    groups.set(key, [...(groups.get(key) ?? []), i]);
  });
  const markers: MinimapMarker[] = new Array(base.length);
  for (const members of groups.values()) {
    members.forEach((i, n) => {
      const b = base[i];
      const angle = (2 * Math.PI * n) / members.length - Math.PI / 2;
      const r = members.length > 1 ? SPREAD : 0;
      const at = point(b.centre.x + r * Math.cos(angle), b.centre.y + r * Math.sin(angle));
      markers[i] = { team: b.p.team, role: b.p.role, champion: b.p.champion, side: b.side, zone: b.p.zone, x: at.x, y: at.y,
        fighting: b.fighting, dead: dead.has(championKey(b.p)) };
    });
  }
  return markers;
}

export type MinimapEventMarker = { index: number; kind: Exclude<MinimapEvent["kind"], "END">; x: number; y: number };

/** Event markers drawn at a minute (that minute's fight, objective and siege). */
export function minimapEventMarkers(record: MinimapResult, minute: unknown, sides: MinimapSides): MinimapEventMarker[] {
  const m = clampMinute(record, minute);
  const out: MinimapEventMarker[] = [];
  record.events.forEach((event, index) => {
    if (event.minute !== m || event.kind === "END") return;
    const at = eventAnchor(event, sides);
    if (at) out.push({ index, kind: event.kind, x: at.x, y: at.y });
  });
  return out;
}

/** Nearest event marker within the hit radius of a 0..1 point, or null. Non-finite points never hit. */
export function eventAtPoint(markers: readonly MinimapEventMarker[], at: MinimapPoint, radius = MINIMAP_HIT_RADIUS): number | null {
  if (!at || !Number.isFinite(at.x) || !Number.isFinite(at.y) || !(radius > 0)) return null;
  let best: { index: number; distance: number } | null = null;
  for (const marker of markers) {
    const distance = Math.hypot(marker.x - at.x, marker.y - at.y);
    if (distance <= radius && (!best || distance < best.distance)) best = { index: marker.index, distance };
  }
  return best ? best.index : null;
}

/** Events visible up to a minute (future events and the end stay hidden until shown), newest first. */
export function minimapEventsUpTo(record: MinimapResult, minute: unknown): { index: number; event: MinimapEvent }[] {
  const m = clampMinute(record, minute);
  const last = record.frames.length - 1;
  const out: { index: number; event: MinimapEvent }[] = [];
  record.events.forEach((event, index) => {
    if (event.minute > m) return;
    if (event.kind === "END" && m < last) return;
    out.push({ index, event });
  });
  return out.reverse();
}

/**
 * What one click on an event does (list button or map marker, same rule): select that event and move the
 * shared time bar to its minute (the replay panel pauses, then seeks). Not a whole valid index → null (no-op).
 */
export function minimapChoice(record: MinimapResult, index: unknown): { index: number; minute: number } | null {
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= record.events.length) return null;
  return { index, minute: record.events[index].minute };
}

/** A selected event index is shown only while it is a whole index of an event at or before the shown minute. */
export function visibleSelection(record: MinimapResult, index: unknown, minute: unknown): MinimapEvent | null {
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= record.events.length) return null;
  const event = record.events[index];
  const m = clampMinute(record, minute);
  if (event.minute > m || (event.kind === "END" && m < record.frames.length - 1)) return null;
  return event;
}

const clock = (event: MinimapEvent) => `${event.minute}분 ${String(event.second).padStart(2, "0")}초`;

/** One-line Korean text of an event (model terms, no real-match wording). */
export function minimapEventText(event: MinimapEvent, teamName: (team: string) => string): string {
  const who = teamName(event.winner);
  const zone = event.zone ? ZONE_LABELS[event.zone] : "";
  if (event.kind === "FIGHT") return `${clock(event)} · ${zone} 교전 · ${who} 우세 (모델 킬 ${event.amount})`;
  if (event.kind === "OBJECTIVE") return `${clock(event)} · ${zone} 가상 오브젝트 · ${who}`;
  if (event.kind === "SIEGE") return `${clock(event)} · ${zone} 기지 공격 · ${who} (기지 피해 ${event.amount})`;
  return `${clock(event)} · 모델 경기 끝 · ${who}`;
}

export type MinimapEventDetail = {
  title: string;
  groups: { team: string; name: string; side: MinimapSide; champions: { champion: string; label: string; role: string; dead: boolean }[] }[];
};

/** Participants of an event by team (sorted team id order of the record), with the killed ones marked. */
export function minimapEventDetail(event: MinimapEvent, sides: MinimapSides, teamName: (team: string) => string,
  nameOf: (championId: string) => string): MinimapEventDetail {
  const dead = new Set(event.deaths.map(championKey));
  const teams = [...new Set(event.participants.map((p) => p.team))];
  return {
    title: minimapEventText(event, teamName),
    groups: teams.map((team) => ({
      team, name: teamName(team), side: sideOf(sides, team),
      champions: event.participants.filter((p) => p.team === team).map((p) => ({
        champion: p.champion, label: nameOf(p.champion), role: ROLE_LABELS[p.role], dead: dead.has(championKey(p)),
      })),
    })),
  };
}

/** Text alternative of the canvas at a minute. */
export function minimapPositionsText(markers: readonly MinimapMarker[], minute: number, teamName: (team: string) => string,
  nameOf: (championId: string) => string): string {
  const teams = [...new Set(markers.map((m) => m.team))];
  const parts = teams.map((team) => `${teamName(team)}: ${markers.filter((m) => m.team === team)
    .map((m) => `${nameOf(m.champion)} ${ZONE_LABELS[m.zone]}${m.dead ? "(처치됨)" : m.fighting ? "(교전 중)" : ""}`).join(", ")}`);
  return `미니맵 ${minute}분 · ${parts.join(" / ")}`;
}

export type MinimapImages = { map: CanvasImageSource | null; icons: ReadonlyMap<string, CanvasImageSource | null> };
type Ctx = Pick<CanvasRenderingContext2D,
  "clearRect" | "fillRect" | "drawImage" | "beginPath" | "moveTo" | "lineTo" | "arc" | "closePath" | "fill" | "stroke" |
  "save" | "restore" | "clip" | "fillText"> & {
  fillStyle: CanvasRenderingContext2D["fillStyle"]; strokeStyle: CanvasRenderingContext2D["strokeStyle"];
  lineWidth: number; globalAlpha: number; font: string; textAlign: CanvasTextAlign; textBaseline: CanvasTextBaseline;
};

const EVENT_COLORS: Record<MinimapEventMarker["kind"], string> = { FIGHT: "#ff9f43", OBJECTIVE: "#b18cff", SIEGE: "#ffd166" };

/** Plain map drawn when the Data Dragon picture is missing or failed: lanes, river and the two bases. */
function drawFallbackMap(ctx: Ctx, size: number) {
  const at = (v: number) => v * size;
  ctx.fillStyle = "#10201f";
  ctx.fillRect(0, 0, size, size);
  ctx.lineWidth = size * 0.012;
  ctx.strokeStyle = "#22465a";
  ctx.beginPath(); ctx.moveTo(at(0.12), at(0.12)); ctx.lineTo(at(0.88), at(0.88)); ctx.stroke();
  ctx.strokeStyle = "#5b6f6c";
  ctx.lineWidth = size * 0.02;
  ctx.beginPath(); ctx.moveTo(at(0.08), at(0.92)); ctx.lineTo(at(0.08), at(0.08)); ctx.lineTo(at(0.92), at(0.08)); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(at(0.08), at(0.92)); ctx.lineTo(at(0.92), at(0.92)); ctx.lineTo(at(0.92), at(0.08)); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(at(0.1), at(0.9)); ctx.lineTo(at(0.9), at(0.1)); ctx.stroke();
  for (const [side, x, y] of [["BLUE", 0.08, 0.92], ["RED", 0.92, 0.08]] as const) {
    ctx.fillStyle = SIDE_COLORS[side];
    ctx.beginPath(); ctx.arc(at(x), at(y), size * 0.045, 0, Math.PI * 2); ctx.closePath(); ctx.fill();
  }
}

/** Draws one frame with Canvas 2D only. Missing icons become a side-coloured disc with the first letter. */
export function drawMinimap(ctx: Ctx, size: number, markers: readonly MinimapMarker[], events: readonly MinimapEventMarker[],
  selectedIndex: number | null, images: MinimapImages, nameOf: (championId: string) => string = (id) => id) {
  if (!(size > 0) || !Number.isFinite(size)) return;
  ctx.clearRect(0, 0, size, size);
  if (images.map) ctx.drawImage(images.map, 0, 0, size, size);
  else drawFallbackMap(ctx, size);
  for (const marker of events) {
    const x = marker.x * size, y = marker.y * size, r = size * 0.055;
    ctx.lineWidth = size * (marker.index === selectedIndex ? 0.012 : 0.007);
    ctx.strokeStyle = marker.index === selectedIndex ? "#ffffff" : EVENT_COLORS[marker.kind];
    ctx.fillStyle = `${EVENT_COLORS[marker.kind]}55`;
    ctx.beginPath();
    if (marker.kind === "FIGHT") ctx.arc(x, y, r, 0, Math.PI * 2);
    else if (marker.kind === "OBJECTIVE") { ctx.moveTo(x, y - r * 0.7); ctx.lineTo(x + r * 0.7, y); ctx.lineTo(x, y + r * 0.7); ctx.lineTo(x - r * 0.7, y); }
    else { ctx.moveTo(x - r * 0.6, y - r * 0.6); ctx.lineTo(x + r * 0.6, y - r * 0.6); ctx.lineTo(x + r * 0.6, y + r * 0.6); ctx.lineTo(x - r * 0.6, y + r * 0.6); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  const r = size * MINIMAP_ICON_RADIUS;
  for (const marker of markers) {
    const x = marker.x * size, y = marker.y * size;
    const icon = images.icons.get(marker.champion) ?? null;
    ctx.save();
    ctx.globalAlpha = marker.dead ? 0.4 : 1;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.closePath();
    ctx.clip();
    if (icon) ctx.drawImage(icon, x - r, y - r, r * 2, r * 2);
    else {
      ctx.fillStyle = SIDE_COLORS[marker.side];
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.fillStyle = "#0b1416";
      ctx.font = `bold ${Math.round(r)}px sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(Array.from(nameOf(marker.champion))[0] ?? "?", x, y);
    }
    ctx.restore();
    ctx.lineWidth = size * 0.007;
    ctx.strokeStyle = SIDE_COLORS[marker.side];
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.closePath(); ctx.stroke();
    if (marker.dead) {
      ctx.strokeStyle = "#d9d9d9";
      ctx.beginPath(); ctx.moveTo(x - r * 0.6, y - r * 0.6); ctx.lineTo(x + r * 0.6, y + r * 0.6);
      ctx.moveTo(x + r * 0.6, y - r * 0.6); ctx.lineTo(x - r * 0.6, y + r * 0.6); ctx.stroke();
    }
  }
}

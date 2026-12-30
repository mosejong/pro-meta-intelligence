/**
 * LM33 minimap record (engine only, no screen). Expands the team-level `simulateManager` result into
 * per-champion zones each minute and fight/objective/siege events with participants, deaths and time.
 *
 * Principles kept from simulation-core:
 * - The team result (winner, kills, objectives, base damage) is exactly `simulateManager(input.manager)`;
 *   this module only spreads it over champions and map zones with its own seeded stream.
 * - Champion names are labels. They never feed the random stream or any rule, so renaming champions
 *   changes only the `champion` fields. Zones and participants depend on seed, team ids and roles.
 * - Side/array order is not an advantage: teams are handled in sorted id order like the core.
 * - Not a real match prediction, replay or learned champion effect.
 */
import { isManagerInput, simulateManager, type ManagerEvent, type ManagerInput, type ManagerResult } from "./simulation-core";
import type { RosterRole } from "./roster-scenario";

export const MINIMAP_RULESET = "assumption-minimap-v1";
export const MINIMAP_ZONES = ["TOP", "MID", "BOT", "JUNGLE", "DRAGON", "BARON"] as const;
export type MinimapZone = (typeof MINIMAP_ZONES)[number];
/** Same values and order as `ROSTER_ROLES`; kept local so this pure module loads without the roster code. */
export const MINIMAP_ROLES: readonly RosterRole[] = ["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"];
export const MINIMAP_CHAMPION_MAX_LENGTH = 64;
/** Minutes 0..13 are laning: every non-jungle champion stays in its own lane zone. */
export const MINIMAP_LANING_END_MINUTE = 14;
/** Baron can be the objective zone from this minute on; before it every objective is Dragon. */
export const MINIMAP_BARON_FROM_MINUTE = 20;

export type MinimapRoles = Record<string, Record<RosterRole, string>>;
export type MinimapInput = { manager: ManagerInput; roles: MinimapRoles };
export type MinimapChampion = { team: string; role: RosterRole; champion: string };
export type MinimapPosition = MinimapChampion & { zone: MinimapZone };
/** Where each of the 10 champions is during that minute (fight participants are at the fight zone). */
export type MinimapFrame = { minute: number; positions: MinimapPosition[] };
export type MinimapEventKind = "FIGHT" | "OBJECTIVE" | "SIEGE" | "END";
export type MinimapEvent = {
  minute: number;
  /** 0..59 inside the minute. Events are ordered by (minute, second). */
  second: number;
  kind: MinimapEventKind;
  /** null only for END. */
  zone: MinimapZone | null;
  winner: string;
  /** FIGHT: both sides in sorted team id then role order. OBJECTIVE/SIEGE: the winning side of that fight. */
  participants: MinimapChampion[];
  /** FIGHT only: losing-side champions killed (length === amount). */
  deaths: MinimapChampion[];
  /** FIGHT kills, OBJECTIVE 1, SIEGE base damage, END 0 — the same numbers as the team events. */
  amount: number;
};
export type MinimapResult = {
  ruleset: typeof MINIMAP_RULESET;
  input: MinimapInput;
  team: ManagerResult;
  frames: MinimapFrame[];
  events: MinimapEvent[];
  boundary: string;
};

const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const exact = (v: Record<string, unknown>, keys: readonly string[]) => Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
/** True when any UTF-16 code unit is U+0000..U+001F or U+007F. */
function hasControlCharacter(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}
const champion = (v: unknown): v is string => typeof v === "string" && v.length >= 1 &&
  v.length <= MINIMAP_CHAMPION_MAX_LENGTH && v.trim() === v && !hasControlCharacter(v);

/** Valid manager input plus exactly five distinct champions per team, one per role, for the same team ids. */
export function isMinimapInput(value: unknown): value is MinimapInput {
  if (!object(value) || !exact(value, ["manager", "roles"])) return false;
  const manager = value.manager;
  const roles = value.roles;
  if (!isManagerInput(manager) || !object(roles)) return false;
  const ids = manager.teams.map(t => t.id);
  if (!exact(roles, ids)) return false;
  const seen = new Set<string>();
  for (const id of ids) {
    const team = roles[id];
    if (!object(team) || !exact(team, MINIMAP_ROLES)) return false;
    for (const role of MINIMAP_ROLES) {
      const name = team[role];
      if (!champion(name) || seen.has(name)) return false;
      seen.add(name);
    }
  }
  return true;
}

/** Same generator shape as simulation-core. The key contains NUL, which team ids cannot, so it never
 * reuses a team stream; the team result is therefore unchanged by this module. */
const STREAM_KEY = "\u0000minimap";
function stream(seed: number, key: string) {
  let state = (2166136261 ^ seed) >>> 0;
  for (let i = 0; i < key.length; i++) state = Math.imul(state ^ key.charCodeAt(i), 16777619) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const LANE_OF: Record<RosterRole, MinimapZone> = { TOP: "TOP", JUNGLE: "JUNGLE", MID: "MID", BOTTOM: "BOT", SUPPORT: "BOT" };
const JUNGLE_PATH: readonly MinimapZone[] = ["JUNGLE", "JUNGLE", "TOP", "MID", "BOT"];
const GROUP_ZONES: readonly MinimapZone[] = ["MID", "BOT", "TOP", "JUNGLE"];
const FIELD_ZONES: readonly MinimapZone[] = ["TOP", "MID", "BOT", "JUNGLE"];
const LANE_ZONES: readonly MinimapZone[] = ["TOP", "MID", "BOT"];

export function simulateMinimap(input: MinimapInput): MinimapResult {
  if (!isMinimapInput(input)) throw new Error("Unsupported minimap input: needs a valid manager input and five distinct champions per team, one per role.");
  const team = simulateManager(input.manager);
  const ids = team.input.teams.map(t => t.id).sort((a, b) => a < b ? -1 : 1);
  const roles: MinimapRoles = Object.fromEntries(ids.map(id => [id, Object.fromEntries(MINIMAP_ROLES.map(role => [role, input.roles[id][role]]))])) as MinimapRoles;
  const detached: MinimapInput = { manager: JSON.parse(JSON.stringify(team.input)) as ManagerInput, roles };
  const random = stream(team.input.seed, STREAM_KEY);
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
  const shuffled = <T,>(items: readonly T[]): T[] => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  const label = (id: string, role: RosterRole): MinimapChampion => ({ team: id, role, champion: roles[id][role] });
  const ordered = (id: string, chosen: readonly RosterRole[]) => MINIMAP_ROLES.filter(r => chosen.includes(r)).map(r => label(id, r));
  const byMinute = new Map<number, ManagerEvent[]>();
  for (const event of team.events) byMinute.set(event.minute, [...(byMinute.get(event.minute) ?? []), event]);

  const frames: MinimapFrame[] = [];
  const events: MinimapEvent[] = [];
  for (let minute = 0; minute <= team.minute; minute++) {
    // Null prototype: a team id such as "__proto__" (allowed by the core id rule) stays an own key.
    const zones: Record<string, Record<RosterRole, MinimapZone>> = Object.create(null);
    for (const id of ids) {
      if (minute < MINIMAP_LANING_END_MINUTE) {
        zones[id] = Object.fromEntries(MINIMAP_ROLES.map(role => [role, role === "JUNGLE" ? pick(JUNGLE_PATH) : LANE_OF[role]])) as Record<RosterRole, MinimapZone>;
      } else {
        const group = pick(GROUP_ZONES);
        const side: MinimapZone = group === "TOP" ? "BOT" : "TOP";
        zones[id] = Object.fromEntries(MINIMAP_ROLES.map(role => [role, role === "TOP" ? side : group])) as Record<RosterRole, MinimapZone>;
      }
    }
    const happened = (byMinute.get(minute) ?? []).filter(e => e.kind === "SKIRMISH" || e.kind === "OBJECTIVE" || e.kind === "BASE");
    const skirmish = happened.find(e => e.kind === "SKIRMISH");
    const objective = happened.find(e => e.kind === "OBJECTIVE");
    const base = happened.find(e => e.kind === "BASE");
    // The team model emits SKIRMISH → OBJECTIVE → optional BASE, all for the same victor. Fail loudly if that changes.
    if (happened.length !== [skirmish, objective, base].filter(Boolean).length || (happened.length > 0 && !skirmish) ||
      happened.some(e => e.actor !== skirmish?.actor)) throw new Error(`Unexpected team event shape at minute ${minute}.`);
    if (skirmish) {
      const winner = skirmish.actor;
      const loser = ids.find(id => id !== winner);
      if (loser === undefined || skirmish.amount < 1 || skirmish.amount > 5) throw new Error(`Unexpected team fight at minute ${minute}.`);
      const objectiveZone: MinimapZone = minute >= MINIMAP_BARON_FROM_MINUTE && random() < 0.5 ? "BARON" : "DRAGON";
      const fightZone = random() < 0.35 ? pick(FIELD_ZONES) : objectiveZone;
      const winners = shuffled(MINIMAP_ROLES).slice(0, 2 + Math.floor(random() * 4));
      const losers = shuffled(MINIMAP_ROLES).slice(0, Math.max(skirmish.amount, 1 + Math.floor(random() * 5)));
      for (const role of winners) zones[winner][role] = fightZone;
      for (const role of losers) zones[loser][role] = fightZone;
      const sides: Record<string, RosterRole[]> = { [winner]: winners, [loser]: losers };
      const winnerSide = ordered(winner, winners);
      let second = 5 + Math.floor(random() * 30);
      events.push({ minute, second, kind: "FIGHT", zone: fightZone, winner,
        participants: ids.flatMap(id => ordered(id, sides[id])), deaths: ordered(loser, losers.slice(0, skirmish.amount)), amount: skirmish.amount });
      if (objective) {
        second += 10 + Math.floor(random() * 15);
        events.push({ minute, second, kind: "OBJECTIVE", zone: objectiveZone, winner, participants: winnerSide, deaths: [], amount: objective.amount });
      }
      if (base) {
        second = Math.min(59, second + 1);
        events.push({ minute, second, kind: "SIEGE", zone: pick(LANE_ZONES), winner, participants: winnerSide, deaths: [], amount: base.amount });
      }
    }
    frames.push({ minute, positions: ids.flatMap(id => MINIMAP_ROLES.map(role => ({ ...label(id, role), zone: zones[id][role] }))) });
  }
  events.push({ minute: team.minute, second: 59, kind: "END", zone: null, winner: team.winner, participants: [], deaths: [], amount: 0 });
  return { ruleset: MINIMAP_RULESET, input: detached, team, frames, events,
    boundary: "Abstract minimap record from explicit user assumptions, a seed and authored rules on top of the team-level model. Champion names are labels only. Not a real match prediction, a patch-accurate LoL replay or learned champion effects." };
}

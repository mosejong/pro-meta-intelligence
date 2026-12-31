import type { DraftSelection, DraftSide } from "./draft-agent";

/**
 * "Continue automatic-opponent practice on my side" after the initial local restore (pure).
 *
 * The offer exists only for the first local autosave restore that came with a valid notes sidecar (records of
 * earlier automatic picks) and at least one record. For an unfinished set it is captured once, on the first render
 * that shows the restored board, as a key of the exact board/side/context; any later difference ends it for good
 * (A→B→A never revives it), as do any other restore (link, file, library, room), entering a room, or turning
 * automatic play on by the ordinary toggle (which clears records by its existing policy). Nothing here runs a turn.
 *
 * LM48: a restored finished set (`finished`) is never offered itself. It is pinned the same way and only waits: the
 * step "change one of my picks" of that exact board turns it into an ordinary offer for the rewound board, with only
 * the records still on it. Changing an opponent pick, or any other difference, ends it. Going back to the original
 * board puts the waiting state back together with the board (draft-lab `restorePickChange`).
 */
export type SoloResumeOffer = { key: string | null; records: number; finished?: true };

const FULL_SET = 20;

/** The pending state for the initial local restore; null when no automatic pick was saved. */
export function restoredSoloResume(selections: number, records: number): SoloResumeOffer | null {
  if (records === 0) return null;
  return selections >= FULL_SET ? { key: null, records, finished: true } : { key: null, records };
}

/** Board/side/context identity: the automatic-history context (teams, first pick, my side, previous sets, data basis) + this set's actions. */
export function soloResumeKey(historyContext: string, selections: readonly DraftSelection[]): string {
  return JSON.stringify([historyContext, selections.map((s) => [s.side, s.kind, s.slot, s.turn, s.champion_id])]);
}

/** Key of the board a just-entered change of one of MY picks rewound; null for an opponent pick or once a turn was played. */
export function soloResumeOrigin(historyContext: string, selections: readonly DraftSelection[], manualSide: DraftSide,
  change: { side: DraftSide; turn: number; backup: { selections: readonly DraftSelection[] } } | null): string | null {
  if (!change || change.side !== manualSide || selections.length !== change.turn - 1) return null;
  return soloResumeKey(historyContext, change.backup.selections);
}

export type SoloResumeView = { currentKey: string; soloEnabled: boolean; roomActive: boolean; selections: number; records: number;
  /** `soloResumeOrigin` of the pick change in progress. */
  rewoundFrom?: string | null };

/** Next offer state for this render: captures the key once, then keeps the offer only while everything is unchanged. */
export function nextSoloResume(offer: SoloResumeOffer | null, view: SoloResumeView): SoloResumeOffer | null {
  if (!offer) return null;
  if (view.soloEnabled || view.roomActive || view.records === 0) return null;
  if (offer.finished && view.selections < FULL_SET) {
    return offer.key !== null && view.rewoundFrom === offer.key ? { key: view.currentKey, records: view.records } : null;
  }
  if (!offer.finished && view.selections >= FULL_SET) return null;
  if (offer.key === null) return { ...offer, key: view.currentKey, records: view.records };
  return offer.key === view.currentKey ? offer : null;
}

/** Whether the explicit "continue" action may be shown now (never for a finished set that only waits). */
export const soloResumeAvailable = (offer: SoloResumeOffer | null): offer is SoloResumeOffer & { key: string } => !!offer && offer.key !== null && !offer.finished;

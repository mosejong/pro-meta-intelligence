import type { DraftSelection } from "./draft-agent";

/**
 * "Continue automatic-opponent practice on my side" after the initial local restore (pure).
 *
 * The offer exists only for the first local autosave restore that came with a valid notes sidecar (records of
 * earlier automatic picks), an unfinished set and at least one record. It is captured once, on the first render
 * that shows the restored board, as a key of the exact board/side/context; any later difference ends it for good
 * (A→B→A never revives it), as do any other restore (link, file, library, room), entering a room, or turning
 * automatic play on by the ordinary toggle (which clears records by its existing policy). Nothing here runs a turn.
 */
export type SoloResumeOffer = { key: string | null; records: number };

/** Board/side/context identity: the automatic-history context (teams, first pick, my side, previous sets, data basis) + this set's actions. */
export function soloResumeKey(historyContext: string, selections: readonly DraftSelection[]): string {
  return JSON.stringify([historyContext, selections.map((s) => [s.side, s.kind, s.slot, s.turn, s.champion_id])]);
}

export type SoloResumeView = { currentKey: string; soloEnabled: boolean; roomActive: boolean; selections: number; records: number };

/** Next offer state for this render: captures the key once, then keeps the offer only while everything is unchanged. */
export function nextSoloResume(offer: SoloResumeOffer | null, view: SoloResumeView): SoloResumeOffer | null {
  if (!offer) return null;
  if (view.soloEnabled || view.roomActive || view.selections >= 20 || view.records === 0) return null;
  if (offer.key === null) return { key: view.currentKey, records: view.records };
  return offer.key === view.currentKey ? offer : null;
}

/** Whether the explicit "continue" action may be shown now. */
export const soloResumeAvailable = (offer: SoloResumeOffer | null): offer is SoloResumeOffer & { key: string } => !!offer && offer.key !== null;

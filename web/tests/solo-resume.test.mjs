import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "./vite-server.mjs";

// The explicit "continue automatic-opponent practice" offer after the initial local restore (pure state rules).
let vite, R;
before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, publicDir: false,
    server: { middlewareMode: true, watch: null }, appType: "custom", logLevel: "silent" });
  R = await vite.ssrLoadModule("/app/solo-resume.ts");
});
after(async () => { await vite?.close(); });

const sel = (n) => Array.from({ length: n }, (_, i) => ({ side: i % 2 ? "RED" : "BLUE", kind: "BAN", slot: i + 1, turn: i + 1, champion_id: `c${i}` }));
const view = (over = {}) => ({ currentKey: R.soloResumeKey("ctx", sel(4)), soloEnabled: false, roomActive: false, selections: 4, records: 2, ...over });

test("captures the restored key once, then keeps the offer only while board/side/context are unchanged", () => {
  const pending = { key: null, records: 2 };
  assert.equal(R.soloResumeAvailable(pending), false, "not shown before the restored board is rendered");
  const captured = R.nextSoloResume(pending, view());
  assert.equal(captured.key, R.soloResumeKey("ctx", sel(4)));
  assert.equal(R.soloResumeAvailable(captured), true);
  assert.equal(R.nextSoloResume(captured, view()), captured, "stable while nothing changes");
});

test("A→B→A never revives it: any change of board, side/context ends the offer for good", () => {
  const captured = R.nextSoloResume({ key: null, records: 2 }, view());
  const changedBoard = R.nextSoloResume(captured, view({ currentKey: R.soloResumeKey("ctx", sel(5)), selections: 5 }));
  assert.equal(changedBoard, null);
  assert.equal(R.nextSoloResume(changedBoard, view()), null, "back to A stays gone");
  assert.equal(R.nextSoloResume(captured, view({ currentKey: R.soloResumeKey("ctx-red", sel(4)) })), null, "side/context change");
  const sameIdsOtherTurn = sel(4).map((s, i) => i === 3 ? { ...s, champion_id: "other" } : s);
  assert.equal(R.nextSoloResume(captured, view({ currentKey: R.soloResumeKey("ctx", sameIdsOtherTurn) })), null);
});

test("never offered for a finished set, no records, automatic play already on, or a room", () => {
  const pending = { key: null, records: 2 };
  assert.equal(R.nextSoloResume(pending, view({ selections: 20 })), null);
  assert.equal(R.nextSoloResume(pending, view({ records: 0 })), null);
  assert.equal(R.nextSoloResume(pending, view({ soloEnabled: true })), null);
  assert.equal(R.nextSoloResume(pending, view({ roomActive: true })), null);
  assert.equal(R.nextSoloResume(null, view()), null);
});

// LM48: a restored finished set waits, and only a change of one of my own picks turns it into an offer.
const full = sel(20);
const waiting = () => R.nextSoloResume(R.restoredSoloResume(20, 9), view({ currentKey: R.soloResumeKey("ctx", full), selections: 20, records: 9 }));
/** The view right after "이 픽 바꾸기" on `turn` (sel(): odd turns BLUE, even turns RED); my side is BLUE. */
const rewound = (turn, over = {}, context = "ctx") => {
  const board = full.slice(0, turn - 1);
  const change = { side: full[turn - 1].side, turn, backup: { selections: full } };
  return view({ currentKey: R.soloResumeKey(context, board), selections: board.length, records: 4, rewoundFrom: R.soloResumeOrigin(context, board, "BLUE", change), ...over });
};

test("LM48 restore: finished and unfinished sets get their own pending state, no records get none", () => {
  assert.deepEqual(R.restoredSoloResume(4, 2), { key: null, records: 2 });
  assert.deepEqual(R.restoredSoloResume(19, 2), { key: null, records: 2 });
  assert.deepEqual(R.restoredSoloResume(20, 9), { key: null, records: 9, finished: true });
  assert.equal(R.restoredSoloResume(20, 0), null);
  assert.equal(R.restoredSoloResume(0, 0), null);
});

test("LM48 20/20: the finished result waits without showing an offer, and any other board or context ends it", () => {
  const pinned = waiting();
  assert.equal(pinned.key, R.soloResumeKey("ctx", full));
  assert.equal(R.soloResumeAvailable(pinned), false, "never shown on the finished result");
  const still = view({ currentKey: R.soloResumeKey("ctx", full), selections: 20, records: 9 });
  assert.equal(R.nextSoloResume(pinned, still), pinned, "stable while nothing changes");
  assert.equal(R.nextSoloResume(pinned, { ...still, currentKey: R.soloResumeKey("ctx-red", full) }), null, "my side/context changed");
  assert.equal(R.nextSoloResume(pinned, view({ currentKey: R.soloResumeKey("ctx", full.slice(0, 19)), selections: 19 })), null, "plain undo is not a pick change");
  assert.equal(R.nextSoloResume(R.restoredSoloResume(20, 9), rewound(11)), null, "never pinned: not offered");
});

test("LM48 rewound on my pick: offered for the rewound board with only the records left on it, then the usual rules apply", () => {
  const offer = R.nextSoloResume(waiting(), rewound(11));
  assert.deepEqual(offer, { key: R.soloResumeKey("ctx", full.slice(0, 10)), records: 4 });
  assert.equal(R.soloResumeAvailable(offer), true);
  assert.equal(R.nextSoloResume(offer, rewound(11)), offer, "stable until something changes");
  assert.equal(R.nextSoloResume(offer, view({ currentKey: R.soloResumeKey("ctx", full.slice(0, 11)), selections: 11 })), null, "playing a turn by hand ends it");
  assert.equal(R.nextSoloResume(offer, rewound(11, { soloEnabled: true })), null, "gone once automatic play is on");
});

test("LM48 no offer: opponent pick, no records left, room, automatic play on, another board or context", () => {
  assert.equal(rewound(12).rewoundFrom, null, "turn 12 is the opponent's");
  assert.equal(R.nextSoloResume(waiting(), rewound(12)), null);
  assert.equal(R.nextSoloResume(waiting(), rewound(11, { records: 0 })), null);
  assert.equal(R.nextSoloResume(waiting(), rewound(11, { roomActive: true })), null);
  assert.equal(R.nextSoloResume(waiting(), rewound(11, { soloEnabled: true })), null);
  assert.equal(R.nextSoloResume(waiting(), rewound(11, {}, "ctx-other")), null);
  assert.equal(R.soloResumeOrigin("ctx", full.slice(0, 10), "BLUE", null), null, "no pick change");
  const change = { side: "BLUE", turn: 11, backup: { selections: full } };
  assert.equal(R.soloResumeOrigin("ctx", full.slice(0, 11), "BLUE", change), null, "a later turn was already played");
});

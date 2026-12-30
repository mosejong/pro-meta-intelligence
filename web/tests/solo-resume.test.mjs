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

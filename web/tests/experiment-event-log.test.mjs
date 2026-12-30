import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "./vite-server.mjs";

test("experiment event log: recent 8 by default, explicit full view up to the shown minute only", async (t) => {
  const vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
    publicDir: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try {
    const L = await vite.ssrLoadModule("/app/experiment-event-log-panel.tsx");
    const E = await vite.ssrLoadModule("/app/experiment-replay.ts");
    const S = await vite.ssrLoadModule("/app/simulation-scenario.ts");
    const R = await vite.ssrLoadModule("/app/roster-scenario.ts");
    const { applyDraftSelection } = await vite.ssrLoadModule("/app/draft-agent.ts");
    const { ExperimentReplayPanel } = await vite.ssrLoadModule("/app/experiment-replay-panel.tsx");

    const ev = (minute, kind = "SKIRMISH", actor = "team_a", amount = 1) => ({ minute, kind, actor, amount });
    const names = { team_a: "팀A", team_b: "팀B" };
    const nameOf = (actor) => names[actor] ?? actor;
    const render = (log, runId = 1) => renderToStaticMarkup(createElement(L.ExperimentEventLogPanel, { runId, log, nameOf }));
    const rows = (html) => [...html.matchAll(/<li>(.*?)<\/li>/g)].map((m) => m[1].replace(/<[^>]+>/g, ""));

    await t.test("same wording as the original replay log", () => {
      assert.equal(L.RECENT_EVENT_COUNT, 8);
      assert.equal(L.eventLogText(ev(3, "SKIRMISH", "team_a", 2), "팀A"), "팀A 모델 교전 판정 (모델 킬 +2)");
      assert.equal(L.eventLogText(ev(3, "OBJECTIVE"), "팀A"), "팀A 가상 오브젝트 +1");
      assert.equal(L.eventLogText(ev(3, "BASE", "team_b", 17), "팀B"), "팀B 상대 기지 피해 17");
    });

    await t.test("0 events: empty message, no toggle", () => {
      const html = render([]);
      assert.deepEqual(rows(html), ["아직 교전·오브젝트 사건이 없습니다."]);
      assert.equal(html.includes("펼치기"), false);
      assert.equal(html.includes("aria-expanded"), false);
    });

    await t.test("exactly 8 events: all shown, no toggle", () => {
      const log = Array.from({ length: 8 }, (_, i) => ev(i + 1));
      const html = render(log);
      assert.equal(rows(html).length, 8);
      assert.equal(html.includes("펼치기"), false);
      assert.deepEqual(L.eventLogEntries(log, false, nameOf).map((e) => e.minute), [1, 2, 3, 4, 5, 6, 7, 8]);
    });

    await t.test("9+ events: folded shows the latest 8 in order with a labelled, collapsed toggle", () => {
      const log = Array.from({ length: 13 }, (_, i) => ev(i + 1, i % 2 ? "OBJECTIVE" : "SKIRMISH", i % 3 ? "team_a" : "team_b"));
      const before = structuredClone(log);
      const html = render(log);
      assert.equal(rows(html).length, 8);
      assert.match(rows(html)[0], /^6분/);
      assert.match(rows(html)[7], /^13분/);
      assert.match(html, /aria-expanded="false"/);
      assert.match(html, /전체 13건 펼치기/);
      assert.match(html, /현재 시각까지 13건 중 최근 8건/);
      const listId = html.match(/aria-controls="([^"]+)"/)[1];
      assert.match(html, new RegExp(`<ol id="${listId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
      const full = L.eventLogEntries(log, true, nameOf);
      assert.deepEqual(full.map((e) => e.minute), log.map((e) => e.minute), "expanded shows every event in log order");
      assert.equal(new Set(full.map((e) => e.key)).size, full.length, "keys are unique");
      assert.deepEqual(log, before, "log is not mutated");
    });

    await t.test("events in the same minute keep their order and distinct keys", () => {
      const log = [ev(5, "SKIRMISH", "team_b", 2), ev(5, "OBJECTIVE", "team_b"), ev(5, "BASE", "team_b", 21), ev(5, "SKIRMISH", "team_a")];
      const entries = L.eventLogEntries(log, true, nameOf);
      assert.deepEqual(entries.map((e) => e.text), ["팀B 모델 교전 판정 (모델 킬 +2)", "팀B 가상 오브젝트 +1", "팀B 상대 기지 피해 21", "팀A 모델 교전 판정 (모델 킬 +1)"]);
      assert.equal(new Set(entries.map((e) => e.key)).size, 4);
    });

    await t.test("GROWTH/END never shown even if present; non-arrays are empty", () => {
      const entries = L.eventLogEntries([ev(1, "GROWTH"), ev(2), ev(3, "END")], true, nameOf);
      assert.deepEqual(entries.map((e) => e.minute), [2]);
      assert.deepEqual(L.eventLogEntries(undefined, true, nameOf), []);
    });

    // Real fixed run, built the same way as the replay tests.
    const report = JSON.parse(await readFile(new URL("../public/feed/current.json", import.meta.url), "utf8"));
    const [blue, red] = report.opponent_prep.teams;
    const ROLES = R.ROSTER_ROLES;
    const players = [...R.buildRosterIndex(report.opponent_prep.teams).players.values()];
    const selections = Array.from({ length: 20 }, (_, i) => i).reduce((all, i) => applyDraftSelection(all, `champ${i}`, [], "BLUE"), []);
    const ids = [blue.team_id, red.team_id];
    const rosters = Object.fromEntries(ids.map((id, n) => [id, Object.fromEntries(ROLES.map((role, r) => {
      const p = players[n * 5 + r]; return [role, { source_team_id: p.source_team_id, player_id: p.player_id }];
    }))]));
    const roles = {
      [blue.team_id]: Object.fromEntries(ROLES.map((role, i) => [role, S.teamPicks(selections, "BLUE")[i]])),
      [red.team_id]: Object.fromEntries(ROLES.map((role, i) => [role, S.teamPicks(selections, "RED")[i]])),
    };
    const ready = S.buildSimulationReadiness({ report, blueTeam: blue, redTeam: red, selections, games: [], firstPickSide: "BLUE",
      roster: { basis: R.rosterBasis(report), teamIds: ids.slice().sort(), rosters }, roles });
    assert.equal(ready.ok, true, JSON.stringify(ready.issues));
    const drafts = { [blue.team_id]: { lane: "0.6", tempo: "0.2", teamfight: "0.4" }, [red.team_id]: { ...E.NEUTRAL_DRAFT } };
    const built = E.buildExperimentRun(1, structuredClone(ready.snapshot), "7", drafts);
    assert.equal(built.ok, true, JSON.stringify(built.issues));
    const run = built.run;
    const shownEvents = run.result.events.filter((e) => ["SKIRMISH", "OBJECTIVE", "BASE"].includes(e.kind));

    await t.test("real run: full view at minute m equals exactly the shown events with minute ≤ m (rewind excludes the future)", () => {
      assert.ok(shownEvents.length > L.RECENT_EVENT_COUNT, `fixture needs more than 8 shown events (got ${shownEvents.length})`);
      const fingerprint = JSON.stringify(run);
      for (let m = 0; m <= run.endMinute; m += 1) {
        const full = L.eventLogEntries(E.replayFrame(run, m).log, true, nameOf);
        const expected = shownEvents.filter((e) => e.minute <= m);
        assert.deepEqual(full.map((e) => [e.minute, e.text]), expected.map((e) => [e.minute, L.eventLogText(e, nameOf(e.actor))]), `minute ${m}`);
        assert.ok(full.every((e) => e.minute <= m), `no future event at minute ${m}`);
      }
      // Going forward then back (a rewind) gives the same rows as visiting that minute fresh.
      const mid = Math.floor(run.endMinute / 2);
      const afterEnd = L.eventLogEntries(E.replayFrame(run, run.endMinute).log, true, nameOf);
      const rewound = L.eventLogEntries(E.replayFrame(run, mid).log, true, nameOf);
      assert.ok(rewound.length < afterEnd.length);
      assert.deepEqual(rewound, L.eventLogEntries(E.replayFrame(run, mid).log, true, nameOf));
      assert.equal(JSON.stringify(run), fingerprint, "reading the log never changes the fixed run");
    });

    await t.test("real run: same seed and inputs give the same full log regardless of playback path/speed", () => {
      const again = E.buildExperimentRun(2, structuredClone(ready.snapshot), "7", drafts);
      assert.equal(again.ok, true);
      const atEnd = (r) => L.eventLogEntries(E.replayFrame(r, r.endMinute).log, true, nameOf).map((e) => [e.minute, e.text]);
      assert.deepEqual(atEnd(again.run), atEnd(run));
      for (const speed of E.SPEEDS) {
        let state = E.playbackReducer(E.playbackReducer(E.INITIAL_PLAYBACK, { type: "LOAD", runId: 1, endMinute: run.endMinute }), { type: "SPEED", speed });
        state = E.playbackReducer(state, { type: "PLAY" });
        for (let i = 0; i < 100 && state.playing; i += 1) state = E.playbackReducer(state, { type: "TICK", runId: 1 });
        assert.equal(state.cursor, run.endMinute, `speed ${speed}`);
        assert.deepEqual(L.eventLogEntries(E.replayFrame(run, state.cursor).log, true, nameOf).map((e) => [e.minute, e.text]), atEnd(run));
      }
    });

    await t.test("replay panel renders no log before a run exists", () => {
      const html = renderToStaticMarkup(createElement(ExperimentReplayPanel, { readyInput: ready.snapshot, blocked: false, nameOf: (id) => id }));
      assert.equal(html.includes("지금까지의 모델 사건"), false);
      assert.equal(html.includes("펼치기"), false);
      assert.equal(html.includes("미니맵으로 보기"), false, "LM34 minimap only appears with a run");
    });

    // ---- LM34 minimap playback (web/app/minimap-view.ts, minimap-panel.tsx). Same Vite server and real run as above. ----
    const MV = await vite.ssrLoadModule("/app/minimap-view.ts");
    const MP = await vite.ssrLoadModule("/app/minimap-panel.tsx");
    const CA = await vite.ssrLoadModule("/app/champion-assets.ts");
    const champName = (id) => `이름-${id}`;
    const teamName = (id) => run.teams[id]?.name ?? id;
    const record = MV.minimapRecordOfRun(run);
    const sides = MV.sidesOfRun(run);
    const firstFight = record ? record.events.findIndex((e) => e.kind === "FIGHT") : -1;

    await t.test("LM34 minimap: the record is rebuilt from the run and matches its team result; untrusted runs show nothing", () => {
      assert.ok(record, "a trusted run with 10 distinct champions gives a record");
      assert.equal(JSON.stringify(record.team.events), JSON.stringify(run.result.events));
      assert.equal(record.team.winner, run.result.winner);
      assert.equal(record.frames.length, run.endMinute + 1);
      for (const core of E.CORE_TEAM_IDS) assert.deepEqual(record.input.roles[core], { ...run.snapshot.roles[run.teams[core].sourceId] });
      assert.deepEqual(MV.minimapRecordOfRun(run), record, "same run → same record");
      assert.deepEqual(sides, { team_a: run.teams.team_a.sideAtRun, team_b: run.teams.team_b.sideAtRun });
      for (const bad of [null, undefined, {}, 5, "run", structuredClone(run), JSON.parse(JSON.stringify(run))]) {
        assert.equal(MV.minimapRecordOfRun(bad), null);
        assert.equal(MV.minimapInputOfRun(bad), null);
      }
      // A run whose champion label breaks the LM33 rule (leading space) is either refused upstream or not drawn.
      const odd = structuredClone(ready.snapshot);
      odd.roles[blue.team_id].TOP = ` ${odd.roles[blue.team_id].TOP}`;
      const oddRun = E.buildExperimentRun(9, odd, "7", drafts);
      assert.ok(!oddRun.ok || MV.minimapRecordOfRun(oddRun.run) === null);
      assert.ok(firstFight >= 0, "the fixture run needs at least one fight");
    });

    await t.test("LM34 minimap: markers follow the time bar — 10 inside the map, fight participants together, kills marked", () => {
      for (let m = 0; m <= run.endMinute; m += 1) {
        const markers = MV.minimapLayout(record, m, sides);
        assert.equal(markers.length, 10, `minute ${m}`);
        for (const k of markers) assert.ok(Number.isFinite(k.x) && Number.isFinite(k.y) && k.x >= 0.03 && k.x <= 0.97 && k.y >= 0.03 && k.y <= 0.97);
        // Same-team icons never overlap: every pair of one team is at least one icon diameter apart (centre distance).
        for (const a of markers) for (const b of markers) {
          if (a === b || a.team !== b.team) continue;
          assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 2 * MV.MINIMAP_ICON_RADIUS - 1e-9,
            `${a.team} ${a.role}/${b.role} icons overlap at minute ${m}`);
        }
        const fight = record.events.find((e) => e.minute === m && e.kind === "FIGHT");
        const key = (c) => `${c.team}/${c.role}`;
        const inFight = new Set(fight ? fight.participants.map(key) : []);
        const dead = new Set(fight ? fight.deaths.map(key) : []);
        const anchor = fight ? MV.eventAnchor(fight, sides) : null;
        for (const k of markers) {
          assert.equal(k.fighting, inFight.has(key(k)));
          assert.equal(k.dead, dead.has(key(k)));
          if (anchor && k.fighting) assert.ok(Math.hypot(k.x - anchor.x, k.y - anchor.y) < 0.12, `participant near the fight at minute ${m}`);
          if (!k.fighting && k.zone !== "JUNGLE") {
            const zone = MV.zoneAnchor(k.zone, k.side);
            assert.ok(Math.hypot(k.x - zone.x, k.y - zone.y) < 0.12, `${k.zone} marker near its zone at minute ${m}`);
          }
          if (!k.fighting && k.zone === "JUNGLE") {
            const own = MV.JUNGLE_ANCHORS[k.side];
            assert.ok(Math.hypot(k.x - own.x, k.y - own.y) < 0.12, "jungle marker in its own side's jungle");
          }
        }
        assert.deepEqual(MV.minimapLayout(record, m, sides), markers, "same minute → same picture (rewind safe)");
      }
      const last = run.endMinute;
      for (const [value, expected] of [[NaN, 0], [-5, 0], [Infinity, 0], [-Infinity, 0], ["3", 0], [null, 0], [undefined, 0], [2.7, 2], [1e12, last], [last + 1, last]]) {
        assert.equal(MV.clampMinute(record, value), expected, String(value));
      }
    });

    await t.test("LM34 minimap: events up to the shown minute only, clicks hit markers, selection never shows the future", () => {
      const last = run.endMinute;
      for (let m = 0; m <= last; m += 1) {
        const list = MV.minimapEventsUpTo(record, m);
        assert.ok(list.every(({ event }) => event.minute <= m), `no future event at minute ${m}`);
        assert.equal(list.some(({ event }) => event.kind === "END"), m === last, "END only at the end");
        for (let i = 1; i < list.length; i += 1) assert.ok(list[i - 1].index > list[i].index, "newest first");
        const expected = record.events.filter((e) => e.minute <= m && (e.kind !== "END" || m === last)).length;
        assert.equal(list.length, expected);
        const markers = MV.minimapEventMarkers(record, m, sides);
        assert.deepEqual(markers.map((k) => k.index), record.events.map((e, i) => [e, i]).filter(([e]) => e.minute === m && e.kind !== "END").map(([, i]) => i));
        for (const k of markers) {
          const hit = MV.eventAtPoint(markers, { x: k.x, y: k.y });
          assert.equal(hit, k.index, `click on marker ${k.index} picks exactly that event at minute ${m}`);
          assert.deepEqual(MV.minimapChoice(record, hit), { index: k.index, minute: m }, "map click → same choice as its list button");
        }
      }
      const markers = MV.minimapEventMarkers(record, record.events[firstFight].minute, sides);
      assert.equal(MV.eventAtPoint(markers, { x: 0.01, y: 0.99 }), null, "far from every marker");
      assert.equal(MV.eventAtPoint(markers, { x: NaN, y: 0.5 }), null);
      assert.equal(MV.eventAtPoint(markers, { x: Infinity, y: Infinity }), null);
      assert.equal(MV.eventAtPoint(markers, { x: markers[0].x, y: markers[0].y }, 0), null);
      assert.equal(MV.eventAtPoint([], { x: 0.5, y: 0.5 }), null);
      const fightMinute = record.events[firstFight].minute;
      if (fightMinute > 0) assert.equal(MV.visibleSelection(record, firstFight, fightMinute - 1), null, "rewound before the event → hidden");
      assert.equal(MV.visibleSelection(record, firstFight, fightMinute), record.events[firstFight]);
      for (const bad of [-1, 1.5, "0", null, undefined, NaN, record.events.length]) assert.equal(MV.visibleSelection(record, bad, last), null);
      assert.equal(MV.visibleSelection(record, record.events.length - 1, last - 1), null, "END hidden before the end");
    });

    await t.test("LM34 minimap: event text and detail list the champions of each team and the killed ones", () => {
      const fight = record.events[firstFight];
      const detail = MV.minimapEventDetail(fight, sides, teamName, champName);
      assert.match(detail.title, /교전/);
      assert.match(detail.title, new RegExp(`모델 킬 ${fight.amount}`));
      const champions = detail.groups.flatMap((g) => g.champions);
      assert.equal(champions.length, fight.participants.length);
      assert.equal(champions.filter((c) => c.dead).length, fight.amount);
      assert.ok(champions.every((c) => c.label === champName(c.champion)));
      assert.deepEqual(detail.groups.map((g) => g.name), [...new Set(fight.participants.map((p) => p.team))].map(teamName));
      for (const event of record.events) {
        const text = MV.minimapEventText(event, teamName);
        assert.match(text, /^\d+분 \d{2}초 · /);
        assert.doesNotMatch(text, /승률|예측|배당/);
        if (event.kind === "OBJECTIVE") assert.match(text, /가상 오브젝트/);
      }
    });

    await t.test("LM34 minimap: Canvas 2D drawing uses the Data Dragon picture when loaded and a plain map otherwise", async () => {
      const fakeCtx = () => {
        const calls = [];
        const ctx = new Proxy({}, { get: (o, k) => k in o ? o[k] : (...args) => { calls.push([k, ...args]); }, set: (o, k, v) => { o[k] = v; return true; } });
        return { ctx, calls };
      };
      const m = record.events[firstFight].minute;
      const markers = MV.minimapLayout(record, m, sides);
      const eventMarkers = MV.minimapEventMarkers(record, m, sides);
      const map = { picture: "map" };
      const icons = new Map(markers.map((k) => [k.champion, { picture: k.champion }]));
      const loaded = fakeCtx();
      MV.drawMinimap(loaded.ctx, MV.MINIMAP_CANVAS_SIZE, markers, eventMarkers, firstFight, { map, icons }, champName);
      const draws = loaded.calls.filter((c) => c[0] === "drawImage");
      assert.equal(draws.length, 11, "map + 10 icons");
      assert.deepEqual(draws[0], ["drawImage", map, 0, 0, MV.MINIMAP_CANVAS_SIZE, MV.MINIMAP_CANVAS_SIZE]);
      assert.equal(loaded.calls.filter((c) => c[0] === "fillText").length, 0);
      const plain = fakeCtx();
      MV.drawMinimap(plain.ctx, MV.MINIMAP_CANVAS_SIZE, markers, eventMarkers, null, { map: null, icons: new Map() }, champName);
      assert.equal(plain.calls.filter((c) => c[0] === "drawImage").length, 0);
      assert.equal(plain.calls.filter((c) => c[0] === "fillText").length, 10, "a letter disc per champion without icon");
      assert.ok(plain.calls.some((c) => c[0] === "fillRect" && c[3] === MV.MINIMAP_CANVAS_SIZE), "fallback map fills the canvas");
      for (const size of [0, -1, NaN, Infinity]) {
        const none = fakeCtx();
        MV.drawMinimap(none.ctx, size, markers, eventMarkers, null, { map, icons });
        assert.equal(none.calls.length, 0, `size ${size} draws nothing`);
      }
      // LM34a: map picture approved (2026-12-20). Same Data Dragon host + version as the icons, map 11 only.
      const mapAddress = `https://ddragon.leagueoflegends.com/cdn/${CA.DATA_DRAGON_VERSION}/img/map/map11.png`;
      assert.equal(CA.MINIMAP_MAP_PICTURE_APPROVED, true);
      assert.equal(CA.minimapImageUrl(), mapAddress);
      assert.equal(CA.minimapImageUrl(undefined), mapAddress, "omitted argument = the approved default");
      assert.equal(CA.minimapImageUrl(true), mapAddress);
      assert.equal(new URL(CA.minimapImageUrl()).origin, new URL(CA.championImageUrl("Ahri")).origin, "same host as the icons");
      assert.ok(CA.championImageUrl("Ahri").includes(`/cdn/${CA.DATA_DRAGON_VERSION}/`), "same version as the icons");
      assert.doesNotMatch(CA.minimapImageUrl(), /api_key|X-Riot-Token|\?/i, "no API key or query in the address");
      for (const notYes of [false, "true", 1, 0, null, NaN, {}]) assert.equal(CA.minimapImageUrl(notYes), null, `only true turns it on (${String(notYes)})`);
      // Load failure keeps the plain map: the error path never puts a picture into images.map, and a null map
      // draws the fallback (checked above with { map: null }).
      const panelSource = await readFile(new URL("../app/minimap-panel.tsx", import.meta.url), "utf8");
      assert.match(panelSource, /load\(mapUrl, \(image\) => \{\s*if \(image\) setImages\(\(current\) => \(\{ \.\.\.current, map: image \}\)\);\s*else setMapFailed\(true\);/, "error → mapFailed, map stays null");
      assert.match(panelSource, /image\.onerror = \(\) => \{ if \(live\) done\(null\); \};/, "onerror reports no picture");
      const failedPlain = fakeCtx();
      MV.drawMinimap(failedPlain.ctx, MV.MINIMAP_CANVAS_SIZE, markers, eventMarkers, null, { map: null, icons }, champName);
      assert.equal(failedPlain.calls.filter((c) => c[0] === "drawImage").length, 10, "map failed, icons loaded → icons only, no map picture");
      assert.ok(failedPlain.calls.some((c) => c[0] === "fillRect" && c[3] === MV.MINIMAP_CANVAS_SIZE), "map failed → fallback map fills the canvas");
      const { readdir } = await import("node:fs/promises");
      const publicFiles = await readdir(new URL("../public/", import.meta.url), { recursive: true });
      assert.equal(publicFiles.filter((name) => /map11|minimap/i.test(String(name))).length, 0, "the map picture is not stored in the repo");
      const source = await readFile(new URL("../app/minimap-panel.tsx", import.meta.url), "utf8");
      assert.match(source, /getContext\("2d"\)/);
      assert.doesNotMatch(source, /webgl|<svg|<img/i);
      assert.match(source, /const mapUrl = minimapImageUrl\(\);\s*if \(mapUrl\) \{/, "map picture is loaded only when an address exists");
    });

    await t.test("LM34 minimap: list and map clicks share one choice — select, pause and seek; a new run starts unselected", async () => {
      for (let i = 0; i < record.events.length; i += 1) {
        assert.deepEqual(MV.minimapChoice(record, i), { index: i, minute: record.events[i].minute });
      }
      for (const bad of [null, undefined, -1, 1.5, NaN, Infinity, "0", record.events.length]) assert.equal(MV.minimapChoice(record, bad), null, String(bad));
      const panel = await readFile(new URL("../app/minimap-panel.tsx", import.meta.url), "utf8");
      // Static wiring checks (no DOM in this suite): both click paths go through choose(), which seeks.
      assert.match(panel, /const choose = \(index: number \| null\) => \{\s*const choice = minimapChoice\(record, index\);\s*if \(!choice\) return;\s*setSelected\(choice\.index\);\s*onSeek\(choice\.minute\);/);
      assert.match(panel, /onClick=\{\(\) => choose\(index\)\}/, "list button");
      assert.match(panel, /eventAtPoint\(eventMarkers[^\n]*\n\s*choose\(hit\);/, "map marker");
      assert.equal([...panel.matchAll(/setSelected\(/g)].length, 1, "selection changes only inside choose()");
      const replay = await readFile(new URL("../app/experiment-replay-panel.tsx", import.meta.url), "utf8");
      assert.match(replay, /<MinimapPanel key=\{run\.runId\} run=\{run\} minute=\{frame\.minute\}[^>]*onSeek=\{jumpTo\}/, "new run → fresh panel, seek = jumpTo");
      assert.match(replay, /const jumpTo = \(minute: number \| null\) => \{\s*if \(minute === null\) return;\s*dispatch\(\{ type: "PAUSE" \}\);\s*dispatch\(\{ type: "SEEK", minute \}\);/, "jumpTo pauses, then seeks");
    });

    await t.test("LM34 minimap: panel renders the canvas, legend, boundary and only the events up to the shown minute", () => {
      const render = (minute, value = run) => renderToStaticMarkup(createElement(MP.MinimapPanel, { run: value, minute, nameOf: champName, onSeek: () => {} }));
      for (const minute of [0, record.events[firstFight].minute, run.endMinute]) {
        const html = render(minute);
        assert.match(html, /<canvas[^>]*width="640"[^>]*height="640"/);
        assert.match(html, new RegExp(`role="img" aria-label="미니맵 ${minute}분 · `));
        assert.match(html, /실제 경기 동선이나 리플레이가 아니며/);
        assert.match(html, /사건을 누르면 참가 챔피언을 보여 주고 그 시각으로 이동합니다/);
        assert.doesNotMatch(html, /<img|<svg/);
        const buttons = [...html.matchAll(/data-event-index="(\d+)"/g)].map((x) => Number(x[1]));
        assert.deepEqual(buttons, MV.minimapEventsUpTo(record, minute).map((e) => e.index), `minute ${minute}`);
        assert.ok(buttons.every((i) => record.events[i].minute <= minute));
        assert.match(html, /선택한 사건이 없습니다/);
        assert.match(html, /class="minimap-legend-blue"/);
        assert.match(html, /class="minimap-legend-red"/);
        // LM34a: approved → no "not confirmed" note; not failed yet → no failure note either.
        assert.doesNotMatch(html, /사용 확인 전이라 단순 지도로 표시합니다/, "approved map picture → no 'not confirmed' note");
        assert.doesNotMatch(html, /minimap-fallback-note/);
      }
      const mapAddress = CA.minimapImageUrl();
      assert.equal(MP.minimapMapNote(mapAddress, false), null, "picture present (loading/loaded) → no note");
      assert.equal(MP.minimapMapNote(mapAddress, true), MP.MAP_LOAD_FAILED_NOTE, "load failed → failure note");
      assert.equal(MP.MAP_LOAD_FAILED_NOTE, "미니맵 그림을 불러오지 못해 단순 지도로 표시합니다.");
      for (const noAddress of [null, undefined, "", 0]) {
        assert.equal(MP.minimapMapNote(noAddress, false), MP.MAP_NOT_APPROVED_NOTE, `no address (${String(noAddress)}) → not-confirmed note`);
        assert.equal(MP.minimapMapNote(noAddress, true), MP.MAP_NOT_APPROVED_NOTE);
      }
      for (const notTrue of ["true", 1, null, undefined]) assert.equal(MP.minimapMapNote(mapAddress, notTrue), null, `only mapFailed === true (${String(notTrue)})`);
      assert.match(render(Number.NaN), /미니맵 0분/);
      assert.match(render(1e9), new RegExp(`미니맵 ${run.endMinute}분`));
      assert.match(render(0, structuredClone(run)), /이 실행은 미니맵으로 보여 줄 수 없습니다/);
    });
  } finally {
    await vite.close();
  }
});

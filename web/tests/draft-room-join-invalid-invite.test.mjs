import assert from "node:assert/strict";
import { createServer as createTcpServer, connect } from "node:net";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { before, after, test } from "node:test";
import ts from "typescript";
import { createServer } from "./vite-server.mjs";

// Codex reproduction (PR #170, comment 7247895643), test body copied unchanged; helpers reused from
// draft-room-join-abort.test.mjs. Raw join abort over real HTTP: the actual browser client (DraftRoomClient) talks to the actual room server through a
// TCP gate that cuts the join connection either BEFORE the request reaches the server (nothing committed) or right
// AFTER the server committed the seat and started its response (zero response bytes reach the client). The client cannot
// tell the two apart; with its pending retry key the next attempt must recover the same RED seat in both cases.
let vite, createRoomServer, share, report, directory, api;
before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, publicDir: false,
    server: { middlewareMode: true, watch: null }, appType: "custom", logLevel: "silent" });
  createRoomServer = (await vite.ssrLoadModule("/server/draft-room-http.ts")).createDraftRoomServer;
  share = await vite.ssrLoadModule("/app/draft-share.ts");
  report = JSON.parse(await readFile(new URL("../public/feed/current.json", import.meta.url), "utf8"));
  directory = await mkdtemp(path.join(tmpdir(), "draft-room-join-abort-"));
  const compiled = new Set();
  async function compile(name) {
    if (compiled.has(name)) return;
    compiled.add(name);
    const source = await readFile(new URL(`../app/${name}.ts`, import.meta.url), "utf8");
    let output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
    for (const dep of [...output.matchAll(/from ["']\.\/([^"']+)["']/g)].map(m => m[1])) await compile(dep);
    await writeFile(path.join(directory, name + ".mjs"), output.replace(/from (["'])\.\/([^"']+)\1/g, 'from "./$2.mjs"'));
  }
  await compile("draft-room-client");
  api = await import(pathToFileURL(path.join(directory, "draft-room-client.mjs")));
});
after(async () => {
  await vite?.close();
  if (directory && path.basename(directory).startsWith("draft-room-join-abort-")) await rm(directory, { recursive: true, force: true });
});

const setup = () => {
  const [blue, red] = report.opponent_prep.teams;
  return { share: new URL(share.createDraftShareUrl("https://example.test/", { report, blueTeamId: blue.team_id, redTeamId: red.team_id, selections: [], games: [], stagedChampion: null, firstPickSide: "BLUE" })).hash };
};
function sessionStorageLike() {
  const map = new Map();
  return { map, get length() { return map.size; }, key: i => [...map.keys()][i] ?? null, getItem: k => map.has(k) ? map.get(k) : null,
    setItem: (k, v) => { map.set(k, String(v)); }, removeItem: k => { map.delete(k); } };
}

/**
 * TCP gate in front of the room server. mode "pass" forwards everything; "before-commit" drops a join connection
 * as soon as its request line arrives, forwarding nothing; "after-commit" forwards the join request and drops the
 * connection when the server's first response byte arrives, delivering none of it.
 */
async function gate(target) {
  const state = { mode: "pass", cut: 0, delivered: 0, sockets: new Set() };
  const server = createTcpServer(downstream => {
    const upstream = connect(target);
    state.sockets.add(downstream); state.sockets.add(upstream);
    let join = false, dropped = false;
    const drop = () => { dropped = true; state.cut++; downstream.destroy(); upstream.destroy(); };
    downstream.on("data", chunk => {
      if (dropped) return;
      if (/^POST \/v1\/rooms\/[A-Za-z0-9_-]{22}\/join /m.test(chunk.toString("latin1"))) join = true;
      if (join && state.mode === "before-commit") return drop();
      upstream.write(chunk);
    });
    upstream.on("data", chunk => {
      if (dropped) return;
      if (join && state.mode === "after-commit") return drop();
      if (join) state.delivered += chunk.length;
      downstream.write(chunk);
    });
    for (const socket of [downstream, upstream]) {
      socket.on("error", () => {});
      socket.on("close", () => { state.sockets.delete(socket); (socket === downstream ? upstream : downstream).destroy(); });
    }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  return { state, url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise(resolve => { for (const s of state.sockets) s.destroy(); server.close(resolve); }) };
}
async function withRoom(run) {
  const app = createRoomServer({ report, allowedOrigins: ["https://example.test"] });
  await new Promise((resolve, reject) => { app.server.once("error", reject); app.server.listen(0, "127.0.0.1", resolve); });
  const proxy = await gate({ host: "127.0.0.1", port: app.server.address().port });
  const host = app.store.create(setup());
  const notified = [];
  app.store.subscribe(host.id, host.token, snapshot => notified.push(snapshot));
  notified.length = 0;
  const clients = [];
  const browser = (storage = sessionStorageLike()) => {
    const states = [];
    const room = new api.DraftRoomClient(proxy.url, () => report, s => states.push(s), () => {}, api.createCredentialStore(() => storage));
    clients.push(room);
    return { room, states, storage, last: () => states.at(-1) };
  };
  try { await run({ app, proxy, host, notified, browser }); }
  finally {
    for (const room of clients) room.leave();
    await proxy.close(); app.closeStreams(); app.server.closeAllConnections(); await new Promise(resolve => app.server.close(resolve));
  }
}
const waitFor = async (check, label) => {
  for (let i = 0; i < 200; i++) { if (check()) return; await new Promise(resolve => setTimeout(resolve, 10)); }
  assert.fail("timed out: " + label);
};

test("wrong invite after a lost response must not erase the valid pending seat recovery key", async () => {
 await withRoom(async ({ app, proxy, host, browser }) => {
  const valid={v:1,id:host.id,invite:host.invite},tab=browser();
  proxy.state.mode="after-commit"; await tab.room.enter(valid);
  assert.equal(proxy.state.cut,1); assert.equal(proxy.state.delivered,0);
  assert.equal(app.store.read(host.id,host.token).snapshot.seats.RED,true);
  const held=tab.storage.map.get("draft-room-join:"+host.id); assert.ok(held);
  proxy.state.mode="pass";
  const bad=host.invite==="x".repeat(32)?"y".repeat(32):"x".repeat(32);
  await tab.room.enter({...valid,invite:bad});
  assert.ok(tab.storage.map.get("draft-room-join:"+host.id)===held,"INVALID_INVITE must preserve pending recovery key");
  await tab.room.enter(valid); await waitFor(()=>tab.last().connected,"same seat recovers");
  assert.equal(tab.last().role,"RED"); assert.equal(app.store.read(host.id,host.token).snapshot.revision,1);
 });
});

test("a rejected link is not a closed room, while a room the server reports gone still drops the pending key", async () => {
  await withRoom(async ({ app, proxy, host, browser }) => {
    const valid = { v: 1, id: host.id, invite: host.invite }, tab = browser();
    proxy.state.mode = "after-commit"; await tab.room.enter(valid);
    proxy.state.mode = "pass";
    await tab.room.enter({ ...valid, invite: host.invite === "x".repeat(32) ? "y".repeat(32) : "x".repeat(32) });
    assert.equal(tab.last().ended, true); assert.equal(tab.last().closed, false, "the screen must not forget the room on leave");
    assert.ok(tab.storage.map.has("draft-room-join:" + host.id));
    // The room really ends (expired and swept): a join is answered 404/410 and the key is dropped with the room.
    assert.ok(app.store.rooms instanceof Map && app.store.rooms.delete(host.id), "room removed on the server");
    const gone = browser(tab.storage);
    await gone.room.enter(valid);
    assert.equal(gone.last().ended, true); assert.equal(gone.last().closed, true);
    assert.ok(!tab.storage.map.has("draft-room-join:" + host.id), "a closed room forgets its pending key");
  });
});

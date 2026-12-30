import assert from "node:assert/strict";
import { createServer as createTcpServer, connect } from "node:net";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { before, after, test } from "node:test";
import ts from "typescript";
import { createServer } from "./vite-server.mjs";

// Raw join abort over real HTTP: the actual browser client (DraftRoomClient) talks to the actual room server through a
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

test("abort AFTER the server committed (0 response bytes): the retry with the pending key recovers the same RED seat once", async () => {
  await withRoom(async ({ app, proxy, host, notified, browser }) => {
    const link = { v: 1, id: host.id, invite: host.invite };
    const tab = browser();
    proxy.state.mode = "after-commit";
    await tab.room.enter(link);
    assert.equal(proxy.state.cut, 1); assert.equal(proxy.state.delivered, 0, "no response byte reached the client");
    assert.equal(tab.last().role, undefined); assert.equal(tab.last().ended, undefined);
    assert.match(tab.last().message, /다시 시도/);
    // The server did commit: the seat is taken and the room was notified exactly once.
    const committed = app.store.read(host.id, host.token).snapshot;
    assert.equal(committed.seats.RED, true); assert.equal(committed.revision, 1); assert.equal(notified.length, 1);
    const pending = JSON.parse(tab.storage.map.get("draft-room-join:" + host.id));
    assert.equal(pending.id, host.id); assert.equal(pending.endpoint, proxy.url); assert.match(pending.key, /^[A-Za-z0-9_-]{32}$/);
    // Another browser with the same invite still cannot take the seat.
    proxy.state.mode = "pass";
    const intruder = browser();
    await intruder.room.enter(link);
    assert.equal(intruder.last().role, undefined); assert.ok(!intruder.storage.map.has("draft-room:" + host.id));
    // Same browser retries (here after a reload: a new client over the same session storage).
    const reloaded = browser(tab.storage);
    await reloaded.room.enter(link);
    await waitFor(() => reloaded.last().connected, "recovered seat connects");
    assert.equal(reloaded.last().role, "RED");
    const credential = JSON.parse(reloaded.storage.map.get("draft-room:" + host.id));
    assert.equal(credential.role, "RED");
    assert.equal(app.store.read(host.id, credential.token).role, "RED", "the recovered token is the committed RED seat");
    assert.equal(app.store.read(host.id, host.token).snapshot.revision, 1, "the retry did not add a revision");
    assert.equal(notified.length, 1, "the retry did not notify");
    assert.equal(reloaded.storage.map.has("draft-room-join:" + host.id), false, "pending key cleared once the seat credential is stored");
    assert.ok(![...reloaded.storage.map.values()].join().includes(host.token), "the host token never reaches the guest browser");
  });
});

test("abort BEFORE the request reached the server: nothing is committed and the retry takes the seat exactly once", async () => {
  await withRoom(async ({ app, proxy, host, notified, browser }) => {
    const link = { v: 1, id: host.id, invite: host.invite };
    const tab = browser();
    proxy.state.mode = "before-commit";
    await tab.room.enter(link);
    assert.equal(proxy.state.cut, 1);
    assert.match(tab.last().message, /다시 시도/);
    assert.equal(app.store.read(host.id, host.token).snapshot.seats.RED, false, "nothing committed");
    assert.equal(notified.length, 0);
    const key = JSON.parse(tab.storage.map.get("draft-room-join:" + host.id)).key;
    // Leaving the failed room view does not drop the pending key.
    tab.room.leave();
    assert.equal(JSON.parse(tab.storage.map.get("draft-room-join:" + host.id)).key, key);
    proxy.state.mode = "pass";
    await tab.room.enter(link);
    await waitFor(() => tab.last().connected, "seat connects");
    assert.equal(tab.last().role, "RED");
    assert.equal(app.store.read(host.id, host.token).snapshot.revision, 1);
    assert.equal(notified.length, 1);
    // Retrying again with the same key (e.g. a second lost response) keeps the same seat and changes nothing.
    const token = JSON.parse(tab.storage.map.get("draft-room:" + host.id)).token;
    assert.ok(app.store.join(host.id, { invite: host.invite, retryKey: key }).token === token);
    assert.equal(notified.length, 1);
  });
});

test("the retry key is never sent in a URL and a legacy-held seat is not claimable through the client", async () => {
  await withRoom(async ({ app, proxy, host }) => {
    const seen = [];
    const storage = sessionStorageLike();
    const room = new api.DraftRoomClient(proxy.url, () => report, () => {}, () => {}, api.createCredentialStore(() => storage), (url, init) => { seen.push({ url: String(url), body: init?.body ?? "" }); return fetch(url, init); });
    app.store.join(host.id, { invite: host.invite }); // someone took the seat without a key (legacy client)
    await room.enter({ v: 1, id: host.id, invite: host.invite });
    room.leave();
    const join = seen.find(r => r.url.endsWith("/join"));
    const key = JSON.parse(storage.map.get("draft-room-join:" + host.id)).key;
    assert.ok(join.body.includes(key), "the key travels in the POST body");
    assert.ok(seen.every(r => !r.url.includes(key)), "never in a URL");
    assert.ok(!storage.map.has("draft-room:" + host.id), "a legacy-held seat is not handed over");
  });
});

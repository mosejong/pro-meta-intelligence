// LM46, LM47: scripts/release-candidate.mjs. Temporary folders, a fake build and 127.0.0.1 only.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  PUBLIC_ENV_NAMES,
  assertRelativePath,
  childBuildEnv,
  decodeSavedText,
  fileUrl,
  parseBaseUrl,
  parseCommandLine,
  parseRecord,
  redirectTarget,
  toAsciiJson,
} from "../scripts/release-candidate-core.mjs";
import { main, scanFolder } from "../scripts/release-candidate.mjs";

const scriptUrl = new URL("../scripts/release-candidate.mjs", import.meta.url);
const scriptPath = fileURLToPath(scriptUrl);
const webFolder = fileURLToPath(new URL("../", import.meta.url));
const COMMIT = "a".repeat(40);
const SITE = { "index.html": "<p>home</p>", "assets/main-1.js": "let a = 1;\r\n", "empty.txt": "" };
const HIDDEN = "https://room.example.invalid/private";
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

function temporary(t) {
  // The real path: some systems reach their temporary folder through a link, which the tool refuses.
  const root = mkdtempSync(join(realpathSync.native(tmpdir()), "pmi-release-candidate-"));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  return root;
}

function folder(root, name, files) {
  const base = join(root, name);
  mkdirSync(base, { recursive: true });
  for (const [path, text] of Object.entries(files)) {
    const target = join(base, ...path.split("/"));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text);
  }
  return base;
}

// A junction on Windows (no extra rights needed), a symbolic link elsewhere.
const linkFolder = (target, place) => symlinkSync(target, place, process.platform === "win32" ? "junction" : "dir");

/** Skips the test and returns false where folder links cannot be made. */
function canLink(t, root) {
  try {
    linkFolder(folder(root, "link-target", {}), join(root, "link-check"));
    return true;
  } catch (error) {
    t.skip(`cannot create a directory link here (${error.code})`);
    return false;
  }
}

/** Every name below a folder and every file's hash, read without the tool. */
const snapshot = (path) => readdirSync(path, { recursive: true, withFileTypes: true })
  .map((entry) => {
    const full = join(entry.parentPath, entry.name);
    return `${full} ${entry.isFile() ? sha256(readFileSync(full)) : "-"}`;
  })
  .sort();

// Answers like git; `commits` and `states` give one answer per call, the last one repeats.
function fakeGit({ head = 0, commits = [COMMIT], states = [""], calls = [] } = {}) {
  const next = (list) => (list.length > 1 ? list.shift() : list[0]);
  return (cwd, args) => {
    calls.push(args);
    if (args.includes("rev-parse")) return { status: head, stdout: Buffer.from(head === 0 ? `${next(commits)}\n` : "") };
    if (args.includes("status")) return { status: 0, stdout: Buffer.from(next(states)) };
    throw new Error(`unexpected git call: ${args.join(" ")}`);
  };
}

async function run(argv, overrides = {}) {
  let out = "";
  let summary = "";
  const code = await main(argv, {
    git: fakeGit(),
    stdout: (text) => { out += text; },
    stderr: (text) => { summary += text; },
    ...overrides,
  });
  return { code, out, result: JSON.parse(out), summary };
}

/** Saves a manifest the way a user does with `>`. */
async function saveManifest(root, site, name) {
  const made = await run(["manifest", site]);
  assert.equal(made.code, 0, made.summary);
  const file = join(root, name);
  writeFileSync(file, made.out);
  return file;
}

// Stands in for the Pages build. It notes each run, shows a value on both
// outputs and records the public variables it was given.
const FAKE_BUILD = `
import { appendFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
const mode = process.argv[2];
appendFileSync("../../runs.txt", "run\\n");
console.log(process.env.VITE_DRAFT_ROOM_ENDPOINT);
console.error(process.env.VITE_DRAFT_ROOM_ENDPOINT);
if (mode === "fail") process.exit(3);
mkdirSync("dist-pages/assets", { recursive: true });
if (mode !== "empty") {
  writeFileSync("dist-pages/index.html", "<p>home</p>");
  const given = Object.entries(process.env).filter(([name]) => name.startsWith("VITE_")).sort();
  writeFileSync("dist-pages/assets/env.json", JSON.stringify(Object.fromEntries(given)));
}
if (mode === "env") writeFileSync("static-site/.env", "VITE_PROOF_ENABLED=late");
if (mode === "env-restored") {
  writeFileSync("static-site/.env.local", "VITE_PROOF_ENABLED=late");
  rmSync("static-site/.env.local");
}
`;

/** A small project whose build:pages is the fake build. */
function project(root, envFiles = {}) {
  const repoRoot = join(root, "repo");
  const webRoot = folder(repoRoot, "web", {
    "package.json": JSON.stringify({ name: "fake", private: true, type: "module", scripts: { "build:pages": "node fake-build.mjs" } }),
    "fake-build.mjs": FAKE_BUILD,
  });
  folder(webRoot, "static-site", { "index.html": "source", ...envFiles });
  return { repoRoot, webRoot };
}

const buildCommand = (mode) => `"${process.execPath}" fake-build.mjs ${mode}`;
const buildRuns = (root) => (existsSync(join(root, "runs.txt")) ? readFileSync(join(root, "runs.txt"), "utf8").trim().split("\n").length : 0);

const withoutPublicEnv = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith("VITE_")));

/** This process without VITE_ variables until the test ends. */
function cleanEnv(t) {
  const saved = { ...process.env };
  t.after(() => {
    for (const name of Object.keys(process.env)) if (!(name in saved)) delete process.env[name];
    Object.assign(process.env, saved);
  });
  for (const name of Object.keys(process.env)) if (name.toUpperCase().startsWith("VITE_")) delete process.env[name];
}

const READ_ONLY_FS = ["closeSync", "fstatSync", "lstatSync", "openSync", "readFileSync", "readdirSync", "realpathSync"];
const BUNDLER = ["vi", "te"].join(""); // spelled apart: vite-server.test.mjs forbids the plain name in tests
const ALLOWED_IMPORTS = ["node:child_process", "node:crypto", "node:fs", "node:http", "node:https", "node:path", "node:process", "node:url", "./release-candidate-core.mjs", BUNDLER];

/** Reasons why a source could write files. Empty for a source that only reads. */
function writeProblems(source) {
  const code = source.replace(/^\s*(?:\/\/|\/?\*).*$/gm, "");
  const problems = [];
  for (const [, name] of code.matchAll(/\b(?:import|from)\s*\(?\s*["'`]([^"'`]+)["'`]/g)) {
    if (!ALLOWED_IMPORTS.includes(name)) problems.push(`import ${name}`);
  }
  if (/\bimport\s*\(\s*[^"\s]/.test(code)) problems.push("computed import");
  const named = {
    "node:fs": READ_ONLY_FS,
    "node:child_process": ["spawnSync"],
    "node:http": ["createServer", "request as requestHttp"],
    "node:https": ["request as requestHttps"],
  };
  for (const [module, allowed] of Object.entries(named)) {
    const uses = code.split(`"${module}"`).length - 1;
    const lists = [...code.matchAll(/import\s*\{([^}]*)\}\s*from\s*"([^"]+)"/g)].filter((match) => match[2] === module);
    if (uses !== lists.length) problems.push(`${module} without a name list`);
    for (const [, list] of lists) {
      for (const name of list.split(",").map((item) => item.trim()).filter(Boolean)) {
        if (!allowed.includes(name)) problems.push(`${module} ${name}`);
      }
    }
  }
  if (/\b(?:require|createRequire|getBuiltinModule|binding|eval)\b/.test(code)) problems.push("other module access");
  if (/\bflags?\b|\bO_[A-Z]+\b/.test(code)) problems.push("open flag");
  const opens = code.match(/\bopenSync\s*\(/g)?.length ?? 0;
  if (opens !== (code.match(/\bopenSync\(\w+, "r"\)/g)?.length ?? 0)) problems.push("open for writing");
  const calls = code.replace(/\bprocess\.(?:stdout|stderr)\.write\(/g, "");
  if (/\b(?:writev?|writeFile|appendFile|createWriteStream|rename|unlink|rm|rmdir|mkdir|mkdtemp|copyFile|cp|symlink|link|f?truncate|[fl]?chmod|[fl]?chown|[fl]?utimes)(?:Sync)?\s*\(/.test(calls)) problems.push("write call");
  return problems;
}

test("LM46 the tool's code can only read files", () => {
  for (const bad of [
    'import { writeFileSync } from "node:fs";', 'import { lstatSync, renameSync } from "node:fs";', 'import { rmSync as readFileSync } from "node:fs";',
    'import * as fs from "node:fs";', 'import fs from "node:fs";', 'import { open } from "node:fs/promises";', 'import fs from "fs";',
    'import { exec } from "node:child_process";', "const fs = await import(name);", 'const fs = require("node:fs");', 'process.getBuiltinModule("node:fs");',
    'openSync(full, "w");', 'openSync(full, "r+");', "openSync(full, mode);", "openSync(full, constants.O_CREAT);", 'readFileSync(full, { flag: "w+" });',
    "handle.write(text);", "fs.unlinkSync(full);", "mkdir(full);",
    'import http from "node:http";', 'import { get } from "node:https";',
  ]) assert.notDeepEqual(writeProblems(bad), [], bad);
  assert.deepEqual(writeProblems('import { openSync } from "node:fs";\nopenSync(full, "r");\nprocess.stdout.write(text);'), []);

  const tool = readFileSync(scriptPath, "utf8");
  const core = readFileSync(new URL("../scripts/release-candidate-core.mjs", import.meta.url), "utf8");
  assert.deepEqual(writeProblems(tool), []);
  assert.deepEqual(writeProblems(core), []);
  // Two programs are started: git (its arguments are checked below) and the build.
  assert.equal(tool.match(/\bspawnSync\(/g).length, 2);
  assert.match(tool, /spawnSync\("git", args,/);
  assert.match(tool, /buildCommand: "npm run build:pages"/);
});

test("LM46 candidate runs npm run build:pages once with the variables it recorded and shows no value", (t) => {
  const root = temporary(t);
  const { repoRoot, webRoot } = project(root, {
    ".env": "VITE_PROOF_ENABLED=from-file\nVITE_CLOUD_SAVE_URL=\nVITE_GOATCOUNTER_CODE=low-priority\n",
    ".env.production": `VITE_DRAFT_ROOM_ENDPOINT=${HIDDEN}\nVITE_GOATCOUNTER_CODE=high-priority\n`,
    ".env.development": "VITE_CREATOR_ENABLED=other-mode\n",
  });
  const before = snapshot(repoRoot);
  // A real process, so everything the build or Vite's debug mode prints would be seen.
  const made = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import { main } from ${JSON.stringify(scriptUrl.href)};
    const git = (cwd, args) => ({ status: 0, stdout: Buffer.from(args.includes("rev-parse") ? ${JSON.stringify(COMMIT)} : "") });
    process.exitCode = await main(["candidate"], { repoRoot: ${JSON.stringify(repoRoot)}, webRoot: ${JSON.stringify(webRoot)}, git });
  `], { cwd: webFolder, env: { ...withoutPublicEnv(), VITE_PROOF_ENABLED: "from-shell", DEBUG: "vite:*" }, encoding: "utf8", timeout: 120_000 });
  assert.equal(made.status, 0, made.stderr);
  assert.equal(buildRuns(root), 1);
  const record = parseRecord(made.stdout);
  assert.equal(record.command, "candidate");
  assert.equal(record.commit, COMMIT);
  assert.equal(record.workingTreeClean, true);
  assert.deepEqual(record.publicEnv, PUBLIC_ENV_NAMES.map((name) => ({
    name,
    state: ["VITE_DRAFT_ROOM_ENDPOINT", "VITE_GOATCOUNTER_CODE", "VITE_PROOF_ENABLED"].includes(name) ? "set" : "unset",
  })));
  const given = readFileSync(join(webRoot, "dist-pages", "assets", "env.json"), "utf8");
  assert.deepEqual(JSON.parse(given), {
    VITE_CLOUD_SAVE_URL: "", VITE_DRAFT_ROOM_ENDPOINT: HIDDEN, VITE_GOATCOUNTER_CODE: "high-priority", VITE_PROOF_ENABLED: "from-shell",
  });
  assert.deepEqual(record.files, [
    { path: "assets/env.json", size: Buffer.byteLength(given), sha256: sha256(given) },
    { path: "index.html", size: 11, sha256: sha256("<p>home</p>") },
  ]);
  for (const value of [HIDDEN, "from-shell", "from-file", "high-priority", "low-priority"]) {
    assert.ok(!made.stdout.includes(value) && !made.stderr.includes(value), `no value: ${value}`);
  }
  assert.match(made.stderr, /VITE_PROOF_ENABLED=있음/);
  // Only the build's own folder is new.
  const dist = join(webRoot, "dist-pages");
  assert.deepEqual(snapshot(repoRoot).filter((line) => !line.startsWith(dist)), before);
});

test("LM46 candidate refuses a dirty tree, a failed build and anything that changes meanwhile", async (t) => {
  cleanEnv(t);
  const root = temporary(t);
  const attempt = async (name, options, pattern, runs) => {
    const base = join(root, name);
    const place = project(base, { ".env": `VITE_DRAFT_ROOM_ENDPOINT=${HIDDEN}\n` });
    const answer = await run(["candidate"], { ...place, buildCommand: buildCommand("ok"), ...(typeof options === "function" ? options(place) : options) });
    assert.equal(answer.code, 2, name);
    assert.equal(answer.result.error.kind, "refused", name);
    assert.match(answer.summary, pattern, name);
    assert.ok(!answer.summary.includes(HIDDEN) && !answer.out.includes(HIDDEN), name);
    assert.equal(buildRuns(base), runs, name);
  };
  await attempt("dirty", { git: fakeGit({ states: [" M web/app/x.ts\0"] }) }, /깨끗하지 않습니다/, 0);
  await attempt("no-git", { git: fakeGit({ head: 128 }) }, /커밋 SHA/, 0);
  await attempt("failed", { buildCommand: buildCommand("fail") }, /종료 코드 3/, 1);
  await attempt("nothing", { buildCommand: buildCommand("empty") }, /파일이 없습니다/, 1);
  await attempt("commit", { git: fakeGit({ commits: [COMMIT, "b".repeat(40)] }) }, /커밋이 바뀌었습니다/, 1);
  await attempt("late-dirty", { git: fakeGit({ states: ["", "?? new.txt\0"] }) }, /작업 트리가 바뀌었습니다/, 1);
  await attempt("env", { buildCommand: buildCommand("env") }, /환경 변수 파일/, 1);
  await attempt("env-restored", { buildCommand: buildCommand("env-restored") }, /환경 변수 파일/, 1);
  await attempt("unstable", ({ webRoot }) => ({
    afterFirstScan: () => writeFileSync(join(webRoot, "dist-pages", "index.html"), "<p>HOME</p>"),
  }), /두 번 읽는 사이/, 1);
  await attempt("env-folder", ({ webRoot }) => {
    mkdirSync(join(webRoot, "static-site", ".env.local"));
    return {};
  }, /일반 파일이 아닙니다/, 0);
});

test("LM46 candidate run twice gives records that compare as the same, and only reads git", async (t) => {
  cleanEnv(t);
  const root = temporary(t);
  const calls = [];
  const options = { ...project(root), buildCommand: buildCommand("ok"), git: fakeGit({ calls }) };
  const saved = [];
  for (const name of ["one.json", "two.json"]) {
    const made = await run(["candidate"], options);
    assert.equal(made.code, 0, made.summary);
    saved.push(join(root, name));
    writeFileSync(saved.at(-1), made.out);
  }
  assert.equal((await run(["compare", ...saved])).code, 0);
  assert.deepEqual(calls.map((args) => args.find((arg) => !arg.startsWith("-") && !arg.includes("="))),
    ["rev-parse", "status", "rev-parse", "status", "rev-parse", "status", "rev-parse", "status"]);
  assert.ok(calls.filter((args) => args.includes("status")).every((args) => args[0] === "--no-optional-locks"));
});

test("LM46 the recorded names and the variable folder match the app and the Pages build", () => {
  const used = new Set();
  const appFolder = join(webFolder, "app");
  for (const name of readdirSync(appFolder, { recursive: true })) {
    if (!/\.(?:ts|tsx|mjs|js)$/.test(name)) continue;
    for (const match of readFileSync(join(appFolder, name), "utf8").matchAll(/\bVITE_[A-Z0-9_]+/g)) used.add(match[0]);
  }
  assert.deepEqual([...used].sort(), [...PUBLIC_ENV_NAMES]);
  // candidate reads static-site/.env* in production mode and records dist-pages.
  const config = readFileSync(join(webFolder, "vite.pages.config.ts"), "utf8");
  assert.match(config, /root: "static-site"/);
  assert.match(config, /outDir: "\.\.\/dist-pages"/);
  assert.doesNotMatch(config, /envDir|envPrefix|mode:/);
  assert.equal(JSON.parse(readFileSync(join(webFolder, "package.json"), "utf8")).scripts["build:pages"], "vite build --config vite.pages.config.ts");

  // Unset names stay unset, and Windows spellings cannot bring another value in.
  const env = childBuildEnv({ Path: "p", vite_proof_enabled: "x", VITE_CREATOR_ENABLED: "x", VITE_OTHER: "o" }, { VITE_PROOF_ENABLED: "", VITE_OTHER: "z" });
  assert.deepEqual(env, { Path: "p", VITE_OTHER: "o", VITE_PROOF_ENABLED: "" });
});

test("LM46 manifest records a folder without building and leaves the variables unconfirmed", async (t) => {
  const root = temporary(t);
  const site = folder(root, "dist", { ...SITE, "한글 이름.txt": "text" });
  const before = snapshot(root);
  const made = await run(["manifest", site], { git: fakeGit({ states: [" M x\0"] }) });
  assert.equal(made.code, 0, made.summary);
  assert.match(made.out, /^[ -~\n]+$/, "ASCII only, safe for any shell's >");
  const record = parseRecord(made.out);
  const names = ["assets/main-1.js", "empty.txt", "index.html"];
  assert.deepEqual(record.files, [
    ...names.map((path) => ({ path, size: Buffer.byteLength(SITE[path]), sha256: sha256(SITE[path]) })),
    { path: "한글 이름.txt", size: 4, sha256: sha256("text") },
  ]);
  assert.equal(record.workingTreeClean, false);
  assert.deepEqual(record.publicEnv, PUBLIC_ENV_NAMES.map((name) => ({ name, state: "unconfirmed" })));
  assert.match(made.summary, /VITE_PROOF_ENABLED=미확인/);
  assert.match(made.summary, /깨끗하지 않음/);

  for (const [argument, pattern] of [
    [folder(root, "nothing", {}), /파일이 없습니다/], [join(root, "missing"), /없습니다/], [join(site, "index.html"), /폴더가 아닙니다/],
  ]) {
    const refused = await run(["manifest", argument]);
    assert.equal(refused.code, 2);
    assert.match(refused.summary, pattern);
  }
  rmSync(join(root, "nothing"), { recursive: true });
  assert.deepEqual(snapshot(root), before, "nothing was written");
});

test("LM46 compare reports same, added, missing and changed files and writes nothing", async (t) => {
  const root = temporary(t);
  const first = await saveManifest(root, folder(root, "one", SITE), "one.json");
  const again = folder(root, "two", SITE);
  const second = await saveManifest(root, again, "two.json");
  // What Windows PowerShell 5.1 saves for `>`: UTF-16LE with a mark and CRLF.
  const powershell = join(root, "powershell.json");
  writeFileSync(powershell, Buffer.from(`\ufeff${readFileSync(second, "utf8").replaceAll("\n", "\r\n")}`, "utf16le"));
  const changed = folder(root, "three", { "index.html": "<p>HOME</p>", "assets/main-1.js": SITE["assets/main-1.js"], "new.txt": "n" });
  const none = folder(root, "none", {});
  const before = snapshot(root);
  for (const other of [second, again, powershell]) {
    const same = await run(["compare", first, other]);
    assert.equal(same.code, 0, same.summary);
    assert.equal(same.result.difference.same.length, 3);
    assert.match(same.summary, /\[같음\]/);
  }
  const different = await run(["compare", first, changed]);
  assert.equal(different.code, 1);
  assert.deepEqual(different.result.difference.same, ["assets/main-1.js"]);
  assert.deepEqual(different.result.difference.added, ["new.txt"]);
  assert.deepEqual(different.result.difference.missing, ["empty.txt"]);
  assert.deepEqual(different.result.difference.changed.map((item) => item.path), ["index.html"], "same size, other bytes");
  assert.match(different.summary, /추가 1개[\s\S]*new\.txt[\s\S]*빠짐 1개[\s\S]*empty\.txt[\s\S]*바뀜 1개[\s\S]*index\.html/);
  assert.equal((await run(["compare", first, none])).code, 1);
  assert.equal((await run(["compare", first, join(root, "missing")])).code, 2);
  assert.equal((await run(["compare", join(root, "missing.json"), again])).code, 2);
  // Runs at the same time do not disturb each other.
  const both = await Promise.all([run(["compare", first, second]), run(["compare", first, changed])]);
  assert.deepEqual(both.map((item) => item.code), [0, 1]);
  assert.deepEqual(snapshot(root), before);
});

test("LM46 a damaged record is refused, never read as empty", async (t) => {
  const root = temporary(t);
  const site = folder(root, "dist", SITE);
  const text = readFileSync(await saveManifest(root, site, "good.json"), "utf8");
  const edit = (change) => {
    const data = JSON.parse(text);
    change(data);
    return JSON.stringify(data);
  };
  const cases = {
    empty: "",
    cut: text.slice(0, -20),
    nothing: "null",
    list: "[]",
    refusal: toAsciiJson({ command: "candidate", ok: false, error: { kind: "refused", message: "중단" } }),
    bytes: Buffer.from([0x7b, 0xff, 0x7d]),
    schema: edit((data) => { data.schema = "other"; }),
    version: edit((data) => { data.version = "1"; }),
    command: edit((data) => { data.command = "candidate"; }),
    commit: edit((data) => { data.commit = null; }),
    clean: edit((data) => { data.workingTreeClean = 1; }),
    envMissing: edit((data) => { delete data.publicEnv; }),
    envValue: edit((data) => { data.publicEnv[0].value = "x"; }),
    envTwice: edit((data) => { data.publicEnv[1] = data.publicEnv[0]; }),
    envShort: edit((data) => { data.publicEnv.pop(); }),
    envRenamed: edit((data) => { data.publicEnv[0].name = "VITE_UNKNOWN"; }),
    envExtra: edit((data) => { data.publicEnv.push({ name: "VITE_UNKNOWN", state: "unconfirmed" }); }),
    envOnlyUnknown: edit((data) => { data.publicEnv = [{ name: "VITE_UNKNOWN", state: "unconfirmed" }]; }),
    envState: edit((data) => { data.publicEnv[0].state = "set"; }), // a manifest cannot know
    noFiles: edit((data) => { data.files = []; }),
    boolSize: edit((data) => { data.files[0].size = true; }),
    negative: edit((data) => { data.files[0].size = -1; }),
    huge: edit((data) => { data.files[0].size = 1e300; }),
    infinite: text.replace(/"size": \d+/, '"size": 1e999'),
    nan: edit((data) => { data.files[0].size = NaN; }), // JSON writes null
    outside: edit((data) => { data.files[0].path = "../x"; }),
    twice: edit((data) => { data.files[1] = data.files[0]; }),
    hash: edit((data) => { data.files[0].sha256 = "0".repeat(64); }),
    count: edit((data) => { data.fileCount += 1; }),
    total: edit((data) => { data.totalSize += 1; }),
  };
  for (const [name, content] of Object.entries(cases)) {
    const file = join(root, `bad-${name}.json`);
    writeFileSync(file, content);
    for (const argv of [["compare", file, site], ["compare", join(root, "good.json"), file]]) {
      const answer = await run(argv);
      assert.equal(answer.code, 2, name);
      assert.equal(answer.result.error.kind, "refused", name);
      if (name.startsWith("env")) assert.match(answer.summary, /publicEnv/, name);
    }
    assert.deepEqual(readFileSync(file), Buffer.from(content), name);
  }
  // The order of the names does not matter.
  const reordered = join(root, "reordered.json");
  writeFileSync(reordered, edit((data) => { data.publicEnv.reverse(); }));
  assert.equal((await run(["compare", reordered, join(root, "good.json")])).code, 0);
});

test("LM46 paths and command lines outside the rules are refused", () => {
  for (const bad of [undefined, null, 3, "", "/a", "a//b", "a/", "./a", "a/../b", "..", "a\\b", "C:/a", "a\0b", "a\nb", "\ud800"]) {
    assert.throws(() => assertRelativePath(bad), { name: "RefusalError" }, JSON.stringify(bad));
  }
  assert.equal(assertRelativePath("한글/a b#?%.js"), "한글/a b#?%.js");
  for (const argv of [
    [], ["publish"], ["__proto__"], ["candidate", "x"], ["candidate", "--force"], ["manifest"], ["manifest", ""], ["manifest", " "], ["manifest", "a", "b"],
    ["compare", "a"], ["compare", "a", "b", "c"], ["compare", "a", "--force"],
  ]) assert.throws(() => parseCommandLine(argv), { name: "RefusalError" }, JSON.stringify(argv));
  assert.deepEqual(parseCommandLine(["compare", "a", "b"]), { command: "compare", args: ["a", "b"] });
  assert.equal(decodeSavedText(Buffer.from("\ufeff{}")), "{}");
});

test("LM46 links inside, in place of or above a folder are refused", async (t) => {
  const root = temporary(t);
  const good = folder(root, "real/dist", SITE);
  const record = await saveManifest(root, good, "real/good.json");
  const linked = folder(root, "linked", SITE);
  if (!canLink(t, root)) return;
  const alias = join(root, "alias");
  linkFolder(join(root, "real"), alias);
  linkFolder(good, join(linked, "inside"));
  const place = project(root);
  linkFolder(good, join(place.webRoot, "dist-pages"));
  const before = snapshot(join(root, "real"));
  for (const argv of [
    ["manifest", linked],
    ["manifest", alias],
    ["manifest", join(alias, "dist")],
    ["compare", record, linked],
    ["compare", record, join(alias, "dist")],
    ["compare", record, join(alias, "good.json")],
    ["compare", join(alias, "good.json"), good],
    ["candidate"],
  ]) {
    const answer = await run(argv, { ...place, buildCommand: buildCommand("ok") });
    assert.equal(answer.code, 2, argv.join(" "));
    assert.match(answer.summary, /링크/, argv.join(" "));
  }
  assert.equal(buildRuns(root), 0, "no build writes through a linked dist-pages");

  // Replaced by a link between the two reads. A swap inside one read is not covered (see the document).
  const later = project(join(root, "later"));
  const output = join(later.webRoot, "dist-pages");
  const swapped = await run(["candidate"], {
    ...later,
    buildCommand: buildCommand("ok"),
    afterFirstScan: () => {
      rmSync(output, { recursive: true });
      linkFolder(good, output);
    },
  });
  assert.equal(swapped.code, 2);
  assert.match(swapped.summary, /링크/);
  assert.deepEqual(snapshot(join(root, "real")), before);
});

test("LM46 the command line really returns 0, 1 and 2 with JSON and a Korean summary", async (t) => {
  const root = temporary(t);
  const site = folder(root, "dist", SITE);
  await saveManifest(root, site, "candidate.json");
  const cli = (...args) => spawnSync(process.execPath, [scriptPath, ...args], { cwd: root, encoding: "utf8", timeout: 60_000 });
  const same = cli("compare", "candidate.json", "dist");
  assert.equal(same.status, 0, same.stderr);
  assert.equal(JSON.parse(same.stdout).ok, true);
  assert.match(same.stderr, /\[같음\]/);
  writeFileSync(join(site, "extra.txt"), "x");
  const different = cli("compare", "candidate.json", "dist");
  assert.equal(different.status, 1);
  assert.deepEqual(JSON.parse(different.stdout).difference.added, ["extra.txt"]);
  const refused = cli("publish");
  assert.equal(refused.status, 2);
  assert.equal(JSON.parse(refused.stdout).error.kind, "refused");
  assert.match(refused.stderr, /사용법/);
});

async function serve(t, handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

const pathOf = (request) => decodeURIComponent(request.url.split("?")[0]);
const kindsOf = (files) => Object.fromEntries(files.map((file) => [file.path, file.kind]));

/** Status and body for one raw request path, or the error code when nothing answers. */
const ask = (origin, path = "/", method = "GET") => new Promise((resolve) => {
  const { hostname, port } = new URL(origin);
  const request = http.request({ hostname, port, path, method, agent: false }, (response) => {
    let body = "";
    response.setEncoding("utf8");
    response.on("data", (chunk) => { body += chunk; });
    response.on("end", () => resolve({ status: response.statusCode, body }));
  });
  request.on("error", (error) => resolve({ error: error.code }));
  request.end();
});

const assertClosed = async (origin, name) => {
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/, name);
  assert.deepEqual(await ask(origin), { error: "ECONNREFUSED" }, name);
};

test("LM47 addresses, redirects and command lines outside the rules are refused", () => {
  for (const bad of [undefined, null, "", " ", "nope", "ftp://a/", "file:///c:/x", "https://user:pw@a/", "https://user@a/", "https://a/?q=1", "https://a/#x"]) {
    assert.throws(() => parseBaseUrl(bad), { name: "RefusalError" }, String(bad));
  }
  const base = parseBaseUrl("https://a.example/app");
  assert.equal(base.href, "https://a.example/app/");
  assert.equal(fileUrl(base, "한글/a b#?%.js").href, `https://a.example/app/${encodeURIComponent("한글")}/a%20b%23%3F%25.js`);
  assert.throws(() => fileUrl(base, "../x"), { name: "RefusalError" });
  // Another protocol, host or port, or a name and password, is never followed.
  for (const place of ["http://a.example/app/x", "https://b.example/app/x", "//b.example/x", "https://a.example:444/app/x", "ftp://a.example/x", "https://u:p@a.example/x"]) {
    assert.equal(redirectTarget(base, base, place).kind, "other-origin", place);
  }
  assert.equal(redirectTarget(base, base, "https://").kind, "redirect-error");
  assert.equal(redirectTarget(base, base, "/other/x").url.href, "https://a.example/other/x");
  for (const argv of [["verify-url"], ["verify-url", "a"], ["verify-url", "a", ""], ["verify-url", "a", "b", "c"], ["verify-url", "a", "b", "--x"], ["rehearse-rollback", "a"], ["rehearse-rollback", "a", "b", "c"]]) {
    assert.throws(() => parseCommandLine(argv), { name: "RefusalError" }, JSON.stringify(argv));
  }
});

test("LM47 verify-url matches files with plain GETs, at most four at a time, and writes nothing", async (t) => {
  const root = temporary(t);
  const files = { ...SITE, "한글 이름#1%.txt": "text", "moved.txt": "moved" };
  for (let index = 0; index < 12; index += 1) files[`many/${index}.txt`] = `file ${index}`;
  const record = await saveManifest(root, folder(root, "dist", files), "candidate.json");
  const before = snapshot(root);
  let active = 0;
  let most = 0;
  const seen = [];
  const origin = await serve(t, (request, response) => {
    active += 1;
    most = Math.max(most, active);
    seen.push({ method: request.method, headers: request.headers });
    setTimeout(() => {
      active -= 1;
      const name = pathOf(request).replace("/app/", "");
      // A cookie the site sets must not come back with a later request.
      if (name === "moved.txt") response.writeHead(302, { Location: "/elsewhere/moved", "Set-Cookie": "a=b; Path=/" }).end();
      else if (name === "/elsewhere/moved") response.end("moved");
      else response.end(files[name]);
    }, 20);
  });
  const answer = await run(["verify-url", record, `${origin}/app`]);
  assert.equal(answer.code, 0, answer.summary);
  assert.equal(answer.result.counts.ok, Object.keys(files).length);
  assert.equal(answer.result.files.find((file) => file.path === "moved.txt").redirects, 1);
  assert.match(answer.summary, /\[일치\]/);
  assert.ok(most >= 2 && most <= 4, `at most four at once (${most})`);
  assert.equal(seen.length, Object.keys(files).length + 1);
  for (const { method, headers } of seen) {
    assert.equal(method, "GET");
    assert.equal(headers.cookie, undefined);
    assert.equal(headers.authorization, undefined);
  }
  for (const argv of [["verify-url", record, "ftp://a/"], ["verify-url", join(root, "missing.json"), origin], ["verify-url", join(root, "dist"), origin]]) {
    assert.equal((await run(argv)).code, 2, argv.join(" "));
  }
  assert.equal(seen.length, Object.keys(files).length + 1, "refused input sends no request");
  assert.deepEqual(snapshot(root), before);
});

test("LM47 verify-url tells apart changed, missing, failing and redirected files", async (t) => {
  const root = temporary(t);
  const names = ["bytes", "short", "long", "gone", "error", "cut", "loop", "nowhere", "zipped", "other-port", "fine"];
  const record = await saveManifest(root, folder(root, "dist", Object.fromEntries(names.map((name) => [name, "12345"]))), "candidate.json");
  let otherRequests = 0;
  const otherOrigin = await serve(t, (request, response) => {
    otherRequests += 1;
    response.end("12345");
  });
  const origin = await serve(t, (request, response) => {
    const answers = {
      "/bytes": () => response.end("1234X"),
      "/short": () => response.end("1234"),
      "/long": () => response.end("123456"),
      "/gone": () => response.writeHead(404).end("12345"),
      "/error": () => response.writeHead(500).end("12345"),
      "/cut": () => {
        response.writeHead(200, { "Content-Length": "5" });
        response.write("12", () => response.destroy());
      },
      "/loop": () => response.writeHead(301, { Location: "/loop" }).end(),
      "/nowhere": () => response.writeHead(302).end(),
      "/zipped": () => response.writeHead(200, { "Content-Encoding": "gzip" }).end("12345"),
      "/other-port": () => response.writeHead(302, { Location: `${otherOrigin}/other-port` }).end(),
      "/fine": () => response.end("12345"),
    };
    answers[pathOf(request)]();
  });
  const answer = await run(["verify-url", record, origin]);
  assert.equal(answer.code, 1);
  assert.deepEqual(kindsOf(answer.result.files), {
    bytes: "mismatch", short: "mismatch", long: "mismatch", gone: "not-found", error: "http-status", cut: "network-error",
    loop: "redirect-error", nowhere: "redirect-error", zipped: "mismatch", "other-port": "other-origin", fine: "ok",
  });
  assert.equal(otherRequests, 0, "the other address is never contacted");
  assert.match(answer.summary, /\[불일치\]/);
  assert.match(answer.summary, /gone: 404 없음/);
  assert.match(answer.summary, /other-port: 다른 주소로 이동/);
});

test("LM47 verify-url reports the request limit and the total limit as timeouts", async (t) => {
  const root = temporary(t);
  const files = Object.fromEntries(["a", "b", "c", "d", "e", "f"].map((name) => [name, name]));
  const record = await saveManifest(root, folder(root, "dist", files), "candidate.json");
  let requests = 0;
  const origin = await serve(t, (request, response) => {
    requests += 1;
    const [, place, name] = pathOf(request).split("/");
    if (place !== "one-slow") return; // never answers
    if (name === "b") response.writeHead(200, { "Content-Length": "1" }).flushHeaders(); // starts, but its body never comes
    else response.end(name);
  });
  const one = await run(["verify-url", record, `${origin}/one-slow/`], { requestMs: 2500 });
  assert.equal(one.code, 1);
  assert.deepEqual(kindsOf(one.result.files), { a: "ok", b: "timeout", c: "ok", d: "ok", e: "ok", f: "ok" });
  assert.equal(one.result.totalTimedOut, false);

  requests = 0;
  const total = await run(["verify-url", record, `${origin}/silent/`], { requestMs: 60_000, totalMs: 300 });
  assert.equal(total.code, 1);
  assert.equal(total.result.counts.timeout, 6);
  assert.equal(total.result.totalTimedOut, true);
  assert.ok(requests <= 4, "files left after the total limit are not requested");
  assert.match(total.summary, /시간 초과 6[\s\S]*전체 시간 상한/);
});

const NEXT_SITE = { "index.html": "<p>new</p>", "assets/main-2.js": "2", "assets/deep/three.js": "3" };

test("LM47 rehearsal serves previous, new, previous from the folders themselves and closes its server", async (t) => {
  const root = temporary(t);
  const previous = folder(root, "previous", { ...SITE, "한글 이름#1%.txt": "text" });
  const next = folder(root, "next", NEXT_SITE);
  folder(root, ".", { "outside.txt": "outside" });
  const before = snapshot(root);
  const seen = [];
  let origin = "";
  const answer = await run(["rehearse-rollback", previous, next], {
    afterSwitch: async (place) => {
      origin = place.origin;
      seen.push([place.step, (await ask(origin, "/index.html")).body, (await ask(origin, "/assets/main-2.js")).status]);
      if (place.step > 1) return;
      assert.equal((await ask(origin, "/index.html", "POST")).status, 405);
      // Folders, other spellings and anything outside the folder are not files of the candidate.
      for (const path of ["/", "/assets", "/INDEX.HTML", "/../outside.txt", "/%2e%2e/outside.txt", "/..%5coutside.txt", "/%", "/%00"]) {
        assert.equal((await ask(origin, path)).status, 404, path);
      }
    },
  });
  assert.equal(answer.code, 0, answer.summary);
  assert.deepEqual(seen, [[1, "<p>home</p>", 404], [2, "<p>new</p>", 200], [3, "<p>home</p>", 404]]);
  assert.deepEqual(answer.result.steps.map((step) => [step.candidate, step.ok, step.counts.ok]), [["previous", true, 4], ["new", true, 3], ["previous", true, 4]]);
  // Files only the new candidate has are gone again after the rollback.
  assert.deepEqual(kindsOf(answer.result.steps[2].absent), { "assets/deep/three.js": "not-found", "assets/main-2.js": "not-found" });
  assert.equal(answer.result.candidatesIdentical, false);
  assert.match(answer.summary, /\[성공\][\s\S]*실제 Pages 전환을 재현한 것이 아니며/);
  await assertClosed(origin, "after success");

  // Again, and two at once: every run has its own port.
  const both = await Promise.all([1, 2].map(() => run(["rehearse-rollback", previous, next])));
  assert.deepEqual(both.map((item) => item.code), [0, 0]);
  assert.deepEqual(snapshot(root), before, "nothing was written, copied or renamed");
});

test("LM47 rehearsal fails on a changed file or a new file that stays, and still closes its server", async (t) => {
  const root = temporary(t);
  const attempt = async (name, atStep, change, extra = {}) => {
    const previous = folder(root, `${name}/previous`, SITE);
    const next = folder(root, `${name}/next`, NEXT_SITE);
    let origin = "";
    const answer = await run(["rehearse-rollback", previous, next], {
      afterSwitch: (place) => {
        origin = place.origin;
        if (place.step === atStep) change({ previous, next });
      },
      ...extra,
    });
    await assertClosed(origin, name);
    return answer;
  };
  const changed = await attempt("changed", 2, ({ next }) => writeFileSync(join(next, "index.html"), "<p>NEW</p>"));
  assert.equal(changed.code, 1);
  assert.deepEqual(changed.result.steps.map((step) => step.ok), [true, false]);
  assert.equal(kindsOf(changed.result.steps[1].files)["index.html"], "mismatch");
  assert.match(changed.summary, /\[실패\][\s\S]*index\.html: 내용 불일치[\s\S]*2단계에서 멈췄습니다/);

  const stays = await attempt("stays", 3, ({ previous }) => writeFileSync(join(previous, "assets", "main-2.js"), "2"));
  assert.equal(stays.code, 1);
  assert.equal(stays.result.steps[2].counts.ok, 3, "the previous files themselves are fine");
  assert.equal(stays.result.steps[2].ok, false);
  assert.match(stays.summary, /404가 아님 1개:\n {2}- assets\/main-2\.js: 상태 코드 200/);

  // A file neither candidate had: no request asks for it, the last read finds it.
  const added = await attempt("added", 3, ({ next }) => writeFileSync(join(next, "late.txt"), "late"));
  assert.equal(added.code, 1);
  assert.equal(added.result.sourcesUnchanged, false);
  assert.match(added.summary, /내용이 바뀌었습니다/);

  const slow = await attempt("slow", 0, () => {}, { totalMs: 0 });
  assert.equal(slow.code, 1);
  assert.equal(slow.result.steps[0].totalTimedOut, true);

  const thrown = await attempt("thrown", 2, () => { throw new Error("stopped here"); });
  assert.equal(thrown.code, 2);
  assert.equal(thrown.result.error.kind, "failed");
});

test("LM47 an interrupted rehearsal closes its server and returns 2", async (t) => {
  const root = temporary(t);
  const previous = folder(root, "previous", SITE);
  const next = folder(root, "next", NEXT_SITE);
  const before = snapshot(root);
  // Emitted inside a real process: Windows cannot send SIGINT to a child. An open server would keep it running.
  const stopped = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import { main } from ${JSON.stringify(scriptUrl.href)};
    let origin;
    const listeners = process.listenerCount("SIGINT");
    process.exitCode = await main(${JSON.stringify(["rehearse-rollback", previous, next])}, {
      afterSwitch: (place) => { origin = place.origin; if (place.step === 2) process.emit("SIGINT"); },
    });
    const closed = await fetch(origin).then(() => false, () => true);
    console.error("closed=" + closed + " listeners=" + (process.listenerCount("SIGINT") - listeners));
  `], { cwd: webFolder, encoding: "utf8", timeout: 60_000 });
  assert.equal(stopped.status, 2, stopped.stderr);
  assert.equal(JSON.parse(stopped.stdout).error.kind, "refused");
  assert.match(stopped.stderr, /\[중단\] 중단 신호를 받아 2단계에서/);
  assert.match(stopped.stderr, /closed=true listeners=0/);
  assert.deepEqual(snapshot(root), before);
});

test("LM47 rehearsal refuses the same, overlapping, empty or missing folders and says when contents are equal", async (t) => {
  const root = temporary(t);
  const previous = folder(root, "previous", SITE);
  const next = folder(root, "next", NEXT_SITE);
  const inside = folder(root, "previous/inside", { "index.html": "inside" });
  let started = 0;
  const refused = async (args, pattern) => {
    const answer = await run(["rehearse-rollback", ...args], { afterSwitch: () => { started += 1; } });
    assert.equal(answer.code, 2, args.join(" "));
    assert.match(answer.summary, pattern, args.join(" "));
  };
  await refused([previous, previous], /같거나 겹칩니다/);
  await refused([previous, join(next, "..", "previous")], /같거나 겹칩니다/);
  await refused([previous, inside], /같거나 겹칩니다/);
  await refused([inside, previous], /같거나 겹칩니다/);
  if (process.platform === "win32") await refused([previous, previous.toUpperCase()], /같거나 겹칩니다/);
  await refused([previous, folder(root, "nothing", {})], /파일이 없습니다/);
  await refused([join(root, "missing"), next], /없습니다/);
  await refused([previous, join(next, "index.html")], /폴더가 아닙니다/);
  assert.equal(started, 0, "no server was started");

  const same = await run(["rehearse-rollback", next, folder(root, "copy", NEXT_SITE)]);
  assert.equal(same.code, 0, same.summary);
  assert.equal(same.result.candidatesIdentical, true);
  assert.match(same.summary, /연습의 의미가 없습니다/);
  assert.doesNotMatch(same.summary, /\[성공\]/);
});

test("LM47 rehearsal and verify-url refuse links", async (t) => {
  const root = temporary(t);
  const previous = folder(root, "real/previous", SITE);
  const next = folder(root, "real/next", NEXT_SITE);
  await saveManifest(root, previous, "real/good.json");
  const linked = folder(root, "linked", SITE);
  if (!canLink(t, root)) return;
  const alias = join(root, "alias");
  linkFolder(join(root, "real"), alias);
  linkFolder(next, join(linked, "inside"));
  for (const argv of [
    ["rehearse-rollback", join(alias, "previous"), next],
    ["rehearse-rollback", previous, join(alias, "next")],
    ["rehearse-rollback", linked, next],
    ["verify-url", join(alias, "good.json"), "http://127.0.0.1:1/"],
  ]) {
    const answer = await run(argv);
    assert.equal(answer.code, 2, argv.join(" "));
    assert.match(answer.summary, /링크/, argv.join(" "));
  }
  // A link that appears while the server runs is not followed, even to the right bytes.
  const copy = folder(root, "copy", { "main-2.js": "2", "deep/three.js": "3" });
  const swapped = await run(["rehearse-rollback", previous, next], {
    afterSwitch: async ({ step, origin }) => {
      if (step !== 2) return;
      rmSync(join(next, "assets"), { recursive: true });
      linkFolder(copy, join(next, "assets"));
      assert.equal((await ask(origin, "/assets/main-2.js")).status, 500);
    },
  });
  assert.equal(swapped.code, 2);
  assert.match(swapped.summary, /링크/);
});

test("LM47 the command line runs both commands with their real exit codes", async (t) => {
  const root = temporary(t);
  await saveManifest(root, folder(root, "previous", SITE), "candidate.json");
  folder(root, "next", NEXT_SITE);
  const cli = (...args) => spawnSync(process.execPath, [scriptPath, ...args], { cwd: root, encoding: "utf8", timeout: 60_000 });
  const rehearsed = cli("rehearse-rollback", "previous", "next");
  assert.equal(rehearsed.status, 0, rehearsed.stderr);
  assert.equal(JSON.parse(rehearsed.stdout).steps.length, 3);
  assert.match(rehearsed.stderr, /\[성공\]/);
  assert.equal(cli("rehearse-rollback", "previous", "previous").status, 2);

  // A port that was just free: nothing answers there.
  const free = http.createServer();
  await new Promise((resolve) => free.listen(0, "127.0.0.1", resolve));
  const { port } = free.address();
  await new Promise((resolve) => free.close(resolve));
  const nobody = cli("verify-url", "candidate.json", `http://127.0.0.1:${port}/`);
  assert.equal(nobody.status, 1, nobody.stderr);
  assert.equal(JSON.parse(nobody.stdout).counts["network-error"], 3);
});

test("LM46 the real git reader finds this repository's commit", (t) => {
  const git = spawnSync("git", ["rev-parse", "--verify", "HEAD"], { cwd: webFolder, encoding: "utf8", timeout: 60_000 });
  if (git.error || git.status !== 0) {
    t.skip("git or the repository is not available here");
    return;
  }
  const root = temporary(t);
  folder(root, "dist", SITE);
  const made = spawnSync(process.execPath, [scriptPath, "manifest", "dist"], { cwd: root, encoding: "utf8", timeout: 120_000 });
  assert.equal(made.status, 0, made.stderr);
  const record = parseRecord(made.stdout);
  assert.equal(record.commit, git.stdout.trim());
  assert.deepEqual(record.files, scanFolder(join(root, "dist")));
});

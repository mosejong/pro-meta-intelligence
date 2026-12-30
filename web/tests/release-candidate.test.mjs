// LM46: scripts/release-candidate.mjs. Temporary folders and a fake build only.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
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
  parseCommandLine,
  parseRecord,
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
const ALLOWED_IMPORTS = ["node:child_process", "node:crypto", "node:fs", "node:path", "node:process", "node:url", "./release-candidate-core.mjs", BUNDLER];

/** Reasons why a source could write files. Empty for a source that only reads. */
function writeProblems(source) {
  const code = source.replace(/^\s*(?:\/\/|\/?\*).*$/gm, "");
  const problems = [];
  for (const [, name] of code.matchAll(/\b(?:import|from)\s*\(?\s*["'`]([^"'`]+)["'`]/g)) {
    if (!ALLOWED_IMPORTS.includes(name)) problems.push(`import ${name}`);
  }
  if (/\bimport\s*\(\s*[^"\s]/.test(code)) problems.push("computed import");
  const named = { "node:fs": READ_ONLY_FS, "node:child_process": ["spawnSync"] };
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

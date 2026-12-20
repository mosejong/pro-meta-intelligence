// LM41e: a default e2e run writes screenshots to the Git-ignored scratch folder; only PMI_UPDATE_CAPTURES=1
// writes the tracked record captures under docs/captures. Every capture file goes through saveCapture.
// These tests use temporary roots only (never the repository folders) and pass `env` explicitly, except the one
// test that checks the process.env default and restores it afterwards.
import test from "node:test";
import assert from "node:assert/strict";
import {
  existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  CAPTURE_UPDATE_ENV, DEFAULT_ROOTS, SCRATCH_FOLDER, captureDir, captureMode, saveCapture,
} from "./e2e/capture-dir.mjs";

const tests = dirname(fileURLToPath(import.meta.url));
const web = join(tests, "..");
const repo = join(web, "..");
const RECORD = { [CAPTURE_UPDATE_ENV]: "1" };
const SCRATCH = {};
const dirLink = process.platform === "win32" ? "junction" : "dir";
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff, 0x0d, 0x0a]);

function tempRoots(t) {
  const top = mkdtempSync(join(tmpdir(), "lm41e-"));
  t.after(() => rmSync(top, { recursive: true, force: true }));
  const roots = { web: join(top, "web"), docs: join(top, "docs") };
  mkdirSync(roots.web); mkdirSync(roots.docs);
  return roots;
}

/** A record folder holding one tracked-looking file, plus its bytes. */
function recordFile(roots, name, file) {
  const dir = join(roots.docs, "captures", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, file), PNG);
  return join(dir, file);
}

const noTemp = dir => assert.deepEqual(readdirSync(dir).filter(name => name.endsWith(".tmp")), [], `no temporary file left in ${dir}`);

test("LM41e captureMode: scratch unless PMI_UPDATE_CAPTURES is exactly 1; other values throw", () => {
  assert.equal(CAPTURE_UPDATE_ENV, "PMI_UPDATE_CAPTURES");
  // Explicit objects only (review F2/F9): the process.env default is checked in its own test below.
  for (const env of [null, {}, { [CAPTURE_UPDATE_ENV]: "" }, { [CAPTURE_UPDATE_ENV]: "0" }, { OTHER: "1" }]) {
    assert.equal(captureMode(env), "scratch", JSON.stringify(env));
  }
  assert.equal(captureMode(RECORD), "record");
  for (const value of ["true", "yes", " 1", "1 ", "01", "2", "-1", "NaN", "Infinity", 1, true, Number.NaN, null]) {
    assert.throws(() => captureMode({ [CAPTURE_UPDATE_ENV]: value }), /PMI_UPDATE_CAPTURES must be "1"/, String(value));
  }
  assert.throws(() => captureMode({ [CAPTURE_UPDATE_ENV]: "x".repeat(5000) }),
    error => error.message.length < 200, "long values are cut in the message");
});

test("LM41e captureMode and captureDir read process.env when no env is given (restored afterwards)", t => {
  const had = Object.prototype.hasOwnProperty.call(process.env, CAPTURE_UPDATE_ENV);
  const before = process.env[CAPTURE_UPDATE_ENV];
  const roots = tempRoots(t);
  try {
    delete process.env[CAPTURE_UPDATE_ENV];
    assert.equal(captureMode(), "scratch");
    assert.ok(fileURLToPath(captureDir("2026-11-30-solo-resume", { roots })).startsWith(join(roots.web, SCRATCH_FOLDER)));
    process.env[CAPTURE_UPDATE_ENV] = "1";
    assert.equal(captureMode(), "record");
    assert.ok(fileURLToPath(captureDir("2026-11-30-solo-resume", { roots })).startsWith(join(roots.docs, "captures")));
    process.env[CAPTURE_UPDATE_ENV] = "true";
    assert.throws(() => captureMode(), /must be "1"/);
  } finally {
    if (had) process.env[CAPTURE_UPDATE_ENV] = before; else delete process.env[CAPTURE_UPDATE_ENV];
  }
});

test("LM41e captureDir: default goes to web/test-results-captures, never docs; record goes to docs/captures", t => {
  const roots = tempRoots(t);
  const scratch = captureDir("2026-11-30-solo-resume", { env: SCRATCH, roots });
  assert.ok(scratch.href.endsWith("/"), "folder URL keeps a trailing slash");
  assert.equal(fileURLToPath(scratch), join(roots.web, SCRATCH_FOLDER, "2026-11-30-solo-resume") + (process.platform === "win32" ? "\\" : "/"));
  assert.ok(existsSync(join(roots.web, SCRATCH_FOLDER, "2026-11-30-solo-resume")));
  assert.deepEqual(readdirSync(roots.docs), [], "a default run creates nothing under docs");

  const record = captureDir("2026-11-30-solo-resume", { env: RECORD, roots });
  assert.ok(fileURLToPath(record).startsWith(join(roots.docs, "captures", "2026-11-30-solo-resume")));
  assert.throws(() => captureDir("2026-11-30-solo-resume", { env: { [CAPTURE_UPDATE_ENV]: "true" }, roots }), /must be "1"/);
});

test("LM41e saveCapture in a default run writes the scratch file and leaves the same-named record file byte for byte", t => {
  const roots = tempRoots(t);
  const tracked = recordFile(roots, "2026-12-01-solo-journey", "desktop-1-teams.png");
  const folder = captureDir("2026-12-01-solo-journey", { env: SCRATCH, roots });
  const png = Buffer.from([1, 2, 3, 0x0d, 0x0a]);
  const json = "{\r\n  \"log\": []\n}\n";
  // Run twice (re-run): the scratch file is replaced, the record file is not touched.
  for (let run = 0; run < 2; run++) {
    assert.equal(fileURLToPath(saveCapture(folder, "desktop-1-teams.png", png)), join(fileURLToPath(folder), "desktop-1-teams.png"));
    saveCapture(folder, "desktop-observations.json", json);
  }
  assert.deepEqual(readFileSync(join(fileURLToPath(folder), "desktop-1-teams.png")), png);
  assert.deepEqual(readFileSync(join(fileURLToPath(folder), "desktop-observations.json")), Buffer.from(json), "text bytes kept (CRLF)");
  assert.deepEqual(readFileSync(tracked), PNG);
  assert.deepEqual(readdirSync(dirname(tracked)), ["desktop-1-teams.png"]);
  noTemp(fileURLToPath(folder));
});

test("LM41e saveCapture with PMI_UPDATE_CAPTURES=1 replaces the record file (explicit update) without temp files", t => {
  const roots = tempRoots(t);
  const tracked = recordFile(roots, "2026-11-29-run-fixed-input", "desktop-fixed-input.png");
  writeFileSync(join(dirname(tracked), "keep-me.png"), PNG);
  const folder = captureDir("2026-11-29-run-fixed-input", { env: RECORD, roots });
  saveCapture(folder, "desktop-fixed-input.png", new Uint8Array([9, 9, 9]));
  assert.deepEqual(readFileSync(tracked), Buffer.from([9, 9, 9]));
  assert.deepEqual(readFileSync(join(dirname(tracked), "keep-me.png")), PNG, "other record files are left alone");
  noTemp(dirname(tracked));
});

test("LM41e saveCapture never writes through a hard or symbolic link at the target name (review F1)", t => {
  const roots = tempRoots(t);
  const tracked = recordFile(roots, "2026-11-30-solo-resume", "desktop-blue-1-offer.png");
  const folder = captureDir("2026-11-30-solo-resume", { env: SCRATCH, roots });
  const dir = fileURLToPath(folder);
  // Hard link (works without extra rights on NTFS and POSIX): the rename replaces the entry, the record stays.
  linkSync(tracked, join(dir, "desktop-blue-1-offer.png"));
  saveCapture(folder, "desktop-blue-1-offer.png", Buffer.from([7]));
  assert.deepEqual(readFileSync(tracked), PNG, "hard-linked record file unchanged");
  assert.deepEqual(readFileSync(join(dir, "desktop-blue-1-offer.png")), Buffer.from([7]));
  // A directory at the target name is refused before anything is written.
  mkdirSync(join(dir, "desktop-red-1-offer.png"));
  assert.throws(() => saveCapture(folder, "desktop-red-1-offer.png", PNG), /link or not a regular file/);
  noTemp(dir);
  // Symbolic link to the record file: refused (needs symlink rights on Windows; skipped there without them).
  try {
    symlinkSync(tracked, join(dir, "mobile-width-blue-1-offer.png"), "file");
  } catch (error) {
    t.diagnostic(`file symbolic link part skipped (${error.code})`);
    return;
  }
  assert.throws(() => saveCapture(folder, "mobile-width-blue-1-offer.png", Buffer.from([8])), /link or not a regular file/);
  assert.deepEqual(readFileSync(tracked), PNG, "symlinked record file unchanged");
  noTemp(dir);
});

test("LM41e saveCapture re-checks the folder: swapped for a link into the record folder after captureDir, it refuses (review F1/F4)", t => {
  const roots = tempRoots(t);
  const tracked = recordFile(roots, "2026-11-30-solo-resume", "desktop-blue-1-offer.png");
  const folder = captureDir("2026-11-30-solo-resume", { env: SCRATCH, roots });
  const plain = fileURLToPath(folder).replace(/[\\/]$/, "");
  renameSync(plain, `${plain}-moved`);
  try {
    symlinkSync(dirname(tracked), plain, dirLink);
  } catch (error) {
    t.skip(`cannot create a directory link here (${error.code})`);
    return;
  }
  assert.throws(() => saveCapture(folder, "desktop-blue-1-offer.png", Buffer.from([5])), /resolves outside its root/);
  assert.deepEqual(readFileSync(tracked), PNG);
  assert.deepEqual(readdirSync(dirname(tracked)), ["desktop-blue-1-offer.png"], "no file or temp file was added to the record folder");
});

test("LM41e saveCapture removes only its own temporary file when the write fails part-way and keeps the target (review F13/F15/F19)", t => {
  const roots = tempRoots(t);
  const tracked = recordFile(roots, "2026-11-29-run-fixed-input", "desktop-fixed-input.png");
  const folder = captureDir("2026-11-29-run-fixed-input", { env: RECORD, roots });
  const dir = dirname(tracked);
  const foreign = join(dir, ".desktop-fixed-input.png.1.other-writer.tmp");
  writeFileSync(foreign, "someone else's temporary file");
  const tempsBesides = () => readdirSync(dir).filter(name => name.endsWith(".tmp") && join(dir, name) !== foreign);
  // Disk full after half the bytes: the half-written temporary file is removed, the record file is unchanged.
  const partial = (fd, bytes) => {
    writeFileSync(fd, bytes.subarray(0, 2));
    throw Object.assign(new Error("simulated ENOSPC"), { code: "ENOSPC" });
  };
  assert.throws(() => saveCapture(folder, "desktop-fixed-input.png", Buffer.from([1, 2, 3, 4]), { write: partial }), /simulated ENOSPC/);
  assert.deepEqual(readFileSync(tracked), PNG);
  assert.deepEqual(tempsBesides(), []);
  // Failure after the write (before the re-check and right before the rename): same result.
  for (const at of ["written", "checked"]) {
    const stage = name => { if (name === at) throw new Error(`simulated failure at ${at}`); };
    assert.throws(() => saveCapture(folder, "desktop-fixed-input.png", Buffer.from([1]), { stage }), new RegExp(at));
    assert.deepEqual(readFileSync(tracked), PNG, at);
    assert.deepEqual(tempsBesides(), [], at);
  }
  assert.equal(readFileSync(foreign, "utf8"), "someone else's temporary file", "another writer's temporary file is left alone");
});

test("LM41e saveCapture: an exclusive-create clash (EEXIST) removes nothing and leaves the target (review F24/F28)", t => {
  const roots = tempRoots(t);
  const tracked = recordFile(roots, "2026-11-29-run-fixed-input", "desktop-fixed-input.png");
  const folder = captureDir("2026-11-29-run-fixed-input", { env: RECORD, roots });
  let clashed;
  // Another writer takes the very same temporary name just before the create.
  const stage = (name, temp) => { if (name === "before-open") { clashed = temp; writeFileSync(temp, "other writer"); } };
  assert.throws(() => saveCapture(folder, "desktop-fixed-input.png", Buffer.from([1]), { stage }), error => error.code === "EEXIST");
  assert.equal(readFileSync(clashed, "utf8"), "other writer", "the other writer's file is not removed");
  assert.deepEqual(readFileSync(tracked), PNG);
});

test("LM41e saveCapture folder swap just before the create: refused, and a swap put back after the create is detected (review F22/F23/F26)", t => {
  for (const restore of [false, true]) {
    const label = restore ? "swapped and put back" : "swapped";
    const roots = tempRoots(t);
    const tracked = recordFile(roots, "2026-11-30-solo-resume", "desktop-blue-1-offer.png");
    const record = dirname(tracked);
    const folder = captureDir("2026-11-30-solo-resume", { env: SCRATCH, roots });
    const plain = fileURLToPath(folder).replace(/[\\/]$/, "");
    try {
      symlinkSync(record, join(roots.web, "probe-link"), dirLink); // left in the temporary root, removed with it
    } catch (error) {
      t.skip(`cannot create a directory link here (${error.code})`);
      return;
    }
    const stage = name => {
      if (name === "before-open") {
        renameSync(plain, `${plain}-moved`);
        symlinkSync(record, plain, dirLink);
      } else if (name === "created" && restore) {
        unlinkSync(plain); // removes the link only
        renameSync(`${plain}-moved`, plain);
      }
    };
    assert.throws(() => saveCapture(folder, "desktop-blue-1-offer.png", Buffer.from([5]), { stage }),
      restore ? /created outside the checked folder and may remain there/ : /resolves outside its root/, label);
    assert.deepEqual(readFileSync(tracked), PNG, `${label}: record file unchanged`);
    const strays = readdirSync(record).filter(name => name.endsWith(".tmp"));
    // Not put back: the temporary file is removed through the link. Put back: known limit, one stray
    // temporary file stays in the record folder (it cannot be reached any more) and the error says so.
    assert.equal(strays.length, restore ? 1 : 0, `${label}: temporary files in the record folder`);
    assert.deepEqual(readdirSync(record).filter(name => !name.endsWith(".tmp")), ["desktop-blue-1-offer.png"], label);
    if (restore) noTemp(plain);
  }
});

test("LM41e saveCapture mid-write folder swap: swapped after the write or right before the rename, the record file is not replaced (review F16/F20)", t => {
  for (const at of ["written", "checked"]) {
    const roots = tempRoots(t);
    const tracked = recordFile(roots, "2026-11-30-solo-resume", "desktop-blue-1-offer.png");
    const folder = captureDir("2026-11-30-solo-resume", { env: SCRATCH, roots });
    const plain = fileURLToPath(folder).replace(/[\\/]$/, "");
    const probe = join(roots.web, "probe-link");
    try {
      symlinkSync(dirname(tracked), probe, dirLink); // left in the temporary root, removed with it
    } catch (error) {
      t.skip(`cannot create a directory link here (${error.code})`);
      return;
    }
    const stage = name => {
      if (name !== at) return;
      renameSync(plain, `${plain}-moved`);
      symlinkSync(dirname(tracked), plain, dirLink);
    };
    // "written": the re-check sees the link and refuses. "checked": the rename looks for the temporary file
    // through the new link, does not find it and fails.
    assert.throws(() => saveCapture(folder, "desktop-blue-1-offer.png", Buffer.from([5]), { stage }), Error, at);
    assert.deepEqual(readFileSync(tracked), PNG, at);
    assert.deepEqual(readdirSync(dirname(tracked)), ["desktop-blue-1-offer.png"], `${at}: nothing added to the record folder`);
    // Known limit: the temporary file stays in the moved-away scratch folder (it cannot be reached through the link).
    assert.equal(readdirSync(`${plain}-moved`).filter(name => name.endsWith(".tmp")).length, 1, at);
  }
});

test("LM41e saveCapture: two writers of the same name interleaved leave one complete file and no temporary files (review F16)", t => {
  const roots = tempRoots(t);
  const folder = captureDir("2026-12-01-solo-journey", { env: SCRATCH, roots });
  const dir = fileURLToPath(folder);
  const first = Buffer.alloc(4096, 1);
  const second = Buffer.alloc(8192, 2);
  // The second writer (for example another e2e process) finishes between the first one's check and rename.
  const stage = name => { if (name === "checked") saveCapture(folder, "desktop-1-teams.png", second); };
  saveCapture(folder, "desktop-1-teams.png", first, { stage });
  assert.deepEqual(readFileSync(join(dir, "desktop-1-teams.png")), first, "the last rename wins with complete bytes");
  noTemp(dir);
});

test("LM41e captureDir refuses a scratch folder or named folder that is a link into docs/captures", t => {
  const roots = tempRoots(t);
  const docsCaptures = join(roots.docs, "captures");
  mkdirSync(docsCaptures, { recursive: true });
  try {
    symlinkSync(docsCaptures, join(roots.web, SCRATCH_FOLDER), dirLink);
  } catch (error) {
    t.skip(`cannot create a directory link here (${error.code})`);
    return;
  }
  assert.throws(() => captureDir("2026-11-30-solo-resume", { env: SCRATCH, roots }), /resolves outside its root/);
  assert.deepEqual(readdirSync(docsCaptures), [], "nothing was created through the link");

  const roots2 = tempRoots(t);
  const target = join(roots2.docs, "elsewhere");
  mkdirSync(target);
  mkdirSync(join(roots2.web, SCRATCH_FOLDER));
  symlinkSync(target, join(roots2.web, SCRATCH_FOLDER, "2026-11-30-solo-resume"), dirLink);
  assert.throws(() => captureDir("2026-11-30-solo-resume", { env: SCRATCH, roots: roots2 }), /resolves outside its root/);
});

test("LM41e captureDir and saveCapture reject bad names, foreign folders and empty or non-byte data", t => {
  const roots = tempRoots(t);
  const longest = `2026-11-30-${"a".repeat(80 - 11)}`;
  assert.equal(longest.length, 80);
  assert.ok(captureDir(longest, { env: SCRATCH, roots }).href.endsWith(`/${longest}/`), "exactly 80 characters is allowed");
  for (const name of ["", "..", "../x", "2026-11-30", "2026-11-30-", "2026-11-30-a/b", "2026-11-30-a\\b", "2026-11-30-A",
    "2026-11-30-a..b", "x-2026-11-30-a", `${longest}a`, null, undefined, 20261130, ["2026-11-30-a"]]) {
    assert.throws(() => captureDir(name, { env: SCRATCH, roots }), /capture folder name must look like/, String(name));
  }
  assert.throws(() => captureDir("2026-11-30-a", { env: SCRATCH, roots: { web: "", docs: roots.docs } }), /capture root .* missing/);

  const folder = captureDir("2026-11-30-a", { env: SCRATCH, roots });
  const dir = fileURLToPath(folder);
  for (const foreign of [pathToFileURL(join(roots.docs, "captures", "2026-11-30-a") + "/"), dir, folder.href, null]) {
    assert.throws(() => saveCapture(foreign, "a.png", PNG), /folder URL returned by captureDir/, String(foreign));
  }
  const fileLongest = `${"a".repeat(116)}.png`;
  assert.equal(fileLongest.length, 120);
  saveCapture(folder, fileLongest, PNG);
  for (const file of ["", "../a.png", "a/b.png", "a\\b.png", ".a.png", "a..png", "a.txt", "a.png.tmp", "a b.png",
    `a${fileLongest}`, null, 5]) {
    assert.throws(() => saveCapture(folder, file, PNG), /capture file name must be/, String(file));
  }
  for (const data of ["", Buffer.alloc(0), null, undefined, 42, Number.NaN, { length: 3 }, [1, 2]]) {
    assert.throws(() => saveCapture(folder, "b.png", data), /capture data must be/, String(data));
  }
  assert.deepEqual(readdirSync(dir), [fileLongest]);
  assert.deepEqual(readdirSync(roots.docs), []);
});

test("LM41e every e2e spec writes captures only through captureDir/saveCapture and the scratch folder is Git-ignored", () => {
  assert.equal(DEFAULT_ROOTS.web, web);
  assert.equal(DEFAULT_ROOTS.docs, join(repo, "docs"));
  const e2e = join(tests, "e2e");
  const users = [];
  for (const name of readdirSync(e2e).filter(file => file.endsWith(".spec.mjs"))) {
    const text = readFileSync(join(e2e, name), "utf8");
    assert.ok(!text.includes("docs/captures"), `${name} still names docs/captures directly`);
    if (!text.includes("captureDir(")) continue;
    users.push(name);
    assert.match(text, /import \{ captureDir, saveCapture \} from "\.\/capture-dir\.mjs";/, name);
    assert.match(text, /saveCapture\(/, name);
    // Review F1/F8/F18: a spec that keeps captures may pass a screenshot `path` only into Playwright's own
    // per-test output folder (`testInfo.outputPath(...)`, e.g. draft-room); any other path is refused.
    for (const [call] of text.matchAll(/screenshot\(\{[^}]*\}/g)) {
      if (!/\bpath\b/.test(call)) continue;
      assert.match(call, /\bpath\s*:\s*(?:testInfo|info|test\.info\(\))\.outputPath\(/, `${name} passes a screenshot path outside testInfo.outputPath: ${call}`);
    }
    assert.doesNotMatch(text, /\bwriteFile(Sync)?\(|\bmkdir(Sync)?\(/, `${name} writes files directly`);
  }
  assert.deepEqual(users.sort(), [
    "change-pick-compare.spec.mjs", "draft-comparison-library.spec.mjs", "draft-pool-candidates.spec.mjs",
    "draft-room.spec.mjs", "experiment-fixed-input.spec.mjs", "mixed-result-copy.spec.mjs", "mixed-season-run.spec.mjs",
    "observation-continue.spec.mjs", "roster-observation-context-core.spec.mjs", "series-position-history.spec.mjs",
    "simulation-position-suggestion.spec.mjs", "solo-release-journey.spec.mjs", "solo-resume.spec.mjs",
  ]);
  const ignore = readFileSync(join(repo, ".gitignore"), "utf8").split(/\r?\n/);
  assert.ok(ignore.includes("web/test-results-*/"), `.gitignore covers web/${SCRATCH_FOLDER}/`);
});

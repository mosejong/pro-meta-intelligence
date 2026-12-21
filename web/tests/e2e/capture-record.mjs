import { constants } from "node:fs";
import { copyFile, lstat, mkdir, readFile, readdir, realpath, rename, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

// LM41a (대표 결정 8, 교차 검수 1차 F1/F2/F7, 2차 F11/F15/F16) and LM41a2 (3차): copy what one E2E run produced into
// a folder of its own for the 대표. Nothing that exists is ever replaced or deleted, and nothing is written outside
// `root`:
//   recordRun(baseDir, runName, { anchor, root, texts, files, meta, io })
//     anchor   the trusted starting point inside the project (the app spec passes the repository root). It must be
//              a real directory itself (lstat: not a link or junction). Only folders ABOVE the anchor are trusted
//              without a check; realpath is applied to the anchor alone, after that lstat.
//     root     the allowed record root: the anchor or below it (after path.resolve), else RecordPathError. Every
//              component from the anchor down to root must already exist and is lstat-checked one by one BEFORE any
//              realpath of root is taken: a symbolic link, a Windows junction (Node reports both as symbolic links)
//              or a non-directory → RecordPathError. (LM41a checked root alone and then accepted realpath(root), so a
//              plain folder reached through a junction above it was accepted — 3차 지적.) Nothing is created on
//              this part of the path.
//     baseDir  the record folder: root or below it (after path.resolve), else RecordPathError before anything is
//              created. Every component from root down to baseDir is created one by one (non-recursive) and checked
//              with lstat in the same way.
//     runName  a new sub-folder name (SAFE_NAME), created with a non-recursive mkdir: a folder that already exists —
//              an earlier run, or a concurrent run that took the name first — rejects with EEXIST before any file is
//              written. Its realpath must equal realpath(anchor) + the checked relative path (RecordPathError if
//              not; this catches a component swapped for a link after it was checked, but the run folder was then
//              already made where the swapped link pointed — the check is not atomic).
//     texts    { name: string body }; files: Map(name → source path). Every name is a SAFE_NAME, not
//              COMPLETE_MANIFEST nor its temp name, and used once across both. Files are copied with COPYFILE_EXCL,
//              texts written with flag "wx" (both fail instead of replacing).
//     meta     a plain object merged into the manifest. io: { writeFile, rename } used for the manifest only
//              (tests inject a failure there; defaults are node:fs/promises).
//     The manifest ({ ...meta, completedAt, files }) is written fully to MANIFEST_TEMP and then renamed to
//     COMPLETE_MANIFEST as the very last step, so a run folder is complete only when readCompleteRun accepts it. A
//     folder that stopped part-way is left as it is for diagnosis. Bad arguments → TypeError before anything is
//     created; every file-system error is rethrown unchanged (never swallowed; a missing anchor or root → ENOENT).
//   readCompleteRun(dir) → the manifest when COMPLETE_MANIFEST is valid JSON with a completedAt string and a files
//     array equal to the other files in the folder (sorted); otherwise it throws (IncompleteRunError, or the
//     file-system / JSON error).
//   runFolderName(date, pid)  "run-<ISO time with : and . as ->-p<pid>", e.g. run-2026-12-20T01-02-03-004Z-p42.
export const COMPLETE_MANIFEST = "complete.json";
export const MANIFEST_TEMP = "complete.json.partial";
export const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export class RecordPathError extends Error {
  constructor(message) { super(message); this.name = "RecordPathError"; }
}
export class IncompleteRunError extends Error {
  constructor(message) { super(message); this.name = "IncompleteRunError"; }
}

const isSafeName = (name) => typeof name === "string" && name.length <= 200 && SAFE_NAME.test(name) && !name.includes("..");
// Windows paths are case-insensitive; realpath may return another letter case for the same folder.
const samePath = (a, b) => (process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b);
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isPath = (value) => typeof value === "string" && value.length > 0;

// Restored unchanged from build/ref/lm41a-p1 (LM41a2 검수 1차 F1: it had been left out of the move).
export function runFolderName(date = new Date(), pid = process.pid) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) throw new TypeError("runFolderName: date must be a valid Date");
  if (!Number.isSafeInteger(pid) || pid < 0) throw new TypeError("runFolderName: pid must be a non-negative integer");
  return `run-${date.toISOString().replace(/[:.]/g, "-")}-p${pid}`;
}

/** The components of `to` below `from` ([] when equal), or null when `to` is not `from` or below it. */
function partsBelow(from, to) {
  const inside = relative(resolve(from), resolve(to));
  if (inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside)) return null;
  return inside ? inside.split(sep).filter(Boolean) : [];
}

/** lstat `at`: a real directory (not a link or junction, not a file) or RecordPathError; fs errors rethrown. */
async function checkRealDir(at, what) {
  const info = await lstat(at);
  if (info.isSymbolicLink()) throw new RecordPathError(`recordRun: ${what} ${at} is a symbolic link or junction`);
  if (!info.isDirectory()) throw new RecordPathError(`recordRun: ${what} ${at} is not a directory`);
}

/** One component at a time below `start`: each must already exist and be a real directory (nothing created). */
async function checkExistingDirs(start, parts) {
  let at = start;
  for (const part of parts) {
    at = join(at, part);
    await checkRealDir(at, "path component");
  }
  return at;
}

/** One component at a time below `start`: created when missing (non-recursive), then lstat-checked. */
async function ensureRealDirs(start, parts) {
  let at = start;
  for (const part of parts) {
    at = join(at, part);
    try {
      await mkdir(at);
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
    }
    await checkRealDir(at, "record folder component");
  }
  return at;
}

export async function recordRun(baseDir, runName, { anchor, root, texts = {}, files = new Map(), meta = {}, io = {} } = {}) {
  if (!isPath(anchor)) throw new TypeError("recordRun: anchor must be a non-empty path");
  if (!isPath(root)) throw new TypeError("recordRun: root must be a non-empty path");
  if (!isPath(baseDir)) throw new TypeError("recordRun: baseDir must be a non-empty string");
  if (!isSafeName(runName)) throw new TypeError(`recordRun: unsafe run folder name ${JSON.stringify(runName)}`);
  if (!isObject(texts)) throw new TypeError("recordRun: texts must be an object");
  if (!(files instanceof Map)) throw new TypeError("recordRun: files must be a Map");
  if (!isObject(meta)) throw new TypeError("recordRun: meta must be an object");
  if (!isObject(io)) throw new TypeError("recordRun: io must be an object");
  const names = [...files.keys(), ...Object.keys(texts)];
  for (const name of names) {
    if (!isSafeName(name) || name === COMPLETE_MANIFEST || name === MANIFEST_TEMP) throw new TypeError(`recordRun: unsafe file name ${JSON.stringify(name)}`);
  }
  if (new Set(names).size !== names.length) throw new TypeError("recordRun: a file name is used twice");
  for (const [name, source] of files) {
    if (!isPath(source)) throw new TypeError(`recordRun: source of ${name} must be a non-empty path`);
  }
  for (const [name, body] of Object.entries(texts)) {
    if (typeof body !== "string") throw new TypeError(`recordRun: body of ${name} must be a string`);
  }
  const manifestWrite = io.writeFile ?? writeFile;
  const manifestRename = io.rename ?? rename;
  if (typeof manifestWrite !== "function" || typeof manifestRename !== "function") throw new TypeError("recordRun: io.writeFile / io.rename must be functions");

  // Containment (string level), before anything is touched.
  const rootParts = partsBelow(anchor, root);
  if (!rootParts) throw new RecordPathError(`recordRun: root ${root} is outside the anchor ${anchor}`);
  const baseParts = partsBelow(root, baseDir);
  if (!baseParts) throw new RecordPathError(`recordRun: ${baseDir} is outside ${root}`);
  // The anchor itself is lstat-checked before its realpath is taken; nothing below it is ever followed.
  await checkRealDir(resolve(anchor), "anchor");
  const anchorReal = await realpath(resolve(anchor));
  // anchor → root: every component exists and is a real directory (LM41a2: a junction above root is refused).
  const rootAt = await checkExistingDirs(anchorReal, rootParts);
  // root → baseDir: created one by one, each checked.
  const base = await ensureRealDirs(rootAt, baseParts);
  const dir = join(base, runName);
  // Exclusive: EEXIST for a folder of an earlier or concurrent run; nothing below runs then.
  await mkdir(dir);
  if (!samePath(await realpath(dir), dir)) throw new RecordPathError(`recordRun: ${dir} does not resolve to itself`);
  for (const [name, source] of files) await copyFile(source, join(dir, name), constants.COPYFILE_EXCL);
  for (const [name, body] of Object.entries(texts)) await writeFile(join(dir, name), body, { flag: "wx" });
  const manifest = { ...meta, completedAt: new Date().toISOString(), files: [...names].sort() };
  // Written in full under the temp name, then published by rename (the folder is ours alone: created above).
  await manifestWrite(join(dir, MANIFEST_TEMP), `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx" });
  await manifestRename(join(dir, MANIFEST_TEMP), join(dir, COMPLETE_MANIFEST));
  return dir;
}

export async function readCompleteRun(dir) {
  const manifest = JSON.parse(await readFile(join(dir, COMPLETE_MANIFEST), "utf8"));
  if (!isObject(manifest) || typeof manifest.completedAt !== "string" || !Array.isArray(manifest.files)) {
    throw new IncompleteRunError(`${dir}: ${COMPLETE_MANIFEST} lacks completedAt or files`);
  }
  const present = (await readdir(dir)).filter((name) => name !== COMPLETE_MANIFEST).sort();
  const listed = [...manifest.files].sort();
  if (present.length !== listed.length || present.some((name, i) => name !== listed[i])) {
    throw new IncompleteRunError(`${dir}: files ${JSON.stringify(present)} differ from the manifest ${JSON.stringify(listed)}`);
  }
  return manifest;
}

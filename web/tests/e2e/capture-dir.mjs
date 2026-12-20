// LM41e: where e2e screenshots (and the solo-journey observation JSON) are written.
// Default: the Git-ignored scratch folder `web/test-results-captures/<name>/`, so a normal e2e run never
// rewrites the tracked record captures. Only `PMI_UPDATE_CAPTURES=1` writes into `docs/captures/<name>/`
// (replacing the same file names there; nothing is ever deleted). Unset, "" or "0" mean scratch; any other
// value is an error so a typo such as "true" cannot silently fall back.
// The folder is created and then checked with realpath: if the capture root or the named folder is a symbolic
// link or junction that leads elsewhere (for example a scratch folder pointing into the record folder), it throws.
// Files are written only through `saveCapture` (review F1/F8): specs take the screenshot as bytes
// (`page.screenshot()` without `path`) and hand them over. saveCapture re-checks the folder, refuses a target
// that is a link or not a regular file, writes a new temporary file in the same folder (exclusive create) and
// renames it over the target. The rename replaces the directory entry, so a symbolic or hard link left at the
// target name is replaced, and the file it pointed to is never written.
import { closeSync, fstatSync, lstatSync, mkdirSync, openSync, realpathSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const CAPTURE_UPDATE_ENV = "PMI_UPDATE_CAPTURES";
export const SCRATCH_FOLDER = "test-results-captures";
export const RECORD_FOLDER = "captures";

const here = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ROOTS = Object.freeze({ web: join(here, "..", ".."), docs: join(here, "..", "..", "..", "docs") });

// Existing record folders are all `YYYY-MM-DD-words`; no separators, dots or upper case, so a name cannot
// leave the capture root.
const NAME = /^\d{4}-\d{2}-\d{2}(?:-[a-z0-9]+)+$/;
const MAX_NAME = 80;
// File names: letters, digits, "-" and single dots, ending in .png or .json; no separators, no leading dot.
const FILE = /^[A-Za-z0-9](?:[A-Za-z0-9-]|\.(?!\.))*\.(?:png|json)$/;
const MAX_FILE = 120;

// Folder URLs handed out by captureDir (href → where it must resolve). saveCapture accepts only these.
const issued = new Map();

const describe = value => {
  const text = typeof value === "string" ? JSON.stringify(value) : `${typeof value}`;
  return text.length > 40 ? `${text.slice(0, 37)}...` : text;
};

/** "scratch" (default) or "record" (explicit PMI_UPDATE_CAPTURES=1). Throws on any other value. */
export function captureMode(env = process.env) {
  const value = env == null ? undefined : env[CAPTURE_UPDATE_ENV];
  if (value === undefined || value === "" || value === "0") return "scratch";
  if (value === "1") return "record";
  throw new Error(`${CAPTURE_UPDATE_ENV} must be "1" (update docs/captures) or unset/"0" (scratch folder); got ${describe(value)}`);
}

/** Throws unless parent/folder and parent/folder/name are real folders under the real parent (no link). */
function checkedDir({ parent, folder, name }, create) {
  const base = join(parent, folder);
  const dir = join(base, name);
  const outside = () => new Error(`capture folder ${folder}/${name} resolves outside its root (symbolic link or junction); not writing`);
  // Check the root before creating the named folder, so nothing is made through a link that leads elsewhere.
  if (create) mkdirSync(base, { recursive: true });
  const expectedBase = join(realpathSync(parent), folder);
  if (realpathSync(base) !== expectedBase) throw outside();
  if (create) mkdirSync(dir, { recursive: true });
  if (realpathSync(dir) !== join(expectedBase, name)) throw outside();
  return dir;
}

/**
 * File URL (with trailing slash) of the folder for one capture set, created if missing.
 * `options.env` and `options.roots` ({ web, docs } absolute paths) exist for tests.
 */
export function captureDir(name, options = {}) {
  if (typeof name !== "string" || name.length > MAX_NAME || !NAME.test(name)) {
    throw new Error(`capture folder name must look like YYYY-MM-DD-words (max ${MAX_NAME} chars); got ${describe(name)}`);
  }
  const mode = captureMode(options.env ?? process.env);
  const roots = options.roots ?? DEFAULT_ROOTS;
  const parent = mode === "record" ? roots.docs : roots.web;
  if (typeof parent !== "string" || parent === "") throw new Error(`capture root for ${mode} mode is missing`);
  const entry = Object.freeze({ parent, folder: mode === "record" ? RECORD_FOLDER : SCRATCH_FOLDER, name });
  const dir = checkedDir(entry, true);
  const url = pathToFileURL(dir);
  if (!url.pathname.endsWith("/")) url.pathname += "/";
  issued.set(url.href, entry);
  return url;
}

/** True when the open file `fd` is the very entry at `path` (same device and inode); false when it is missing. */
function sameFile(fd, path) {
  const open = fstatSync(fd, { bigint: true });
  let entry;
  try { entry = lstatSync(path, { bigint: true }); } catch (error) { if (error.code === "ENOENT") return false; throw error; }
  return entry.isFile() && entry.dev === open.dev && entry.ino === open.ino;
}

function refuseNonFile(target, fileName) {
  let stat;
  try { stat = lstatSync(target); } catch (error) { if (error.code === "ENOENT") return; throw error; }
  if (!stat.isFile()) throw new Error(`capture target ${fileName} is a link or not a regular file; not writing`);
}

/**
 * Writes one capture file (bytes or text) into a folder from captureDir and returns its file URL.
 * Re-checks the folder right before the write and again before the rename. Everything from the exclusive create
 * to the rename is inside one try: on any failure the temporary file this call created (and only that one) is
 * removed and the error is rethrown, so the target is left as it was.
 * Race scope (review F16/F20/F22/F27). Node cannot pin a folder handle, so the create itself uses a path:
 * - Swapped for a link between the first check and the create: right after the create the folder is checked
 *   again and the new file is compared (device + inode) with the entry in the real checked folder. If the folder
 *   is still a link, it throws and removes the temporary file through the link. If the folder was already put
 *   back, it throws "created outside the checked folder" and nothing is written to the target, but the stray
 *   temporary file stays wherever the link pointed (it can be in docs/captures) and cannot be found to remove.
 * - Swapped after that check (after the write, or right before the rename): the re-check refuses, or the rename
 *   looks for the temporary file through the new link, does not find it and fails. The file behind the link is
 *   not replaced; the temporary file stays in the moved-away original folder.
 * - Two writers of the same name (for example two separate e2e processes) each use their own temporary file;
 *   each rename is atomic, the last one wins and no half-written file is left.
 * - A process killed between create and rename leaves its `.<name>.<pid>.<uuid>.tmp` behind (not cleaned up).
 * `hooks` exists for tests only: `write(fd, data)` replaces the byte write, `stage(name, temp)` is called at
 * "before-open", "created" (file open, before the post-create check), "written" (after the write, before the
 * re-check) and "checked" (right before the rename).
 */
export function saveCapture(folder, fileName, data, hooks = {}) {
  const entry = folder instanceof URL ? issued.get(folder.href) : undefined;
  if (!entry) throw new Error("saveCapture needs a folder URL returned by captureDir");
  if (typeof fileName !== "string" || fileName.length > MAX_FILE || !FILE.test(fileName)) {
    throw new Error(`capture file name must be letters, digits, "-" and single dots ending in .png or .json (max ${MAX_FILE} chars); got ${describe(fileName)}`);
  }
  if (!(typeof data === "string" || data instanceof Uint8Array) || data.length === 0) {
    throw new Error(`capture data must be a non-empty Buffer, Uint8Array or string; got ${describe(data)}`);
  }
  const dir = checkedDir(entry, false);
  const target = join(dir, fileName);
  refuseNonFile(target, fileName);
  const tempName = `.${fileName}.${process.pid}.${randomUUID()}.tmp`;
  const temp = join(dir, tempName);
  const write = hooks?.write ?? ((fd, bytes) => writeFileSync(fd, bytes));
  const stage = hooks?.stage ?? (() => {});
  let created = false;
  try {
    stage("before-open", temp);
    const fd = openSync(temp, "wx");
    created = true;
    try {
      stage("created", temp);
      checkedDir(entry, false);
      if (!sameFile(fd, join(realpathSync(entry.parent), entry.folder, entry.name, tempName))) {
        throw new Error(`capture folder ${entry.folder}/${entry.name} changed while the temporary file was created; `
          + `it was created outside the checked folder and may remain there (${tempName}); not writing`);
      }
      write(fd, data);
    } finally { closeSync(fd); }
    stage("written", temp);
    checkedDir(entry, false);
    refuseNonFile(target, fileName);
    stage("checked", temp);
    renameSync(temp, target);
  } catch (error) {
    // Only a temporary file this call created is removed; an exclusive-create failure (EEXIST) touches nothing.
    if (created) {
      try { unlinkSync(temp); } catch (cleanup) {
        if (cleanup.code !== "ENOENT") error.message += ` (temporary file not removed: ${cleanup.code})`;
      }
    }
    throw error;
  }
  return pathToFileURL(target);
}

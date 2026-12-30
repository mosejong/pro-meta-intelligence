// LM46: local release candidate tool. See docs/RELEASE_CANDIDATE.md.
// This code never creates, changes, moves or removes a file or folder: results
// go to stdout (JSON) and stderr (Korean summary), and the user saves them.
// Only `candidate` starts a program that does, the existing Pages build.
// Git is only read. Exit: 0 ok, 1 different, 2 refused or failed.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, fstatSync, lstatSync, openSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  EXIT,
  RefusalError,
  assertRelativePath,
  buildRecord,
  bundleHash,
  byCodeUnit,
  childBuildEnv,
  compareFiles,
  decodeSavedText,
  describeResult,
  isCommit,
  parseCommandLine,
  parseRecord,
  refuse,
  toAsciiJson,
} from "./release-candidate-core.mjs";

const WEB_ROOT = fileURLToPath(new URL("../", import.meta.url));
const REPOSITORY_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const MAX_RECORD_BYTES = 64 * 1024 * 1024;
// What `vite build --config vite.pages.config.ts` reads: production mode, from its root folder.
const BUILD_MODE = "production";
const ENV_FILES = [".env", ".env.local", `.env.${BUILD_MODE}`, `.env.${BUILD_MODE}.local`];

function lstatOrNull(target) {
  try {
    return lstatSync(target, { bigint: true });
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") return null;
    throw error;
  }
}

/** Info of an existing folder. No part of its path may be a link or junction. */
function checkFolder(folder, label) {
  const absolute = path.resolve(folder);
  let current = path.parse(absolute).root;
  let info = lstatOrNull(current);
  for (const part of path.relative(current, absolute).split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    info = lstatOrNull(current);
    if (info?.isSymbolicLink()) refuse(`${label}의 경로에 링크가 있습니다. 실제 폴더 경로만 받습니다: ${folder}`);
    if (!info) break;
  }
  if (!info) refuse(`${label}가 없습니다: ${folder}`);
  if (!info.isDirectory()) refuse(`${label}가 폴더가 아닙니다: ${folder}`);
  return info;
}

const sameFolder = (a, b) => a.dev === b.dev && a.ino === b.ino;
const sameFile = (a, b) => a.ino === b.ino && a.size === b.size && a.mtimeNs === b.mtimeNs;

/** Bytes of the very file `seen` describes. A file swapped or edited meanwhile is refused. */
function readUnchanged(full, name, seen) {
  const changed = () => refuse(`읽는 동안 파일이 바뀌었습니다: ${name}`);
  const fd = openSync(full, "r");
  try {
    if (!sameFile(fstatSync(fd, { bigint: true }), seen)) changed();
    const bytes = readFileSync(fd);
    if (BigInt(bytes.length) !== seen.size || !sameFile(fstatSync(fd, { bigint: true }), seen)) changed();
    return bytes;
  } finally {
    closeSync(fd);
  }
}

/** Every regular file below a folder. Links and special files are refused; empty folders are not recorded. */
export function scanFolder(folder, label = "폴더") {
  const root = path.resolve(folder);
  const files = [];
  const walk = (directory, prefix) => {
    for (const name of readdirSync(directory).sort(byCodeUnit)) {
      const relative = assertRelativePath(prefix ? `${prefix}/${name}` : name);
      const full = path.join(directory, name);
      const info = lstatSync(full, { bigint: true });
      if (info.isSymbolicLink()) refuse(`${label} 안에 링크가 있습니다: ${relative}`);
      if (info.isDirectory()) {
        walk(full, relative);
        const now = lstatOrNull(full);
        if (!now?.isDirectory() || !sameFolder(now, info)) refuse(`읽는 동안 폴더가 바뀌었습니다: ${relative}`);
      } else if (info.isFile()) {
        const bytes = readUnchanged(full, relative, info);
        files.push({ path: relative, size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
      } else {
        refuse(`${label} 안에 일반 파일이 아닌 항목이 있습니다: ${relative}`);
      }
    }
  };
  const before = checkFolder(root, label);
  walk(root, "");
  if (!sameFolder(checkFolder(root, label), before)) refuse(`읽는 동안 ${label}가 바뀌었습니다.`);
  return files.sort((a, b) => byCodeUnit(a.path, b.path));
}

function scanCandidate(folder, label) {
  const files = scanFolder(folder, label);
  if (files.length === 0) refuse(`${label}에 파일이 없습니다.`);
  return files;
}

function readRecord(file) {
  const full = path.resolve(file);
  checkFolder(path.dirname(full), "후보 JSON이 있는 폴더");
  const info = lstatOrNull(full);
  if (!info) refuse(`후보 JSON이 없습니다: ${file}`);
  if (!info.isFile()) refuse(`후보 JSON이 일반 파일이 아닙니다(링크·폴더 거부): ${file}`);
  if (info.size > BigInt(MAX_RECORD_BYTES)) refuse("후보 JSON이 너무 큽니다.");
  return parseRecord(decodeSavedText(readUnchanged(full, path.basename(full), info)));
}

/** Read-only git calls. Variables that point git at another repository are dropped. */
export function runGit(cwd, args) {
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: "0" };
  for (const name of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_PREFIX"]) delete env[name];
  const result = spawnSync("git", args, { cwd, env, timeout: 60_000, maxBuffer: MAX_RECORD_BYTES, windowsHide: true, shell: false });
  return { status: result.error ? null : result.status, stdout: result.stdout ?? Buffer.alloc(0) };
}

function readGitState({ repoRoot, git }) {
  const head = git(repoRoot, ["rev-parse", "--verify", "HEAD"]);
  const commit = head.stdout.toString("utf8").trim();
  if (head.status !== 0 || !isCommit(commit)) refuse("커밋 SHA를 git에서 읽지 못했습니다.");
  // --no-optional-locks: status must not refresh the index file.
  const status = git(repoRoot, ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v1", "-z", "--untracked-files=normal", "--ignore-submodules=none"]);
  if (status.status !== 0) refuse("작업 트리 상태를 git에서 읽지 못했습니다.");
  return { commit, workingTreeClean: status.stdout.length === 0 };
}

// Changes when an .env file is added, removed or edited, even if it is put back
// afterwards: the folder's own time moves too. Git ignores these files.
function envFilesStamp(envFolder) {
  const folder = checkFolder(envFolder, "빌드 환경 변수 폴더");
  const parts = [folder.dev, folder.ino, folder.mtimeNs];
  for (const name of ENV_FILES) {
    const info = lstatOrNull(path.join(envFolder, name));
    if (info && !info.isFile()) refuse(`환경 변수 파일이 일반 파일이 아닙니다(링크·폴더 거부): ${name}`);
    parts.push(info ? [info.ino, info.size, info.mtimeNs].join(",") : "none");
  }
  return parts.join("|");
}

/** The public variables the Pages build would use: .env files, with the shell's own values on top. */
async function readPublicEnv(envFolder) {
  delete process.env.DEBUG; // Vite's debug mode would print the values
  try {
    const { loadEnv } = await import("vite");
    return loadEnv(BUILD_MODE, envFolder, "VITE_");
  } catch {
    return refuse("빌드 환경 변수를 읽지 못했습니다. .env 파일의 형식과 npm 설치 상태를 확인하세요.");
  }
}

// The build's own output may contain variable values, so none of it is shown.
// The command is a constant; it needs a shell because npm is a .cmd file on Windows.
function runBuild({ buildCommand, webRoot }, env) {
  const result = spawnSync(buildCommand, { cwd: webRoot, env, stdio: "ignore", shell: true, windowsHide: true });
  if (result.error || result.status !== 0) {
    refuse(
      `Pages 빌드가 실패했습니다(종료 코드 ${result.status ?? "없음"}). 빌드 출력에는 환경 변수 값이 섞일 수 있어 표시하지 않습니다. 원인은 npm run build:pages를 직접 실행해 확인하세요.`,
    );
  }
}

async function commandCandidate(context) {
  const { webRoot, stderr, afterFirstScan } = context;
  const label = "빌드 결과 폴더";
  const output = path.join(webRoot, "dist-pages");
  const envFolder = path.join(webRoot, "static-site");
  const before = readGitState(context);
  if (!before.workingTreeClean) {
    refuse("작업 트리가 깨끗하지 않습니다. 변경을 커밋하거나 정리한 뒤 다시 실행하세요. 결과를 저장할 파일도 Git이 무시하는 폴더에 두어야 합니다.");
  }
  if (lstatOrNull(output)) checkFolder(output, label); // the build must not write through a link

  // Decided once, here. The build gets exactly these values.
  const shellEnv = { ...process.env };
  const envStamp = envFilesStamp(envFolder);
  const publicEnv = await readPublicEnv(envFolder);
  stderr("Pages 빌드를 실행합니다. 빌드 출력은 표시하지 않습니다.\n");
  runBuild(context, childBuildEnv(shellEnv, publicEnv));

  const files = scanCandidate(output, label);
  afterFirstScan?.();
  if (bundleHash(scanCandidate(output, label)) !== bundleHash(files)) refuse("빌드 결과를 두 번 읽는 사이에 내용이 바뀌었습니다. 다른 빌드가 돌고 있는지 확인하세요.");
  const after = readGitState(context);
  if (after.commit !== before.commit) refuse("빌드하는 동안 커밋이 바뀌었습니다.");
  if (!after.workingTreeClean) refuse("빌드하는 동안 작업 트리가 바뀌었습니다.");
  if (envFilesStamp(envFolder) !== envStamp) refuse("빌드하는 동안 환경 변수 파일이나 그 폴더(static-site)가 바뀌었습니다.");
  return buildRecord({ command: "candidate", files, ...after, publicEnv, createdAt: new Date().toISOString() });
}

function commandManifest([folder], context) {
  const files = scanCandidate(folder, "기록할 폴더");
  return buildRecord({ command: "manifest", files, ...readGitState(context), publicEnv: null, createdAt: new Date().toISOString() });
}

function commandCompare([first, second]) {
  const before = readRecord(first);
  const other = lstatOrNull(path.resolve(second))?.isFile() ? readRecord(second) : null;
  const files = other ? other.files : scanFolder(second, "비교할 폴더");
  const difference = compareFiles(before.files, files);
  return {
    command: "compare",
    ok: difference.identical,
    before: { commit: before.commit, bundleSha256: before.bundleSha256 },
    after: { commit: other?.commit ?? null, bundleSha256: bundleHash(files) },
    difference,
  };
}

// `overrides` exists for tests only; the command line always uses the defaults.
export async function main(argv, overrides = {}) {
  const context = {
    webRoot: WEB_ROOT,
    repoRoot: REPOSITORY_ROOT,
    buildCommand: "npm run build:pages",
    git: runGit,
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
    ...overrides,
  };
  let result;
  let exitCode;
  try {
    const { command, args } = parseCommandLine(argv);
    if (command === "candidate") result = await commandCandidate(context);
    else if (command === "manifest") result = commandManifest(args, context);
    else result = commandCompare(args);
    exitCode = result.ok ? EXIT.OK : EXIT.DIFFERENT;
  } catch (error) {
    const refused = error instanceof RefusalError;
    // Only the code of an unexpected error: its text could carry anything.
    const message = refused ? error.message : `실행하지 못했습니다(${error?.code ?? error?.name ?? "error"}).`;
    result = { command: typeof argv[0] === "string" ? argv[0].slice(0, 80) : null, ok: false, error: { kind: refused ? "refused" : "failed", message } };
    exitCode = EXIT.REFUSED;
  }
  context.stderr(`${describeResult(result)}\n`);
  context.stdout(toAsciiJson(result));
  return exitCode;
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url;
  } catch {
    return false;
  }
}

if (isMainModule()) process.exitCode = await main(process.argv.slice(2));

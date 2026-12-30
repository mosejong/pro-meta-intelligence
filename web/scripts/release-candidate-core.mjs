// LM46, LM47: pure functions behind scripts/release-candidate.mjs. No file system,
// network, clock or process access here; everything arrives as an argument.
import { createHash } from "node:crypto";

export const RECORD_SCHEMA = "pmi-release-candidate";
export const RECORD_VERSION = 1;
export const EXIT = Object.freeze({ OK: 0, DIFFERENT: 1, REFUSED: 2 });
const LIST_LIMIT = 20;
// Limits for reading an address. `TOTAL_MS` covers one pass over all files.
export const MAX_CONCURRENCY = 4;
export const MAX_REDIRECTS = 5;
export const REQUEST_MS = 15_000;
export const TOTAL_MS = 300_000;

// Every VITE_ name the app reads (web/app). The test compares this list with
// the source, so a new variable cannot be forgotten here.
export const PUBLIC_ENV_NAMES = Object.freeze([
  "VITE_CLOUD_SAVE_URL",
  "VITE_CREATOR_ENABLED",
  "VITE_DRAFT_ROOM_ENDPOINT",
  "VITE_FEEDBACK_FORM_URL",
  "VITE_GOATCOUNTER_CODE",
  "VITE_PROOF_ENABLED",
  "VITE_SCHEDULE_ENABLED",
]);

const ENV_STATE_LABELS = Object.freeze({ set: "있음", unset: "없음", unconfirmed: "미확인" });

/** Input or environment the tool will not work with (exit code 2). */
export class RefusalError extends Error {
  constructor(message) {
    super(message);
    this.name = "RefusalError";
  }
}

export function refuse(message) {
  throw new RefusalError(message);
}

// Code unit order: the same on every OS and locale.
export function byCodeUnit(a, b) {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

function hasControlCharacter(text) {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/** Accepts only a "/"-separated path that stays inside its folder. */
export function assertRelativePath(value) {
  const bad =
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 4096 ||
    value.includes("\\") ||
    /^[A-Za-z]:/.test(value) ||
    hasControlCharacter(value) ||
    !value.isWellFormed() ||
    value.split("/").some((part) => part === "" || part === "." || part === "..");
  if (bad) refuse(`허용하지 않는 파일 경로입니다: ${JSON.stringify(value)?.slice(0, 200)}`);
  return value;
}

/** Hash of the whole bundle: sorted path, size and SHA-256 of every file. */
export function bundleHash(files) {
  const hash = createHash("sha256");
  for (const file of [...files].sort((a, b) => byCodeUnit(a.path, b.path))) {
    hash.update(`${file.path}\0${file.size}\0${file.sha256}\n`, "utf8");
  }
  return hash.digest("hex");
}

/** Names and "has a value" only; an empty string is no value. `null` means the build's variables are unknown. */
export function publicEnvStates(env) {
  return PUBLIC_ENV_NAMES.map((name) => {
    if (env === null) return { name, state: "unconfirmed" };
    return { name, state: typeof env[name] === "string" && env[name].length > 0 ? "set" : "unset" };
  });
}

/**
 * The child build's variables: `base` with the public ones replaced by exactly
 * the values already read. Windows ignores case in names, so other spellings go too.
 */
export function childBuildEnv(base, publicEnv) {
  const names = new Set(PUBLIC_ENV_NAMES);
  const env = Object.fromEntries(Object.entries(base).filter(([name]) => !names.has(name.toUpperCase())));
  for (const name of PUBLIC_ENV_NAMES) if (typeof publicEnv[name] === "string") env[name] = publicEnv[name];
  return env;
}

export function buildRecord({ command, files, commit, workingTreeClean, publicEnv, createdAt }) {
  const sorted = [...files].sort((a, b) => byCodeUnit(a.path, b.path));
  return {
    schema: RECORD_SCHEMA,
    version: RECORD_VERSION,
    command,
    ok: true,
    createdAt,
    commit,
    workingTreeClean,
    publicEnv: publicEnvStates(publicEnv),
    fileCount: sorted.length,
    totalSize: sorted.reduce((sum, file) => sum + file.size, 0),
    bundleSha256: bundleHash(sorted),
    files: sorted,
  };
}

/** ASCII only: Windows PowerShell 5.1 re-encodes what `>` saves and would garble other letters. */
export function toAsciiJson(value) {
  const escape = (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, "0")}`;
  return `${JSON.stringify(value, null, 2).replace(/[^ -~\n]/g, escape)}\n`;
}

/** Text of a saved result: UTF-8, or the UTF-16LE that Windows PowerShell 5.1 writes for `>`. */
export function decodeSavedText(bytes) {
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : "utf-8";
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    return refuse("후보 JSON의 글자 형식을 읽을 수 없습니다(UTF-8 또는 PowerShell의 UTF-16만 됩니다).");
  }
}

const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const hasExactKeys = (value, keys) =>
  isPlainObject(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));

/** Exactly the names in PUBLIC_ENV_NAMES, each once, in any order. */
function isEnvList(list, command) {
  const states = command === "candidate" ? ["set", "unset"] : ["unconfirmed"];
  return (
    Array.isArray(list) &&
    list.length === PUBLIC_ENV_NAMES.length &&
    list.every((item) => hasExactKeys(item, ["name", "state"]) && PUBLIC_ENV_NAMES.includes(item.name) && states.includes(item.state)) &&
    new Set(list.map((item) => item.name)).size === list.length
  );
}

/** Parses and fully checks a saved record. A damaged one is refused, never read as empty. */
export function parseRecord(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    refuse("후보 JSON을 읽을 수 없습니다(비었거나, 형식이 깨졌거나, 잘렸습니다).");
  }
  const broken = (what) => refuse(`후보 JSON이 올바르지 않습니다: ${what}`);
  if (!isPlainObject(data) || data.schema !== RECORD_SCHEMA) broken("이 도구의 candidate·manifest 결과가 아닙니다.");
  if (data.version !== RECORD_VERSION) broken("지원하지 않는 version입니다.");
  if ((data.command !== "candidate" && data.command !== "manifest") || data.ok !== true) broken("command");
  if (typeof data.createdAt !== "string" || !Number.isFinite(Date.parse(data.createdAt))) broken("createdAt");
  if (!isCommit(data.commit)) broken("commit");
  if (typeof data.workingTreeClean !== "boolean" || (data.command === "candidate" && !data.workingTreeClean)) broken("workingTreeClean");
  if (!isEnvList(data.publicEnv, data.command)) broken("publicEnv");
  if (!Array.isArray(data.files) || data.files.length === 0) broken("files가 비었거나 목록이 아닙니다.");
  const seen = new Set();
  for (const file of data.files) {
    if (!hasExactKeys(file, ["path", "size", "sha256"])) broken("files 항목의 모양");
    assertRelativePath(file.path);
    if (seen.has(file.path)) broken(`같은 경로가 두 번 있습니다(${file.path}).`);
    seen.add(file.path);
    if (!Number.isSafeInteger(file.size) || file.size < 0) broken(`크기(${file.path})`);
    if (typeof file.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(file.sha256)) broken(`SHA-256(${file.path})`);
  }
  if (data.fileCount !== data.files.length) broken("fileCount가 목록과 다릅니다.");
  if (data.totalSize !== data.files.reduce((sum, file) => sum + file.size, 0)) broken("totalSize가 목록과 다릅니다.");
  if (data.bundleSha256 !== bundleHash(data.files)) broken("전체 묶음 해시가 목록과 다릅니다.");
  return data;
}

export function isCommit(value) {
  return typeof value === "string" && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(value);
}

/** `before` is the reference: added = only in `after`, missing = only in `before`. */
export function compareFiles(before, after) {
  const left = new Map(before.map((file) => [file.path, file]));
  const right = new Map(after.map((file) => [file.path, file]));
  const same = [];
  const added = [];
  const missing = [];
  const changed = [];
  for (const name of [...new Set([...left.keys(), ...right.keys()])].sort(byCodeUnit)) {
    const a = left.get(name);
    const b = right.get(name);
    if (!a) added.push(name);
    else if (!b) missing.push(name);
    else if (a.size === b.size && a.sha256 === b.sha256) same.push(name);
    else changed.push({ path: name, before: { size: a.size, sha256: a.sha256 }, after: { size: b.size, sha256: b.sha256 } });
  }
  return { identical: added.length + missing.length + changed.length === 0, same, added, missing, changed };
}

export function parseBaseUrl(text) {
  let url;
  try {
    url = new URL(text);
  } catch {
    refuse("기준 주소를 읽을 수 없습니다. 예: https://example.com/app/");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") refuse("기준 주소는 http 또는 https만 됩니다.");
  if (url.username || url.password) refuse("기준 주소에 사용자 이름이나 비밀번호를 넣을 수 없습니다.");
  if (url.search || url.hash) refuse("기준 주소에 ?나 # 뒤 내용을 넣을 수 없습니다.");
  return new URL(`${url.origin}${url.pathname}${url.pathname.endsWith("/") ? "" : "/"}`);
}

export function fileUrl(base, relativePath) {
  const encoded = assertRelativePath(relativePath).split("/").map(encodeURIComponent).join("/");
  return new URL(`${base.origin}${base.pathname}${encoded}`);
}

/** Where a redirect may go: the same protocol, host and port only. Returns { url } or { kind, detail }. */
export function redirectTarget(base, current, location) {
  let target;
  try {
    target = new URL(location, current);
  } catch {
    return { kind: "redirect-error", detail: "이동할 주소가 잘못됐습니다." };
  }
  // An origin is the protocol, host and port together.
  if (target.origin !== base.origin || target.username || target.password) {
    return { kind: "other-origin", detail: `${target.protocol}//${target.host}` };
  }
  return { url: target };
}

export const URL_RESULT_LABELS = Object.freeze({
  ok: "일치",
  mismatch: "내용 불일치",
  "not-found": "404 없음",
  "http-status": "다른 상태 코드",
  timeout: "시간 초과",
  "other-origin": "다른 주소로 이동(따라가지 않음)",
  "redirect-error": "이동 오류",
  "network-error": "연결 오류",
});

export const countKinds = (files) =>
  Object.fromEntries(Object.keys(URL_RESULT_LABELS).map((kind) => [kind, files.filter((file) => file.kind === kind).length]));

export const USAGE = [
  "사용법: node scripts/release-candidate.mjs <명령>",
  "  candidate                      Pages 빌드를 한 번 실행하고 후보를 기록",
  "  manifest <폴더>                빌드 없이 폴더를 기록",
  "  compare <JSON> <JSON 또는 폴더>",
  "  verify-url <JSON> <기준 주소>  주소의 파일을 GET으로 읽어 후보와 대조",
  "  rehearse-rollback <이전 후보 폴더> <새 후보 폴더>",
  "결과 JSON은 표준 출력으로 나옵니다. 저장하려면 명령 뒤에 > 새파일.json 을 붙이세요.",
].join("\n");

const ARGUMENT_COUNT = Object.freeze({ candidate: 0, manifest: 1, compare: 2, "verify-url": 2, "rehearse-rollback": 2 });

export function parseCommandLine(argv) {
  const [command, ...args] = argv;
  if (typeof command !== "string" || !Object.hasOwn(ARGUMENT_COUNT, command)) refuse(`알 수 없는 명령입니다.\n${USAGE}`);
  const option = args.find((value) => value.startsWith("-"));
  if (option !== undefined) refuse(`알 수 없는 옵션입니다: ${option.slice(0, 80)}\n${USAGE}`);
  if (args.length !== ARGUMENT_COUNT[command] || args.some((value) => value.trim() === "")) {
    refuse(`인자 수가 맞지 않거나 빈 값이 있습니다.\n${USAGE}`);
  }
  return { command, args };
}

function listLines(title, items) {
  if (items.length === 0) return [];
  const lines = [`${title} ${items.length}개:`, ...items.slice(0, LIST_LIMIT).map((item) => `  - ${item}`)];
  if (items.length > LIST_LIMIT) lines.push(`  - 외 ${items.length - LIST_LIMIT}개(전체 목록은 JSON)`);
  return lines;
}

const urlLine = (file) => `${file.path}: ${URL_RESULT_LABELS[file.kind]}${file.detail ? ` — ${file.detail}` : ""}`;

function urlLines({ counts, files, totalTimedOut }) {
  return [
    Object.entries(URL_RESULT_LABELS).map(([kind, label]) => `${label} ${counts[kind]}`).join(" · "),
    ...(totalTimedOut ? ["전체 시간 상한에 걸려 확인하지 못한 파일이 있습니다."] : []),
    ...listLines("문제", files.filter((file) => file.kind !== "ok").map(urlLine)),
  ];
}

function describeRehearsal(result) {
  const lines = [];
  if (!result.ok) lines.push("[실패] 되돌리기 연습에서 맞지 않는 것이 있습니다.");
  else if (result.candidatesIdentical) lines.push("[의미 없음] 두 후보의 내용이 같아 되돌리기 연습의 의미가 없습니다. 폴더를 맞게 골랐는지 확인하세요.");
  else lines.push("[성공] 이전 → 새 → 이전으로 바꾸는 동안 단계마다 모든 파일이 맞았습니다.");
  for (const step of result.steps) {
    const name = step.candidate === "previous" ? "이전 후보" : "새 후보";
    const other = step.candidate === "previous" ? "새 후보" : "이전 후보";
    lines.push(`${step.step}단계 ${name}: ${step.ok ? "일치" : "불일치"} · 파일 ${step.files.length}개 · ${other}에만 있는 파일 ${step.absent.length}개의 404 확인`);
    if (step.ok) continue;
    lines.push(...urlLines(step), ...listLines("404가 아님", step.absent.filter((file) => file.kind !== "not-found").map((file) => `${file.path}${file.httpStatus === null ? `: ${URL_RESULT_LABELS[file.kind]}` : `: 상태 코드 ${file.httpStatus}`}`)));
  }
  if (result.steps.length < 3) lines.push(`${result.steps.length}단계에서 멈췄습니다. 남은 단계는 하지 않았습니다.`);
  if (!result.sourcesUnchanged) lines.push("연습하는 동안 후보 폴더의 내용이 바뀌었습니다.");
  lines.push("이 컴퓨터 안의 임시 서버로 한 연습입니다. 실제 Pages 전환을 재현한 것이 아니며 실제 사이트는 바뀌지 않았습니다.");
  return lines.join("\n");
}

/** Korean summary for people; the JSON result carries the full detail. */
export function describeResult(result) {
  if (result.error) return `[중단] ${result.error.message}`;
  if (result.command === "verify-url") {
    return [
      result.ok ? "[일치] 주소의 파일이 후보와 모두 같습니다." : "[불일치] 후보와 다르거나 확인하지 못한 파일이 있습니다.",
      ...urlLines(result),
      "후보에 없는데 주소에만 있는 파일은 이 방법으로 찾을 수 없습니다.",
    ].join("\n");
  }
  if (result.command === "rehearse-rollback") return describeRehearsal(result);
  if (result.command === "compare") {
    const { same, added, missing, changed } = result.difference;
    return [
      result.ok ? "[같음] 두 묶음의 파일이 모두 같습니다." : "[다름] 두 묶음이 다릅니다.",
      `같음 ${same.length} · 추가 ${added.length} · 빠짐 ${missing.length} · 바뀜 ${changed.length}`,
      ...listLines("추가", added),
      ...listLines("빠짐", missing),
      ...listLines("바뀜", changed.map((item) => `${item.path} (${item.before.size} → ${item.after.size}바이트)`)),
    ].join("\n");
  }
  const built = result.command === "candidate";
  return [
    built ? "[완료] 빌드하고 출시 후보를 기록했습니다." : "[완료] 폴더를 기록했습니다(빌드하지 않음).",
    `파일 ${result.fileCount}개 · ${result.totalSize}바이트`,
    `전체 묶음 해시 ${result.bundleSha256}`,
    `커밋 ${result.commit} · 작업 트리 ${result.workingTreeClean ? "깨끗함" : "깨끗하지 않음"}`,
    ...(built ? [] : ["커밋은 지금 저장소의 값입니다. 이 폴더를 그 커밋으로 만들었는지는 미확인입니다."]),
    `공개 환경 변수: ${result.publicEnv.map((item) => `${item.name}=${ENV_STATE_LABELS[item.state]}`).join(", ")}`,
  ].join("\n");
}

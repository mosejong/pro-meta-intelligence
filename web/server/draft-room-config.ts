import { accessSync, constants, readFileSync, statSync } from "node:fs";
import { isIP } from "node:net";
import { dirname, resolve, sep } from "node:path";
import { feedReloadSeconds } from "./draft-room-feed";
import { isRadarReport } from "../app/radar-types";

/**
 * Operator configuration of the room server, read once from the environment and checked before anything listens
 * (draft-room-config v1). A loopback bind keeps the previous development defaults. A public bind (any other host)
 * is a deployment: it must name its browser origins explicitly over https (the development localhost defaults
 * would make every real browser request fail with ORIGIN_DENIED while /health still looked fine), its proxies as
 * exact IPs, and a readable feed. Findings carry codes only: the state file path, the feed path and credentials
 * are never printed. `npm run room:check` runs this without listening.
 */
export const DEVELOPMENT_ORIGINS = ["http://127.0.0.1:4190", "http://localhost:4190", "http://localhost:5173", "http://127.0.0.1:5173"];
export const PAGES_ORIGIN = "https://mosejong.github.io";
const SERVER_ONLY_FOLDERS = ["public", "static-site", ".site-public", "dist", "dist-pages", "dist-room-pages", ".next"];

export type RoomConfigCode =
  | "PORT_INVALID" | "ORIGINS_REQUIRED" | "ORIGIN_INVALID" | "ORIGIN_NOT_HTTPS" | "ORIGIN_LOOPBACK" | "PROXY_INVALID"
  | "PID_DIR_MISSING" | "RELOAD_INVALID" | "FEED_UNREADABLE" | "FEED_INVALID" | "STATE_DIR_MISSING" | "STATE_DIR_NOT_WRITABLE" | "STATE_PUBLIC_PATH"
  // warnings
  | "STATE_EPHEMERAL" | "PAGES_ORIGIN_MISSING" | "PROXY_NONE";
export type RoomConfigFinding = { code: RoomConfigCode; message: string };
export type RoomConfig = {
  port: number; host: string; public: boolean; allowedOrigins: string[]; trustedProxies: string[];
  feedPath: string; report: unknown; reloadSeconds: number | null; stateFile: string | undefined; forbiddenRoots: string[];
  /** Optional: where the running server writes its own process ID (for process managers and tests). */
  pidFile: string | undefined;
};
export type RoomConfigResult = { config: RoomConfig | null; errors: RoomConfigFinding[]; warnings: RoomConfigFinding[] };

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "::1", "localhost"]);
export const isLoopbackHost = (host: string) => LOOPBACK_HOSTS.has(host) || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host);
const list = (raw: string | undefined) => (raw ?? "").split(",").map((value) => value.trim()).filter(Boolean);

export function readRoomConfig(env: Record<string, string | undefined>, cwd = process.cwd()): RoomConfigResult {
  const errors: RoomConfigFinding[] = [], warnings: RoomConfigFinding[] = [];
  const error = (code: RoomConfigCode, message: string) => errors.push({ code, message });
  const warn = (code: RoomConfigCode, message: string) => warnings.push({ code, message });

  // Hosting platforms usually give the port as PORT; the room-specific name wins when both are set.
  const portText = env.DRAFT_ROOM_PORT ?? env.PORT ?? "4271";
  const port = Number(portText);
  if (!/^\d+$/.test(portText.trim()) || !Number.isSafeInteger(port) || port < 1 || port > 65535) error("PORT_INVALID", "포트는 1~65535 정수여야 합니다.");
  const host = env.DRAFT_ROOM_HOST?.trim() || "127.0.0.1";
  const isPublic = !isLoopbackHost(host);

  const configured = env.DRAFT_ROOM_ALLOWED_ORIGINS !== undefined && list(env.DRAFT_ROOM_ALLOWED_ORIGINS).length > 0;
  const allowedOrigins = configured ? list(env.DRAFT_ROOM_ALLOWED_ORIGINS) : DEVELOPMENT_ORIGINS;
  if (isPublic && !configured) error("ORIGINS_REQUIRED", "공개 바인딩에는 DRAFT_ROOM_ALLOWED_ORIGINS를 직접 지정해야 합니다(개발용 localhost 기본값으로는 실제 사이트가 거부됨).");
  for (const origin of allowedOrigins) {
    let parsed: URL | null = null;
    try { parsed = new URL(origin); } catch { /* invalid */ }
    if (origin === "*" || !parsed || parsed.origin !== origin) { error("ORIGIN_INVALID", "허용 출처는 정확한 출처(스킴+호스트[+포트])여야 합니다."); continue; }
    if (isPublic && isLoopbackHost(parsed.hostname)) error("ORIGIN_LOOPBACK", "공개 바인딩에 localhost 출처를 허용하지 않습니다.");
    else if (isPublic && parsed.protocol !== "https:") error("ORIGIN_NOT_HTTPS", "공개 바인딩의 허용 출처는 https여야 합니다.");
  }
  if (isPublic && configured && !allowedOrigins.includes(PAGES_ORIGIN)) warn("PAGES_ORIGIN_MISSING", `공개 사이트 출처(${PAGES_ORIGIN})가 허용 목록에 없습니다.`);

  const trustedProxies = list(env.DRAFT_ROOM_TRUSTED_PROXIES);
  if (trustedProxies.some((value) => !isIP(value.startsWith("::ffff:") ? value.slice(7) : value))) error("PROXY_INVALID", "신뢰 프록시는 정확한 IP 주소여야 합니다.");
  if (isPublic && !trustedProxies.length) warn("PROXY_NONE", "신뢰 프록시가 없어 생성 제한은 소켓 주소 기준입니다(프록시 뒤라면 모든 사용자가 한 묶음).");

  let reloadSeconds: number | null = null;
  try { reloadSeconds = feedReloadSeconds(env.DRAFT_ROOM_FEED_RELOAD_SECONDS); } catch { error("RELOAD_INVALID", "자료 재적재 간격은 60초 이상 정수여야 합니다."); }

  const feedPath = resolve(cwd, env.DRAFT_ROOM_FEED ?? "public/feed/current.json");
  let report: unknown = null;
  try {
    report = JSON.parse(readFileSync(feedPath, "utf8"));
    // Exactly the store's own prerequisite (DraftRoomStore refuses anything else), so READY means it can start.
    if (!isRadarReport(report) || !report.opponent_prep) { error("FEED_INVALID", "자료 파일이 분석 보고서 형식이 아닙니다."); report = null; }
  } catch (cause) {
    error(cause instanceof SyntaxError ? "FEED_INVALID" : "FEED_UNREADABLE", "자료 파일을 읽지 못했습니다.");
  }

  const stateFile = env.DRAFT_ROOM_STATE_FILE;
  const forbiddenRoots = [...SERVER_ONLY_FOLDERS.map((folder) => resolve(cwd, folder)), dirname(feedPath)];
  if (stateFile === undefined) {
    if (isPublic) warn("STATE_EPHEMERAL", "상태 파일이 없어 서버가 재시작되면 진행 중인 방이 사라집니다(U3 메모리 선택).");
  } else {
    const path = resolve(cwd, stateFile), dir = dirname(path);
    if (forbiddenRoots.some((root) => path === root || path.startsWith(root + sep))) error("STATE_PUBLIC_PATH", "상태 파일은 공개·배포 폴더 밖에 두어야 합니다.");
    let exists = false;
    try { exists = statSync(dir).isDirectory(); } catch { /* missing */ }
    if (!exists) error("STATE_DIR_MISSING", "상태 파일 폴더가 없습니다.");
    else { try { accessSync(dir, constants.W_OK); } catch { error("STATE_DIR_NOT_WRITABLE", "상태 파일 폴더에 쓸 수 없습니다."); } }
  }

  const pidFile = env.DRAFT_ROOM_PID_FILE ? resolve(cwd, env.DRAFT_ROOM_PID_FILE) : undefined;
  if (pidFile) { let ok = false; try { ok = statSync(dirname(pidFile)).isDirectory(); } catch { /* missing */ } if (!ok) error("PID_DIR_MISSING", "PID 파일 폴더가 없습니다."); }

  const config = errors.length ? null : { port, host, public: isPublic, allowedOrigins, trustedProxies, feedPath, report, reloadSeconds, stateFile, forbiddenRoots, pidFile };
  return { config, errors, warnings };
}

/** Redacted, line-oriented summary for operators and CI logs (no paths, no credentials). */
export function describeRoomConfig(result: RoomConfigResult): string[] {
  const lines: string[] = [];
  const config = result.config;
  if (config) {
    const report = config.report as { patch_id: string; cutoff: string };
    lines.push(`bind: ${config.public ? "PUBLIC" : "LOOPBACK"} port ${config.port}`);
    lines.push(`origins: ${config.allowedOrigins.join(", ")}`);
    lines.push(`trusted proxies: ${config.trustedProxies.length}`);
    lines.push(`feed: ${report.patch_id} ${report.cutoff}${config.reloadSeconds ? ` (reload every ${config.reloadSeconds}s)` : ""}`);
    lines.push(`storage: ${config.stateFile === undefined ? "ephemeral" : "file (path hidden)"}`);
  }
  for (const item of result.errors) lines.push(`ERROR ${item.code}: ${item.message}`);
  for (const item of result.warnings) lines.push(`WARN ${item.code}: ${item.message}`);
  lines.push(result.errors.length ? "RESULT: NOT READY" : "RESULT: READY");
  return lines;
}

import { fileURLToPath } from "node:url";
import { after } from "node:test";
import { createServer } from "./vite-server.mjs";

// 명시적 파일 목록으로 실행하는 node:test는 파일마다 별도 프로세스를 쓴다.
// 이 모듈은 그 파일 안에서만 서버와 SSR 변환 결과를 재사용한다.
// 테스트별 입력은 각 테스트가 만들며, 모듈 상태의 완전한 격리를 보장하지 않는다.
let pendingServer = null;

export async function openVite() {
  pendingServer ??= createServer({
    root: fileURLToPath(new URL("../", import.meta.url)),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  }).catch((error) => {
    pendingServer = null;
    throw error;
  });
  const server = await pendingServer;
  return Object.freeze({
    ssrLoadModule: (url) => server.ssrLoadModule(url),
    // 기존 테스트의 finally는 대여를 끝낼 뿐, 공용 서버를 닫지 않는다.
    close: async () => {},
  });
}

after(async () => {
  const pending = pendingServer;
  pendingServer = null;
  if (!pending) return;
  let server;
  try {
    server = await pending;
  } catch {
    // 시작 실패는 openVite를 호출한 테스트에 전달됐다.
    return;
  }
  // 종료 실패는 숨기지 않고 node:test의 훅 실패로 전달한다.
  await server.close();
});

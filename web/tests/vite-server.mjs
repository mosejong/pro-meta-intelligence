import { createServer as createViteServer } from "vite";

// LM45: 테스트가 띄우는 모든 Vite 서버의 공용 설정. `web/tests`에서 "vite"를 직접 불러오는
// 곳은 이 파일뿐이어야 한다(vite-server.test.mjs가 확인한다).
// Vite는 middlewareMode에서도 기본으로 root(`web` 폴더 전체)의 변경 감시를 켠다. 테스트는
// 실행 중 고친 소스를 다시 불러오지 않으므로 감시·HMR·웹소켓이 필요 없다.
export const NO_WATCH_SERVER = Object.freeze({ watch: null, hmr: false, ws: false });

/** 호출한 쪽의 옵션은 그대로 두고 감시·HMR·웹소켓만 항상 끈 새 옵션을 돌려준다. */
export function withoutWatch(options) {
  return { ...options, server: { ...options?.server, ...NO_WATCH_SERVER } };
}

/** Vite `createServer`와 같은 사용법. 감시를 켜는 옵션을 넘겨도 꺼진다. */
export function createServer(options) {
  return createViteServer(withoutWatch(options));
}

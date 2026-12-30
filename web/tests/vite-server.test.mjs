import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { createServer, withoutWatch } from "./vite-server.mjs";

const testsDir = path.dirname(fileURLToPath(import.meta.url));
// Vite 패키지를 직접 불러와도 되는 파일. 변경 감시나 HMR 자체를 시험하는 테스트가 생기면 이유와 함께
// 여기에만 더한다(지금은 그런 테스트가 없다).
const DIRECT_VITE_FILES = ["vite-server.mjs"];
// 따옴표로 감싼 vite 패키지 이름: 정적·동적 import, require, 하위 경로, node_modules 경로.
const VITE_SPECIFIER = /["'`](?:[^"'`\s]*node_modules\/)?vite(?:\/[^"'`\s]*)?["'`]/;

test("LM45 every test Vite server goes through vite-server.mjs, which keeps file watching off", async () => {
  // 1) 검사식 자체: 우회하는 모양은 잡고, 공용 파일을 쓰는 모양은 통과시킨다.
  const name = ["vi", "te"].join("");
  for (const bad of [
    `import { createServer } from "${name}";`, `import * as v from '${name}';`,
    `const v = await import("${name}");`, `require('${name}')`, `import(\`${name}\`)`,
    `import x from "${name}/dist/node/index.js";`, `import x from "../node_modules/${name}/dist/node/index.js";`,
  ]) assert.match(bad, VITE_SPECIFIER);
  for (const good of ['import { createServer } from "./vite-server.mjs";', 'import { openVite } from "./shared-vite.mjs";',
    'import react from "@vitejs/plugin-react";']) assert.doesNotMatch(good, VITE_SPECIFIER);

  // 2) web/tests 전체(e2e 포함)에서 직접 불러오는 파일은 허용 목록과 정확히 같다.
  const sources = readdirSync(testsDir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.[cm]?[jt]sx?$/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));
  assert.ok(sources.includes(path.join(testsDir, "shared-vite.mjs")), "scan reaches web/tests");
  const direct = sources.filter((file) => VITE_SPECIFIER.test(readFileSync(file, "utf8")))
    .map((file) => path.relative(testsDir, file).split(path.sep).join("/")).sort();
  assert.deepEqual(direct, DIRECT_VITE_FILES, "use createServer from tests/vite-server.mjs (file watching off)");

  // 3) 감시를 켜는 옵션을 넘겨도 꺼지고, 다른 옵션과 넘긴 객체는 그대로다.
  const root = path.dirname(testsDir);
  const input = { root, server: { middlewareMode: true, watch: {}, hmr: true, ws: undefined } };
  assert.deepEqual(withoutWatch(input), { root, server: { middlewareMode: true, watch: null, hmr: false, ws: false } });
  assert.deepEqual(input.server, { middlewareMode: true, watch: {}, hmr: true, ws: undefined });
  assert.deepEqual(withoutWatch(), { server: { watch: null, hmr: false, ws: false } });

  // 4) 실제 Vite 서버가 받은 최종 설정에서도 꺼져 있다.
  const vite = await createServer({ ...input, configFile: false, publicDir: false, appType: "custom", logLevel: "silent" });
  try {
    const { middlewareMode, watch, hmr, ws } = vite.config.server;
    assert.deepEqual({ middlewareMode, watch, hmr, ws }, { middlewareMode: true, watch: null, hmr: false, ws: false });
    assert.deepEqual(vite.watcher.getWatched(), {}, "nothing is watched");
  } finally {
    await vite.close();
  }
});

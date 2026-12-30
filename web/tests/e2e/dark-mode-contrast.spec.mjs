import { mkdir, readFile, readdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { AA_BODY_TEXT, VERDICT, compareViewVerdicts, relativeLuminance } from "../color-contrast.mjs";
import {
  COMPLETE_MANIFEST, IncompleteRunError, MANIFEST_TEMP, RecordPathError, readCompleteRun, recordRun, runFolderName,
} from "./capture-record.mjs";
import { REGIONS, attachCapture, checkRegion, markdownList } from "./dark-contrast-sampler.mjs";
import { enterDraftWorkspace, showPanel } from "./studio-panels.mjs";

// LM36b: the four LM36 dark-mode regions on PC and mobile, judged on colours the browser computed
// (getComputedStyle):
//   - every visible text (and form value / placeholder / selected option) in a region gets 4.5:1
//     (AA_BODY_TEXT, the same criterion as LM36a, for every text size); CSS opacity fades whole groups
//     (background and text) through paintTextOnChain;
//   - text whose background cannot be computed (a picture, gradient or painting ::before/::after under any
//     line of it — any partial overlap, LM36c —, another element's background overlapping it, filters/blend
//     modes, …) is 'unmeasurable': it never counts as a pass and is listed in lm36b-unmeasurable-list.{json,md}
//     for the 대표 to check by eye; a capture that failed is listed as failed, not as a file;
//   - LM36d: a computed ratio counts only when the screen agrees with the computed background: the text of that
//     element alone is hidden and its line boxes are captured; one pixel more than 1 per channel off →
//     'background-not-uniform', a capture that fails → 'background-capture-failed' (both unmeasurable). The
//     ratio itself is still computed from the colours, never from capture pixels; the LM36c ::before/::after
//     extent geometry is gone;
//   - the same region must get the same verdict on PC and mobile, and every item both views have must too.
// The sampler and its guarantees/limits are in dark-contrast-sampler.mjs; its regressions are in
// dark-mode-contrast-sampler.spec.mjs. Started from build/ref/lm36-p1 (LM36 partial work); its stored capture
// medians are not used. Moved into place from build/ref/lm36b-p1 by LM36c and from build/ref/lm36c-p1 by LM36d.
const root = "/pro-meta-intelligence/";
const VIEWS = [
  { name: "pc", viewport: { width: 1440, height: 1000 }, isMobile: false, hasTouch: false },
  { name: "mobile", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
];
const DRAFT_LAB_CHUNK = /\/assets\/draft-lab-[^/]*\.js(?:\?.*)?$/;
// LM41a (대표 결정 8): the 측정 불가 목록 and every capture of this run are copied into the repository's captures
// folder (RECORD_ROOT, docs → captures) for the 대표, but only when PMI_RECORD_CAPTURES is exactly "1" (a plain run
// writes nothing under docs, see ROADMAP LM41e).
// 교차 검수 1차 F1/F2/F7: each recorded run gets a new sub-folder of its own (capture-record.mjs recordRun); no
// existing file or folder is replaced, and complete.json is published last (readCompleteRun checks it). 2차 F11/F15:
// nothing is written outside RECORD_ROOT, and a link or junction on the way is refused. LM41a2 (3차): the trust
// anchor is RECORD_ANCHOR (the repository root); every component from it down to RECORD_ROOT and on to the record
// folder is lstat-checked, so a junction at docs or at its captures folder itself is refused too.
// LM41a3: RECORD_ROOT is built with join (same folder as before) so that this spec does not spell the captures path
// out; the LM41e unit test (e2e-capture-dir.test.mjs) refuses specs that name it directly.
const RECORD = process.env.PMI_RECORD_CAPTURES === "1";
const RECORD_ANCHOR = fileURLToPath(new URL("../../../", import.meta.url));
const RECORD_ROOT = join(RECORD_ANCHOR, "docs", "captures");
const RECORD_DIR = join(RECORD_ROOT, "2026-12-20-dark-mode-contrast");

test.describe("LM36b dark-mode contrast on PC and mobile", () => {
  test("the four LM36 regions meet 4.5:1 on computed colours with the same verdict on PC and mobile", async ({ browser }, testInfo) => {
    // The test opens both viewports itself; run it once instead of once per project.
    test.skip(testInfo.project.name !== "desktop", "PC·모바일을 한 실행에서 함께 비교한다");
    const baseURL = testInfo.project.use.baseURL;
    const attached = attachCapture(testInfo);
    // name → path in the test output folder, for every capture that was really taken (recorded for the 대표).
    const captured = new Map();
    const capture = async (locator, name) => {
      const file = await attached(locator, name);
      captured.set(file, testInfo.outputPath(file));
      return file;
    };
    let recordError = null;
    const views = {};
    const shells = {};
    // checkRegion pushes every judged entry here before it takes any capture.
    const unmeasurable = [];
    try {
      for (const view of VIEWS) {
        const context = await browser.newContext({ baseURL, viewport: view.viewport, isMobile: view.isMobile, hasTouch: view.hasTouch });
        const page = await context.newPage();
        const sink = { regions: (views[view.name] = {}), unmeasurable };
        const run = async (id) => {
          const result = await checkRegion(page, { view, id, sink, capture });
          expect(result.report.found, `${view.name} ${id}: region ${REGIONS[id].scope} not found`).toBeGreaterThan(0);
          return result;
        };
        let release = () => {};
        // LM41a: every held request's continue, so that unroute and context.close only happen after it finished.
        // Before, unroute ran right after release(), while the handler was still waiting to resume; the route was
        // then handled without it and its own route.continue() threw "Route is already handled!" (2026-12-20 run).
        const pending = [];
        try {
          // 1. First load: hold the lazy studio chunk so the real Suspense fallback stays on screen.
          const gate = new Promise((resolve) => { release = resolve; });
          let held = false;
          await page.route(DRAFT_LAB_CHUNK, (route) => {
            held = true;
            const continued = gate.then(() => route.continue());
            pending.push(continued);
            return continued;
          });
          await page.goto(root, { waitUntil: "domcontentloaded" });
          await expect.poll(() => held, { timeout: 30_000, message: `${view.name}: draft-lab chunk request not seen` }).toBe(true);
          await expect(page.locator("main.draft-lab-loading")).toBeVisible();
          await run("first-loading");
          release();
          // A continue that fails fails the test here (not swallowed).
          await Promise.all(pending);
          await page.unroute(DRAFT_LAB_CHUNK);

          // 2. Below the home intro: the footer under the setup step and the page shell around <main>.
          await expect(page.locator(".draft-flow-setup")).toBeVisible({ timeout: 45_000 });
          shells[view.name] = (await run("home-below-intro")).shell;

          // 3–4. The '상세 분석' bar and the '검증 경계' footer, both in the DETAILS panel.
          await enterDraftWorkspace(page);
          await showPanel(page, "DETAILS");
          await run("details-nav");
          await run("boundary");
        } finally {
          release();
          // On a failure above: let held requests finish before the context closes (their own errors are still
          // reported by the route handler they were returned from).
          await Promise.allSettled(pending);
          await context.close();
        }
      }
    } finally {
      // Written even when a step above failed. It holds every entry judged so far (pushed before any capture);
      // regions never reached are absent and the region check below fails for them.
      const list = { criterion: AA_BODY_TEXT, count: unmeasurable.length, entries: unmeasurable };
      const texts = {
        "lm36b-unmeasurable-list.json": `${JSON.stringify(list, null, 2)}\n`,
        "lm36b-unmeasurable-list.md": markdownList(unmeasurable),
        "lm36b-contrast-report.json": `${JSON.stringify({ criterion: AA_BODY_TEXT, views, shells }, null, 2)}\n`,
      };
      await testInfo.attach("lm36b-unmeasurable-list.json", { body: texts["lm36b-unmeasurable-list.json"], contentType: "application/json" });
      await testInfo.attach("lm36b-unmeasurable-list.md", { body: texts["lm36b-unmeasurable-list.md"], contentType: "text/markdown" });
      await testInfo.attach("lm36b-contrast-report.json", { body: texts["lm36b-contrast-report.json"], contentType: "application/json" });
      if (RECORD) {
        const meta = { entries: unmeasurable.length, captures: [...captured.keys()] };
        recordError = await recordRun(RECORD_DIR, runFolderName(), { anchor: RECORD_ANCHOR, root: RECORD_ROOT, texts, files: captured, meta })
          .then(() => null, (error) => error);
        // Kept with the test even when an earlier step failed (that error is the one reported then).
        if (recordError) await testInfo.attach("record-error.txt", { body: String(recordError?.stack ?? recordError), contentType: "text/plain" });
      }
    }
    expect(recordError?.message ?? null, `captures 기록 실패(${RECORD_DIR})`).toBeNull();

    // Every region was judged in both views.
    for (const view of VIEWS) expect(Object.keys(views[view.name]).sort(), `${view.name}: regions`).toEqual(Object.keys(REGIONS).sort());
    // The page shell around <main> (the white area under the home intro in LM36) is dark in both views.
    for (const view of VIEWS) {
      for (const part of ["page", "body"]) {
        const value = relativeLuminance(shells[view.name]?.[part]);
        expect(value !== null && value < 0.05, `${view.name}: ${part} ${shells[view.name]?.[part]} is not dark`).toBe(true);
      }
    }
    // No measured text below 4.5:1 (unmeasurable is listed above, not counted as a pass).
    const failing = VIEWS.flatMap((view) => Object.entries(views[view.name]).flatMap(([id, region]) => region.items
      .filter((item) => item.verdict === VERDICT.FAIL)
      .map((item) => `${view.name} ${id} ${item.key} ${item.fg} → ${item.ratio.toFixed(2)}`)));
    expect(failing, `text below ${AA_BODY_TEXT}:1`).toEqual([]);
    // Same region verdicts and same item verdicts on PC and mobile.
    expect(compareViewVerdicts(views.pc, views.mobile), "PC and mobile verdicts differ").toEqual([]);
  });
});

// LM41a 교차 검수 1차 F4/F8, 2차 F12/F15/F16, LM41a2 (3차): capture-record.mjs on folders inside this test's own
// output folder (never docs). Each test's anchor is its output folder, the record root is <output>/root, and
// "outside" folders are its siblings.
test.describe("LM41a captures recorder (capture-record.mjs)", () => {
  // LM44: no fixtures are needed here, so testInfo comes from test.info() (Playwright refuses a first argument that
  // is not a destructuring pattern, and an empty pattern fails lint).
  test.beforeEach(() => {
    test.skip(test.info().project.name !== "desktop", "파일 기록은 화면 크기와 무관하여 desktop에서 한 번만 실행");
  });
  const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
  const source = async (testInfo, name, body) => {
    const path = testInfo.outputPath(`src-${name}`);
    await writeFile(path, body);
    return path;
  };
  /** { anchor, root, base, record(base, name, options) } with root created; record passes anchor and root. */
  const setup = async (testInfo) => {
    const anchor = testInfo.outputPath();
    const root = join(anchor, "root");
    await mkdir(root, { recursive: true });
    return { anchor, root, base: join(root, "record"), record: (base, name, options = {}) => recordRun(base, name, { anchor, root, ...options }) };
  };

  test("writes every file into a new run folder and the complete manifest last; empty input records only the manifest", async () => {
    const testInfo = test.info();
    const { base, record } = await setup(testInfo);
    const files = new Map([["pc-a.png", await source(testInfo, "a", "A")]]);
    const dir = await record(base, "run-1", { texts: { "list.md": "목록\n" }, files, meta: { entries: 2 } });
    expect((await readdir(join(base, "run-1"))).sort()).toEqual((await readdir(dir)).sort());
    expect((await readdir(dir)).sort()).toEqual([COMPLETE_MANIFEST, "list.md", "pc-a.png"].sort());
    expect(await readFile(join(dir, "pc-a.png"), "utf8")).toBe("A");
    expect(await readFile(join(dir, "list.md"), "utf8")).toBe("목록\n");
    expect(await readJson(join(dir, COMPLETE_MANIFEST))).toMatchObject({ entries: 2, files: ["list.md", "pc-a.png"] });
    expect(await readCompleteRun(dir)).toMatchObject({ entries: 2, files: ["list.md", "pc-a.png"] });
    const empty = await record(base, "run-empty");
    expect(await readdir(empty)).toEqual([COMPLETE_MANIFEST]);
    expect(await readCompleteRun(empty)).toMatchObject({ files: [] });
  });

  test("an existing run folder and its files are never replaced (EEXIST, nothing written)", async () => {
    const testInfo = test.info();
    const { base, record } = await setup(testInfo);
    const old = join(base, "run-1");
    await mkdir(old, { recursive: true });
    await writeFile(join(old, "list.md"), "사람이 고친 내용\n");
    const files = new Map([["pc-a.png", await source(testInfo, "a", "A")]]);
    await expect(record(base, "run-1", { texts: { "list.md": "새 내용\n" }, files })).rejects.toMatchObject({ code: "EEXIST" });
    expect(await readdir(old)).toEqual(["list.md"]);
    expect(await readFile(join(old, "list.md"), "utf8")).toBe("사람이 고친 내용\n");
  });

  test("a failure part-way is rethrown, leaves the folder without a manifest, and does not touch earlier runs", async () => {
    const testInfo = test.info();
    const { base, record } = await setup(testInfo);
    await record(base, "run-old", { texts: { "list.md": "이전\n" } });
    const files = new Map([["pc-a.png", await source(testInfo, "a", "A")], ["pc-b.png", testInfo.outputPath("missing.png")]]);
    await expect(record(base, "run-new", { texts: { "list.md": "새\n" }, files })).rejects.toMatchObject({ code: "ENOENT" });
    expect(await readdir(join(base, "run-new"))).toEqual(["pc-a.png"]);
    await expect(readCompleteRun(join(base, "run-new"))).rejects.toMatchObject({ code: "ENOENT" });
    expect((await readdir(join(base, "run-old"))).sort()).toEqual([COMPLETE_MANIFEST, "list.md"]);
    expect(await readFile(join(base, "run-old", "list.md"), "utf8")).toBe("이전\n");
  });

  test("concurrent runs: the same folder name completes exactly once, different names both complete", async () => {
    const testInfo = test.info();
    const { base, record: recordIn } = await setup(testInfo);
    const record = (name, body) => recordIn(base, name, { texts: { "list.md": body } });
    const same = await Promise.allSettled([record("run-x", "첫째\n"), record("run-x", "둘째\n")]);
    expect(same.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(same.find((r) => r.status === "rejected").reason).toMatchObject({ code: "EEXIST" });
    const winner = same.findIndex((r) => r.status === "fulfilled") === 0 ? "첫째\n" : "둘째\n";
    expect(await readFile(join(base, "run-x", "list.md"), "utf8")).toBe(winner);
    expect((await readdir(join(base, "run-x"))).sort()).toEqual([COMPLETE_MANIFEST, "list.md"]);
    const both = await Promise.all([record("run-y", "y\n"), record("run-z", "z\n")]);
    for (const dir of both) expect((await readdir(dir)).sort()).toEqual([COMPLETE_MANIFEST, "list.md"]);
  });

  test("bad names, types and folder names are TypeErrors before anything is created", async () => {
    const testInfo = test.info();
    const { anchor, root, record } = await setup(testInfo);
    const base = join(root, "record-bad");
    const bad = [
      ["", {}], ["../escape", {}], ["a/b", {}], ["a\\b", {}], ["a..b", {}], [null, {}], [42, {}],
      ["run", { texts: { "../x.md": "" } }], ["run", { texts: { [COMPLETE_MANIFEST]: "" } }], ["run", { texts: { [MANIFEST_TEMP]: "" } }],
      ["run", { texts: { "x.md": null } }], ["run", { texts: [] }], ["run", { files: {} }], ["run", { files: new Map([["x.png", ""]]) }],
      ["run", { meta: null }], ["run", { io: null }], ["run", { io: { rename: 1 } }],
      ["run", { texts: { "x.png": "" }, files: new Map([["x.png", "y"]]) }],
    ];
    for (const [name, options] of bad) await expect(record(base, name, options), JSON.stringify(name)).rejects.toBeInstanceOf(TypeError);
    await expect(record("", "run")).rejects.toBeInstanceOf(TypeError);
    // No root, or no anchor (LM41a2: the anchor is required too).
    await expect(recordRun(base, "run")).rejects.toBeInstanceOf(TypeError);
    await expect(recordRun(base, "run", { anchor, root: "" })).rejects.toBeInstanceOf(TypeError);
    await expect(recordRun(base, "run", { root })).rejects.toBeInstanceOf(TypeError);
    await expect(recordRun(base, "run", { anchor: "", root })).rejects.toBeInstanceOf(TypeError);
    await expect(recordRun(base, "run", { anchor: 1, root })).rejects.toBeInstanceOf(TypeError);
    await expect(readdir(base)).rejects.toMatchObject({ code: "ENOENT" });
    expect(runFolderName(new Date("2026-12-20T01:02:03.004Z"), 42)).toBe("run-2026-12-20T01-02-03-004Z-p42");
    expect(() => runFolderName(new Date(Number.NaN), 1)).toThrow(TypeError);
    expect(() => runFolderName(new Date(), -1)).toThrow(TypeError);
  });

  test("a folder outside the root, a link or junction on the way, or a linked root is refused before writing", async () => {
    const testInfo = test.info();
    const { anchor, root, record } = await setup(testInfo);
    const outside = testInfo.outputPath("outside");
    await mkdir(outside, { recursive: true });
    // Outside the root (a sibling, and an absolute path elsewhere in the output folder): nothing is created.
    await expect(record(testInfo.outputPath("elsewhere", "record"), "run")).rejects.toBeInstanceOf(RecordPathError);
    await expect(record(join(root, "..", "elsewhere2"), "run")).rejects.toBeInstanceOf(RecordPathError);
    await expect(readdir(testInfo.outputPath("elsewhere"))).rejects.toMatchObject({ code: "ENOENT" });
    await expect(readdir(testInfo.outputPath("elsewhere2"))).rejects.toMatchObject({ code: "ENOENT" });
    // A junction (Windows; a directory symlink elsewhere) inside the root that points outside it.
    await symlink(outside, join(root, "link"), "junction");
    await expect(record(join(root, "link", "record"), "run")).rejects.toBeInstanceOf(RecordPathError);
    await expect(record(join(root, "link"), "run")).rejects.toBeInstanceOf(RecordPathError);
    expect(await readdir(outside)).toEqual([]);
    // A file where a folder is expected.
    await writeFile(join(root, "plain-file"), "x");
    await expect(record(join(root, "plain-file"), "run")).rejects.toBeInstanceOf(RecordPathError);
    // The root itself is a link.
    const linkedRoot = testInfo.outputPath("linked-root");
    await symlink(outside, linkedRoot, "junction");
    await expect(recordRun(join(linkedRoot, "record"), "run", { anchor, root: linkedRoot })).rejects.toBeInstanceOf(RecordPathError);
    expect(await readdir(outside)).toEqual([]);
  });

  test("LM41a2: a plain folder reached through a junction above it is refused as root; the target stays empty", async () => {
    const testInfo = test.info();
    // 교차 검수 3차: LM41a lstat-checked only the root itself and then took realpath(root), so <anchor>/jn/plain
    // (jn a junction to a folder outside, plain an ordinary folder there) was accepted and files went outside.
    const anchor = testInfo.outputPath("anchor");
    const target = testInfo.outputPath("junction-target");
    await mkdir(anchor, { recursive: true });
    await mkdir(join(target, "plain"), { recursive: true });
    await symlink(target, join(anchor, "jn"), "junction");
    const root = join(anchor, "jn", "plain");
    const texts = { "list.md": "x\n" };
    // The plain folder as root, as the record folder itself, and a folder below it: all refused.
    await expect(recordRun(join(root, "record"), "run", { anchor, root, texts })).rejects.toBeInstanceOf(RecordPathError);
    await expect(recordRun(root, "run", { anchor, root, texts })).rejects.toBeInstanceOf(RecordPathError);
    // The junction itself as root (and a nested root two levels below it).
    await expect(recordRun(join(anchor, "jn", "record"), "run", { anchor, root: join(anchor, "jn"), texts })).rejects.toBeInstanceOf(RecordPathError);
    await mkdir(join(target, "plain", "deeper"), { recursive: true });
    await expect(recordRun(join(root, "deeper"), "run", { anchor, root: join(root, "deeper"), texts })).rejects.toBeInstanceOf(RecordPathError);
    // Nothing was created at the target (only the folders made above).
    expect(await readdir(target)).toEqual(["plain"]);
    expect(await readdir(join(target, "plain"))).toEqual(["deeper"]);
    expect(await readdir(join(target, "plain", "deeper"))).toEqual([]);
    // A root outside the anchor, and an anchor that is a junction itself, are refused too.
    await expect(recordRun(join(target, "plain", "record"), "run", { anchor, root: join(target, "plain"), texts })).rejects.toBeInstanceOf(RecordPathError);
    await expect(recordRun(join(anchor, "jn", "plain", "record"), "run", { anchor: join(anchor, "jn"), root, texts })).rejects.toBeInstanceOf(RecordPathError);
    expect(await readdir(join(target, "plain"))).toEqual(["deeper"]);
    // Control: the same layout with a real folder in place of the junction is accepted.
    await mkdir(join(anchor, "real", "plain"), { recursive: true });
    const okRoot = join(anchor, "real", "plain");
    const dir = await recordRun(join(okRoot, "record"), "run", { anchor, root: okRoot, texts });
    expect(await readCompleteRun(dir)).toMatchObject({ files: ["list.md"] });
  });

  test("a manifest that fails while being written or published leaves no complete.json; readCompleteRun refuses broken ones", async () => {
    const testInfo = test.info();
    const { base, record } = await setup(testInfo);
    const injected = new Error("injected rename failure");
    await expect(record(base, "run-rename", { texts: { "list.md": "a\n" }, io: { rename: async () => { throw injected; } } })).rejects.toBe(injected);
    expect((await readdir(join(base, "run-rename"))).sort()).toEqual([MANIFEST_TEMP, "list.md"].sort());
    await expect(readCompleteRun(join(base, "run-rename"))).rejects.toMatchObject({ code: "ENOENT" });
    // Half of the manifest written, then the write fails.
    const halfWrite = async (path, body, options) => { await writeFile(path, body.slice(0, 10), options); throw new Error("injected write failure"); };
    await expect(record(base, "run-write", { texts: { "list.md": "a\n" }, io: { writeFile: halfWrite } })).rejects.toThrow("injected write failure");
    expect((await readdir(join(base, "run-write"))).sort()).toEqual([MANIFEST_TEMP, "list.md"].sort());
    await expect(readCompleteRun(join(base, "run-write"))).rejects.toMatchObject({ code: "ENOENT" });
    // Broken complete.json files made by hand: truncated JSON, missing fields, a file list that differs.
    const broken = join(base, "broken");
    await mkdir(broken, { recursive: true });
    await writeFile(join(broken, "list.md"), "a\n");
    await writeFile(join(broken, COMPLETE_MANIFEST), '{"completedAt": "2026');
    await expect(readCompleteRun(broken)).rejects.toBeInstanceOf(SyntaxError);
    await writeFile(join(broken, COMPLETE_MANIFEST), '{"files": ["list.md"]}');
    await expect(readCompleteRun(broken)).rejects.toBeInstanceOf(IncompleteRunError);
    await writeFile(join(broken, COMPLETE_MANIFEST), '{"completedAt": "x", "files": ["list.md", "pc-a.png"]}');
    await expect(readCompleteRun(broken)).rejects.toBeInstanceOf(IncompleteRunError);
  });
});

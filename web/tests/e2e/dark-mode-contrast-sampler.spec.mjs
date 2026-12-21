import { expect, test } from "@playwright/test";
import { CHANNEL_TOLERANCE, PAGE_COLOR, VERDICT, contrastRatio, paintTextOnChain, parseColor } from "../color-contrast.mjs";
import { decodePng } from "../png-pixels.mjs";
import { checkRegion, markdownList } from "./dark-contrast-sampler.mjs";

// LM36b regressions for dark-contrast-sampler.mjs on fixed HTML (page.setContent; the app is not used):
// every line of a text is hit-tested, ::before/::after backgrounds block, opacity fades whole groups, and the
// 대표 확인 목록 keeps its entries when sampling or a capture fails. LM36c adds: an overlap of exactly 1px or
// less than 1px is unmeasurable (no tolerance). LM36d replaces the LM36c ::before/::after extent geometry with the
// hidden-text screen check: every counterexample of the conversation-297 review (explicit size and min-size that
// overflow, fractional host size, scaled ancestor, the pseudo-element's own zoom, a float overflowing to the left,
// a 0.5px reach) puts a ::after/::before 0.3–0.5px into the text line where none of the three sampled points is,
// and each must come out "background-not-uniform". Each case has a guard that the geometry really is what it says
// (the paint reaches the line, the host box does not, no sampled point is inside), so a browser that lays it out
// differently fails the guard instead of passing the case. Moved into place from build/ref/lm36c-p1 by LM36d.
// LM36d 교차 검수 1차: a currentColor border under the text (F1), paint in the strip a scaled form field would lose
// (F2) and an injected restore failure (F4) each have a regression test.
// Viewport-independent, so it runs in the desktop project only (skipped once per test in mobile-width).
// LM41a (2026-12-20 real run): the "line box" the sampler captures is the text node's client rect, i.e. the font's
// content area, which on the run machine is taller than the 20px line-height (a text at y = 0 got "line box off
// screen"; a 20px-high background did not cover the captured rows). The fixture premise "the background box holds the
// whole line box" is restored with 4px of padding (#case-plain top, the faded panel, #panel), and each of those tests
// now has a guard that fails if a browser lays the line box outside it, instead of changing the expected verdicts.
// LM41f: three tests at the end (SMOOTH_FIXTURE, OFFSCREEN_FIXTURE) — scrolling under html { scroll-behavior: smooth }
// (capture, and hit test of an off-screen multi-line target) and a page found moved after the capture.
// LM41g: smoothGuard waits for the smooth scroll to end before the instant scroll to the top (no frame counting).
const FIXTURE = `<!doctype html><html><head><meta charset="utf-8"><style>
  html { background: ${PAGE_COLOR}; }
  body { margin: 0; background: transparent; color: #ececea; font: 16px/20px sans-serif; }
  section { margin: 0 0 24px; }
  p { margin: 0; }
  #case-plain { padding-top: 4px; }
  #pseudo-box { position: relative; }
  #pseudo-box::before { content: ""; position: absolute; inset: 0; background: linear-gradient(#fff, #000); z-index: -1; }
</style></head><body>
  <section id="case-plain"><p>평범한 글자</p></section>
  <section id="case-fade"><p style="opacity: 0.6; background: #fff; color: #000; padding: 4px 0">흐린 흰 패널 위 검은 글자</p></section>
  <section id="case-lines" style="position: relative; width: 200px">
    <canvas width="200" height="16" style="position: absolute; left: 0; top: 22px; width: 200px; height: 16px"></canvas>
    <p id="lines-text" style="position: relative; z-index: 1; width: 200px">첫 줄은 빈 바탕 위에 있고 둘째 줄 밑에만 그림이 깔려 있는 긴 글자입니다 셋째 줄까지 이어집니다</p>
  </section>
  <section id="case-pseudo"><div id="pseudo-box">그라데이션 장식 위 글자</div></section>
  <section id="case-small" style="position: relative; width: 200px">
    <canvas id="small-picture" width="12" height="12" style="position: absolute; left: 40px; top: 24px; width: 12px; height: 12px"></canvas>
    <p id="small-text" style="position: relative; z-index: 1; width: 200px">작은 그림이 둘째 줄의 사분의 일 지점에만 겹쳐 세 검사점을 모두 피하는 긴 글자입니다 셋째 줄까지 이어집니다</p>
  </section>
  <section id="case-edge" style="position: relative; width: 400px; height: 40px">
    <p id="edge-text" style="position: relative; z-index: 1; display: inline-block; white-space: nowrap">한 줄 글자</p>
  </section>
</body></html>`;
const view = { name: "fixture" };
const region = (scope) => ({ label: `고정 HTML ${scope}`, scope });
const okCapture = async (locator, name) => `${name}.png`;
const verdicts = (report) => report.items.map(({ verdict, reason }) => [verdict, reason]);
const judgeScope = async (page, id, scope, extra = {}) => {
  const sink = { regions: {}, unmeasurable: [] };
  const { report } = await checkRegion(page, { view, id, region: region(scope), sink, capture: okCapture, ...extra });
  return { report, sink, verdicts: verdicts(report) };
};
/**
 * LM41a guard: the line boxes (client rects of the own text nodes of `text`, as the sampler reads them) — how many,
 * whether all lie fully on screen, and whether all lie inside the border box of `box` (null when no box is given).
 */
const lineGeometry = (page, text, box = null) => page.evaluate(([textSelector, boxSelector]) => {
  const el = document.querySelector(textSelector);
  const lines = [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim()).flatMap((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
  });
  const outer = boxSelector ? document.querySelector(boxSelector).getBoundingClientRect() : null;
  return {
    lines: lines.length,
    onScreen: lines.every((r) => r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight),
    inside: outer ? lines.every((r) => r.left >= outer.left && r.top >= outer.top && r.right <= outer.right && r.bottom <= outer.bottom) : null,
  };
}, [text, box]);

/**
 * Browser side: replace the LM36d case (style sheet `css`, a section with `html` at the end of <body>), then move
 * `text` (absolute, in the section) so that the `edge` ("top", "right" or "left") of its first line box is at
 * host box[`at.from`] + `at.offset` viewport px (the other axis: host left + `at.left` / host top + `at.top`).
 * Returns the guard geometry: the line box, whether the host box touches it, whether elementsFromPoint finds the
 * host (= its ::before/::after, the host itself painting nothing) in the 0.25px strip of the line at that edge, and
 * at how many of the three sampled points it finds the host.
 */
const PLACE = ({ css, html, host, text, edge, at }) => {
  document.querySelector("#lm36d-case")?.remove();
  document.querySelector("#lm36d-css")?.remove();
  const style = document.createElement("style");
  style.id = "lm36d-css";
  style.textContent = css;
  document.head.append(style);
  const section = document.createElement("section");
  section.id = "lm36d-case";
  section.style.cssText = "position: relative; width: 600px; height: 200px";
  section.innerHTML = html;
  document.body.append(section);
  const hostEl = document.querySelector(host);
  const textEl = document.querySelector(text);
  const lineOf = () => { const range = document.createRange(); range.selectNodeContents(textEl.firstChild); return range.getClientRects()[0]; };
  const origin = section.getBoundingClientRect();
  const hostRect = hostEl.getBoundingClientRect();
  textEl.style.cssText = "position: absolute; margin: 0; white-space: nowrap; left: 300px; top: 100px";
  // Offset of the line box inside the <p>, then move the line edge to the target.
  const first = lineOf();
  const dx = first.left - origin.left - 300;
  const dy = first.top - origin.top - 100;
  const width = first.width;
  const target = hostRect[at.from] + at.offset;
  if (edge === "top") {
    textEl.style.left = `${hostRect.left + (at.left ?? 0) - origin.left - dx}px`;
    textEl.style.top = `${target - origin.top - dy}px`;
  } else {
    textEl.style.left = `${(edge === "right" ? target - width : target) - origin.left - dx}px`;
    textEl.style.top = `${hostRect.top + (at.top ?? 0) - origin.top - dy}px`;
  }
  const line = lineOf();
  const inset = Math.min(2, line.width / 4);
  const y = line.top + line.height / 2;
  const points = [line.left + inset, line.left + line.width / 2, line.right - inset].map((x) => ({ x, y }));
  // The strip of the line the paint should reach: its top, right or left 0.25px.
  const probe = edge === "top" ? { x: line.left + 5, y: line.top + 0.25 }
    : edge === "right" ? { x: line.right - 0.25, y } : { x: line.left + 0.25, y };
  const hostAtProbe = document.elementsFromPoint(probe.x, probe.y).includes(hostEl);
  const hostAtPoints = points.filter(({ x, y: py }) => document.elementsFromPoint(x, py).includes(hostEl)).length;
  const touchesHost = Math.min(line.right, hostRect.right) - Math.max(line.left, hostRect.left) > 0
    && Math.min(line.bottom, hostRect.bottom) - Math.max(line.top, hostRect.top) > 0;
  return { line: { left: line.left, top: line.top, right: line.right, bottom: line.bottom }, touchesHost, hostAtProbe, hostAtPoints };
};

test.describe("LM36b contrast sampler regressions", () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "고정 HTML은 화면 크기와 무관하여 desktop에서 한 번만 실행");
    await page.setViewportSize({ width: 800, height: 600 });
    await page.setContent(FIXTURE);
  });

  test("plain text on the page colour passes with a chain up to <html>, and its hidden-text capture is uniform", async ({ page }) => {
    // LM41a guard: the whole line box is on screen (without the 4px top padding its top was above y = 0).
    expect(await lineGeometry(page, "#case-plain p")).toMatchObject({ lines: 1, onScreen: true });
    const { report, sink } = await judgeScope(page, "plain", "#case-plain");
    expect(report.verdict).toBe(VERDICT.PASS);
    expect(report.items).toHaveLength(1);
    expect(report.items[0].chain.at(-1).background).toBe("rgb(17, 18, 20)");
    // LM36d: the pass rests on a capture of every pixel of the line box, all equal to the page colour.
    expect(report.items[0].uniformity).toMatchObject({ uniform: true, lines: 1, mismatched: 0, error: null });
    expect(report.items[0].uniformity.pixels).toBeGreaterThan(0);
    expect(report.items[0].uniformity.maxDifference).toBeLessThanOrEqual(CHANNEL_TOLERANCE);
    expect(sink.unmeasurable).toEqual([]);
  });

  test("opacity fades the white panel and the black text together (F6)", async ({ page }) => {
    // LM41a guard: every captured row lies on the faded white panel (its border box, padding included).
    expect(await lineGeometry(page, "#case-fade p", "#case-fade p")).toMatchObject({ lines: 1, onScreen: true, inside: true });
    const { report } = await judgeScope(page, "fade", "#case-fade");
    const [item] = report.items;
    // The text colour is not pre-faded; the opacity is in the chain.
    expect(item.fg).toBe("rgb(0, 0, 0)");
    expect(item.chain[0]).toEqual({ background: "rgb(255, 255, 255)", opacity: 0.6 });
    // By hand: background 0.6·255 + 0.4·(17, 18, 20), text 0.4·(17, 18, 20).
    const byHand = contrastRatio({ r: 6.8, g: 7.2, b: 8 }, { r: 159.8, g: 160.2, b: 161 });
    expect(item.ratio).toBeCloseTo(byHand, 1);
    expect(item.ratio).toBeCloseTo(contrastRatio(...Object.values(paintTextOnChain("#000", [{ background: "#fff", opacity: 0.6 }, { background: PAGE_COLOR }]))), 6);
    expect(item.verdict).toBe(item.ratio >= 4.5 ? VERDICT.PASS : VERDICT.FAIL);
    // The screen agreed with the float background 159.8, 160.2, 161 within 1 per channel.
    expect(item.uniformity).toMatchObject({ uniform: true, mismatched: 0 });
  });

  test("a picture under the second line only makes the text unmeasurable (F1/F5)", async ({ page }) => {
    // Guard on the fixture itself: several lines, and the first one clear of the canvas (top 22px), so a
    // first-line-only check would have passed this text.
    const lines = await page.evaluate(() => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector("#lines-text").firstChild);
      const top = document.querySelector("#case-lines").getBoundingClientRect().top;
      return [...range.getClientRects()].map((box) => ({ top: box.top - top, bottom: box.bottom - top }));
    });
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines[0].bottom).toBeLessThanOrEqual(22);
    const { report, sink } = await judgeScope(page, "lines", "#case-lines");
    expect(verdicts(report)).toEqual([[VERDICT.UNMEASURABLE, "text-over-picture"]]);
    expect(report.verdict).toBe(VERDICT.UNMEASURABLE);
    expect(sink.unmeasurable.map(({ reason, captureStatus }) => [reason, captureStatus])).toEqual([["text-over-picture", "ok"]]);
  });

  test("a small picture between the three sampled points is still caught by box overlap (F9/F13/F14)", async ({ page }) => {
    // Guard on the fixture itself: the 12×12 canvas overlaps a line box, yet none of the three sampled points
    // (left+2, middle, right−2 at mid-height) of any line falls inside it, so a point-only check would pass it.
    const geometry = await page.evaluate(() => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector("#small-text").firstChild);
      const pic = document.querySelector("#small-picture").getBoundingClientRect();
      const lines = [...range.getClientRects()].filter((box) => box.width > 0 && box.height > 0);
      const inside = (x, y) => x >= pic.left && x <= pic.right && y >= pic.top && y <= pic.bottom;
      const pointHits = lines.flatMap((box) => {
        const inset = Math.min(2, box.width / 4);
        const y = box.top + box.height / 2;
        return [box.left + inset, box.left + box.width / 2, box.right - inset].filter((x) => inside(x, y));
      });
      const overlaps = lines.filter((box) => Math.min(box.right, pic.right) - Math.max(box.left, pic.left) > 0
        && Math.min(box.bottom, pic.bottom) - Math.max(box.top, pic.top) > 0);
      return { lines: lines.length, pointHits: pointHits.length, overlaps: overlaps.length };
    });
    expect(geometry.lines).toBeGreaterThanOrEqual(2);
    expect(geometry.pointHits).toBe(0);
    expect(geometry.overlaps).toBeGreaterThanOrEqual(1);
    const { report } = await judgeScope(page, "small", "#case-small");
    expect(verdicts(report)).toEqual([[VERDICT.UNMEASURABLE, "text-over-picture"]]);
    expect(report.verdict).toBe(VERDICT.UNMEASURABLE);
  });

  test("LM36c: an overlap of exactly 1px or less than 1px is unmeasurable; a 2px gap still passes", async ({ page }) => {
    // Places a canvas next to the one line of #edge-text so that it overlaps the line box by `overlapX` px at
    // the right edge (full line height) or by `overlapY` px at the bottom edge, then measures the real overlap
    // and whether any of the three sampled points falls inside the canvas.
    const place = (spec) => page.evaluate(({ overlapX, overlapY, gapX }) => {
      document.querySelector("#edge-picture")?.remove();
      const section = document.querySelector("#case-edge");
      const range = document.createRange();
      range.selectNodeContents(document.querySelector("#edge-text").firstChild);
      const [line] = [...range.getClientRects()].filter((box) => box.width > 0 && box.height > 0);
      const origin = section.getBoundingClientRect();
      const canvas = document.createElement("canvas");
      canvas.id = "edge-picture";
      canvas.width = 10; canvas.height = 10;
      let left; let top; let width; let height;
      if (overlapY !== undefined) {
        left = line.left + 10; top = line.bottom - overlapY; width = 10; height = 10;
      } else {
        left = gapX !== undefined ? line.right + gapX : line.right - overlapX; top = line.top; width = 10; height = line.height;
      }
      Object.assign(canvas.style, {
        position: "absolute", left: `${left - origin.left}px`, top: `${top - origin.top}px`, width: `${width}px`, height: `${height}px`,
      });
      section.append(canvas);
      const pic = canvas.getBoundingClientRect();
      const inset = Math.min(2, line.width / 4);
      const y = line.top + line.height / 2;
      const pointHits = [line.left + inset, line.left + line.width / 2, line.right - inset]
        .filter((x) => x >= pic.left && x <= pic.right && y >= pic.top && y <= pic.bottom).length;
      return {
        width: Math.min(line.right, pic.right) - Math.max(line.left, pic.left),
        height: Math.min(line.bottom, pic.bottom) - Math.max(line.top, pic.top),
        pointHits,
      };
    }, spec);
    const judge = async (id) => (await judgeScope(page, id, "#case-edge")).verdicts;

    // Exactly 1px wide, full line height: the old "more than 1px" rule skipped this.
    let geometry = await place({ overlapX: 1 });
    expect(geometry.width).toBeCloseTo(1, 1);
    expect(geometry.height).toBeGreaterThan(1);
    expect(geometry.pointHits).toBe(0);
    expect(await judge("edge-1px-wide")).toEqual([[VERDICT.UNMEASURABLE, "text-over-picture"]]);

    // Exactly 1px high.
    geometry = await place({ overlapY: 1 });
    expect(geometry.height).toBeCloseTo(1, 1);
    expect(geometry.width).toBeGreaterThan(1);
    expect(geometry.pointHits).toBe(0);
    expect(await judge("edge-1px-high")).toEqual([[VERDICT.UNMEASURABLE, "text-over-picture"]]);

    // Less than 1px: half a pixel wide, a quarter pixel high.
    geometry = await place({ overlapX: 0.5 });
    expect(geometry.width).toBeGreaterThan(0);
    expect(geometry.width).toBeLessThan(1);
    expect(geometry.pointHits).toBe(0);
    expect(await judge("edge-half-px")).toEqual([[VERDICT.UNMEASURABLE, "text-over-picture"]]);
    geometry = await place({ overlapY: 0.25 });
    expect(geometry.height).toBeGreaterThan(0);
    expect(geometry.height).toBeLessThan(1);
    expect(geometry.pointHits).toBe(0);
    expect(await judge("edge-quarter-px")).toEqual([[VERDICT.UNMEASURABLE, "text-over-picture"]]);

    // Control: 2px apart, no overlap — the same text passes (the rule does not block everything).
    geometry = await place({ gapX: 2 });
    expect(geometry.width).toBeLessThan(0);
    expect(await judge("edge-gap")).toEqual([[VERDICT.PASS, null]]);
  });

  test("LM36d: a ::after moved out of its host onto the text is unmeasurable; moved far away it no longer blocks", async ({ page }) => {
    // The host and its painting ::after (absolute, inset 0 160px 0 0 → the left 40px of the 200×20 host) sit at
    // the top of the section; the text is 40px below, outside the host box. LM36c marked every moved ::after
    // "pseudo-element-extent-unknown" from its computed style; LM36d looks at where it really paints instead:
    // moved onto the text (transform, negative inset, relative offset) the hit test at the left sampled point
    // finds it, moved far away (far) it is not under the text, so the text is measured (and the capture of the
    // line box confirms the background).
    await page.evaluate(() => {
      const style = document.createElement("style");
      style.textContent = `
        #case-escape { position: relative; height: 300px; width: 400px; }
        #escape-host { position: relative; width: 200px; height: 20px; }
        #escape-host::after { content: ""; position: absolute; inset: 0 160px 0 0; background: #fff; }
        #escape-host.moved::after { transform: translateY(40px); }
        #escape-host.far::after { transform: translateY(200px); }
        #escape-host.inset::after { inset: 40px 160px -40px 0; }
        #escape-host.offset::after { position: relative; display: block; inset: 40px auto auto 0; width: 40px; height: 20px; }
        #escape-text { position: absolute; left: 0; top: 40px; margin: 0; white-space: nowrap; }
      `;
      document.head.append(style);
      const section = document.createElement("section");
      section.id = "case-escape";
      section.innerHTML = '<div id="escape-host"></div><p id="escape-text">장식 밖에 놓인 글자</p>';
      document.body.append(section);
    });
    const setCase = (name) => page.evaluate((value) => { document.querySelector("#escape-host").className = value; }, name);
    const judge = async (id) => (await judgeScope(page, id, "#escape-text")).verdicts;
    // Guard: the text line does not touch the host box.
    const apart = await page.evaluate(() => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector("#escape-text").firstChild);
      const [line] = range.getClientRects();
      const host = document.querySelector("#escape-host").getBoundingClientRect();
      return Math.min(line.bottom, host.bottom) - Math.max(line.top, host.top);
    });
    expect(apart).toBeLessThan(0);

    await setCase("");
    expect(await judge("escape-inside")).toEqual([[VERDICT.PASS, null]]);
    for (const name of ["moved", "inset", "offset"]) {
      await setCase(name);
      expect(await judge(`escape-${name}`), name).toEqual([[VERDICT.UNMEASURABLE, "pseudo-element-background"]]);
    }
    await setCase("far");
    expect(await judge("escape-far")).toEqual([[VERDICT.PASS, null]]);
  });

  test("LM36d: a ::after that overflows by its height or min-height 0.5px into the line is background-not-uniform", async ({ page }) => {
    // 검수 1차 F1/F2/F6, conversation-297 review: inset 0 160px 0 0 (all ≥ 0) but an explicit height or a
    // min-height makes the ::after taller than its 200×20 host, reaching 0.5px into the text line below. No
    // geometry is computed for it any more; the hidden-text capture of the line's top pixel row shows it.
    const css = `
      #size-host { position: relative; width: 200px; height: 20px; }
      #size-host::after { content: ""; position: absolute; inset: 0 160px 0 0; background: #fff; }
      #size-host.tall::after { height: 40.5px; }
      #size-host.min-tall::after { min-height: 40.5px; }
      #size-host.fit::after { width: 30px; height: 10px; }
    `;
    for (const name of ["tall", "min-tall"]) {
      const g = await page.evaluate(PLACE, {
        css, html: `<div id="size-host" class="${name}"></div><p id="size-text">크기로 넘친 장식 아래 글자</p>`,
        host: "#size-host", text: "#size-text", edge: "top", at: { from: "top", offset: 40 },
      });
      // Guard: the host box does not touch the line, the ::after is hit inside the line's top 0.25px strip, and
      // at none of the three sampled points.
      expect(g.touchesHost, name).toBe(false);
      expect(g.hostAtProbe, name).toBe(true);
      expect(g.hostAtPoints, name).toBe(0);
      expect((await judgeScope(page, `size-${name}`, "#size-text")).verdicts, name).toEqual([[VERDICT.UNMEASURABLE, "background-not-uniform"]]);
    }
    // Control: an explicit size that fits inside the host → passes.
    const fit = await page.evaluate(PLACE, {
      css, html: '<div id="size-host" class="fit"></div><p id="size-text">크기로 넘친 장식 아래 글자</p>',
      host: "#size-host", text: "#size-text", edge: "top", at: { from: "top", offset: 40 },
    });
    expect(fit.hostAtProbe).toBe(false);
    expect((await judgeScope(page, "size-fit", "#size-text")).verdicts).toEqual([[VERDICT.PASS, null]]);
  });

  test("LM36d: fractional host, fixed, scaled host, width and min-width overflows are background-not-uniform", async ({ page }) => {
    // 검수 2차 F8–F14 and the conversation-297 review. Each ::after reaches 0.3–0.5px past its host into the line:
    //   round  — host 20.6px high, ::after height 21px (text line top at host top + 20.6);
    //   fixed  — the same with position: fixed inside a `contain: layout` host (its containing block);
    //   scaled — host scale(2), ::after 20.75 local px (41.5 viewport px; text line top at host top + 40). LM41a: the
    //            LM36d value 20.25 local px (reach 0.5 viewport px) came out "pass" in the 2026-12-20 real run. What is
    //            known: the sampler returned pass, i.e. every captured pixel was within CHANNEL_TOLERANCE (1) of the
    //            page colour — not necessarily identical. The cause (paint snapped in local px before the scale, or a
    //            sampler defect) is a guess, not confirmed (원인 추정, 미확인); the 20.25 case is kept unchanged in the
    //            "LM41a diagnosis" test below, which checks the sampler against an independent capture. 20.75 local px
    //            reaches 1.5 viewport px, so row "host top + 40" should be painted whether the paint is snapped or
    //            anti-aliased; it is still a scaled-host overflow outside the host box and the sampled points;
    //   wide / min-wide — host 200.6px wide, ::after width / min-width 201px (text beside the host, line left at
    //            host left + 200.7, 0.3px under the ::after).
    // fit is the control: a ::after inside the host → passes.
    const css = `
      #bound-host { position: relative; width: 200px; height: 20px; }
      #bound-host::after { content: ""; position: absolute; inset: 0 160px 0 0; background: #fff; }
      #bound-host.round, #bound-host.fixed { height: 20.6px; }
      #bound-host.round::after, #bound-host.fixed::after { height: 21px; }
      #bound-host.fixed { contain: layout; }
      #bound-host.fixed::after { position: fixed; }
      #bound-host.scaled { transform: scale(2); transform-origin: 0 0; }
      #bound-host.scaled::after { height: 20.75px; }
      #bound-host.wide, #bound-host.min-wide { width: 200.6px; }
      #bound-host.wide::after { width: 201px; }
      #bound-host.min-wide::after { min-width: 201px; }
      #bound-host.fit::after { height: 20px; }
    `;
    const html = (name) => `<div id="bound-host" class="${name}"></div><p id="bound-text">경계 바로 밖 글자</p>`;
    const cases = [
      ["round", "top", { from: "top", offset: 20.6 }],
      ["fixed", "top", { from: "top", offset: 20.6 }],
      ["scaled", "top", { from: "top", offset: 40 }],
      ["wide", "left", { from: "left", offset: 200.7, top: 1 }],
      ["min-wide", "left", { from: "left", offset: 200.7, top: 1 }],
    ];
    for (const [name, edge, at] of cases) {
      const g = await page.evaluate(PLACE, { css, html: html(name), host: "#bound-host", text: "#bound-text", edge, at });
      expect(g.touchesHost, name).toBe(false);
      expect(g.hostAtProbe, name).toBe(true);
      expect(g.hostAtPoints, name).toBe(0);
      expect((await judgeScope(page, `bound-${name}`, "#bound-text")).verdicts, name).toEqual([[VERDICT.UNMEASURABLE, "background-not-uniform"]]);
    }
    const fit = await page.evaluate(PLACE, { css, html: html("fit"), host: "#bound-host", text: "#bound-text", edge: "top", at: { from: "top", offset: 20.6 } });
    expect(fit.hostAtProbe).toBe(false);
    expect((await judgeScope(page, "bound-fit", "#bound-text")).verdicts).toEqual([[VERDICT.PASS, null]]);
  });

  test("LM41a diagnosis: the original LM36d scaled case (20.25 local px) — the sampler agrees with an independent capture", async ({ page }, testInfo) => {
    // 교차 검수 1차 F5/F9, 2차 F13/F14/F17: the 2026-12-20 run gave "pass" for this case. Why is NOT asserted here
    // (the cause is only a guess); this test keeps the original geometry (with all three LM36d guards, hostAtProbe
    // included) and checks the sampler against a capture of its own: the text is made transparent and a strip is
    // captured with page.screenshot (device scale) over the columns the sampler's lineClip takes (floor(left) …
    // ceil(right)) and from 3 CSS px above floor(top) to 3 CSS px below ceil(bottom). Each device-pixel row's largest
    // channel difference from the page colour is reported, with the row's class:
    //   sampler — inside floor(top) … ceil(bottom), the rows lineClip captures (partly covered edge rows included);
    //   full    — sampler rows lying wholly inside the line box; partial — sampler rows that are not;
    //   above   — rows that end at or above the line top (the ::after must show there: paint exists and is seen).
    // The sampler's verdict must follow the same rows: largest difference over the sampler rows > CHANNEL_TOLERANCE
    // ⇔ "background-not-uniform", otherwise "pass"; its own maxDifference must equal that largest difference. The
    // rows, the verdict and the PNG are attached for the 대표.
    const css = `
      #bound-host { position: relative; width: 200px; height: 20px; transform: scale(2); transform-origin: 0 0; }
      #bound-host::after { content: ""; position: absolute; inset: 0 160px 0 0; background: #fff; height: 20.25px; }
    `;
    const g = await page.evaluate(PLACE, {
      css, html: '<div id="bound-host"></div><p id="bound-text">경계 바로 밖 글자</p>',
      host: "#bound-host", text: "#bound-text", edge: "top", at: { from: "top", offset: 40 },
    });
    expect(g.touchesHost).toBe(false);
    expect(g.hostAtProbe).toBe(true);
    expect(g.hostAtPoints).toBe(0);
    const { report } = await judgeScope(page, "bound-scaled-lm36d", "#bound-text");
    const [item] = report.items;

    const strip = await page.evaluate(() => {
      const text = document.querySelector("#bound-text");
      text.style.color = "transparent";
      text.style.textShadow = "none";
      const range = document.createRange();
      range.selectNodeContents(text.firstChild);
      const [line] = range.getClientRects();
      const x = Math.floor(line.left);
      const top = Math.floor(line.top);
      const bottom = Math.ceil(line.bottom);
      return {
        line: { left: line.left, top: line.top, right: line.right, bottom: line.bottom },
        sampler: { top, bottom },
        clip: { x, y: top - 3, width: Math.ceil(line.right) - x, height: bottom - top + 6 },
        dpr: window.devicePixelRatio,
      };
    });
    const png = await page.screenshot({ clip: strip.clip, scale: "device", animations: "disabled" });
    const image = decodePng(png);
    const pageColor = parseColor(PAGE_COLOR);
    const rows = [];
    for (let row = 0; row < image.height; row += 1) {
      let max = 0;
      for (let col = 0; col < image.width; col += 1) {
        const i = (row * image.width + col) * 4;
        max = Math.max(max, Math.abs(image.data[i] - pageColor.r), Math.abs(image.data[i + 1] - pageColor.g),
          Math.abs(image.data[i + 2] - pageColor.b), 255 - image.data[i + 3]);
      }
      const top = strip.clip.y + row / strip.dpr;
      const bottom = strip.clip.y + (row + 1) / strip.dpr;
      const sampler = top >= strip.sampler.top && bottom <= strip.sampler.bottom;
      const full = sampler && top >= strip.line.top && bottom <= strip.line.bottom;
      const kind = sampler ? (full ? "full" : "partial") : bottom <= strip.line.top ? "above" : "below";
      rows.push({ row, top, bottom, kind, max });
    }
    const maxOf = (...kinds) => Math.max(0, ...rows.filter((r) => kinds.includes(r.kind)).map((r) => r.max));
    const summary = { samplerMax: maxOf("full", "partial"), fullMax: maxOf("full"), partialMax: maxOf("partial"), aboveMax: maxOf("above") };
    const diagnosis = { guard: g, verdict: item.verdict, reason: item.reason, uniformity: item.uniformity ?? null, strip, summary, rows };
    await testInfo.attach("lm41a-scaled-diagnosis.json", { body: `${JSON.stringify(diagnosis, null, 2)}\n`, contentType: "application/json" });
    await testInfo.attach("lm41a-scaled-strip.png", { body: png, contentType: "image/png" });

    expect(rows.some((r) => r.kind === "full" || r.kind === "partial"), "the strip holds the sampler's rows").toBe(true);
    expect(summary.aboveMax, "the ::after is painted above the line").toBeGreaterThan(CHANNEL_TOLERANCE);
    const expected = summary.samplerMax > CHANNEL_TOLERANCE ? [VERDICT.UNMEASURABLE, "background-not-uniform"] : [VERDICT.PASS, null];
    expect([item.verdict, item.reason], JSON.stringify(summary)).toEqual(expected);
    expect(item.uniformity?.maxDifference, "the sampler saw the same largest difference").toBe(summary.samplerMax);
  });

  test("LM36d: a ::after enlarged by its own zoom, and a ::before float overflowing to the left, are background-not-uniform", async ({ page }) => {
    // conversation-297 review: zoom on the pseudo-element itself (20 × 10.5 px at zoom 2 → 40 × 21 viewport px in
    // a 200 × 20 host, 0.5px into the line below), and a 40px right float in a 10px host, which overflows to the
    // left of the host (rule 1 of CSS 2.1 §9.5.1 keeps its right edge at the host's right edge) and reaches 0.5px
    // into the right end of a line that ends left of the host.
    const css = `
      #zoom-host { position: relative; width: 200px; height: 20px; }
      #zoom-host::after { content: ""; position: absolute; left: 0; top: 0; width: 20px; height: 10.5px; zoom: 2; background: #fff; }
      #float-host { position: absolute; left: 300px; top: 20px; width: 10px; height: 20px; }
      #float-host::before { content: ""; float: right; width: 40px; height: 20px; background: #fff; }
    `;
    const zoom = await page.evaluate(PLACE, {
      css, html: '<div id="zoom-host"></div><p id="zoom-text">확대된 장식 아래 글자</p>',
      host: "#zoom-host", text: "#zoom-text", edge: "top", at: { from: "top", offset: 20.5 },
    });
    expect(zoom.touchesHost).toBe(false);
    expect(zoom.hostAtProbe).toBe(true);
    expect(zoom.hostAtPoints).toBe(0);
    expect((await judgeScope(page, "pseudo-zoom", "#zoom-text")).verdicts).toEqual([[VERDICT.UNMEASURABLE, "background-not-uniform"]]);

    // The line ends 0.5px inside the float's left edge (host left − 30px).
    const float = await page.evaluate(PLACE, {
      css, html: '<div id="float-host"></div><p id="float-text">넘친 띄움 장식 옆 글자</p>',
      host: "#float-host", text: "#float-text", edge: "right", at: { from: "left", offset: -29.5, top: 1 },
    });
    expect(float.touchesHost).toBe(false);
    expect(float.hostAtProbe).toBe(true);
    expect(float.hostAtPoints).toBe(0);
    expect((await judgeScope(page, "float-left", "#float-text")).verdicts).toEqual([[VERDICT.UNMEASURABLE, "background-not-uniform"]]);
  });

  test("LM36d CHANNEL_TOLERANCE in the browser: a fractional background is uniform, a 1-off patch passes, a 2-off patch does not", async ({ page }) => {
    // Evidence for the tolerance of 1 per channel on the real screen:
    //   panel — a translucent white panel (alpha 0.07) at opacity 0.6 over the page: the computed background is
    //           fractional (≈ 27.0, 27.9, 29.7), the 8-bit screen pixel cannot equal it exactly, and every pixel of
    //           the line is within 1 of it;
    //   patch — a sibling's ::after paints a 4 × 4 px patch inside the line, at a quarter of its width (none of the
    //           three sampled points), in rgb(18, 18, 20) (1 off the page colour #111214 in red → still the same
    //           colour) or rgb(19, 18, 20) (2 off → background-not-uniform).
    await page.evaluate(() => {
      const style = document.createElement("style");
      style.textContent = `
        #case-tolerance { position: relative; width: 600px; height: 120px; }
        #panel { opacity: 0.6; background: rgba(255, 255, 255, 0.07); width: 300px; padding: 4px 0; }
        #patch-text { position: absolute; left: 0; top: 60px; margin: 0; white-space: nowrap; }
        #patch-host { position: absolute; left: 0; top: 0; width: 0; height: 0; }
        #patch-host::after { content: ""; position: absolute; width: 4px; height: 4px; left: var(--x); top: var(--y); background: var(--patch); }
      `;
      document.head.append(style);
      const section = document.createElement("section");
      section.id = "case-tolerance";
      section.innerHTML = '<div id="panel"><p id="panel-text">반투명 패널 위 글자</p></div><div id="patch-host"></div><p id="patch-text">한 픽셀 차이 조각 위 글자</p>';
      document.body.append(section);
    });
    // LM41a guard: the line box lies inside the panel (padding included), so every captured pixel is panel colour.
    expect(await lineGeometry(page, "#panel-text", "#panel")).toMatchObject({ lines: 1, onScreen: true, inside: true });
    const panel = await judgeScope(page, "tolerance-panel", "#panel");
    const [item] = panel.report.items;
    expect([item.verdict, item.reason]).toEqual([VERDICT.PASS, null]);
    expect(Number.isInteger(item.background.r) && Number.isInteger(item.background.g) && Number.isInteger(item.background.b)).toBe(false);
    expect(item.uniformity).toMatchObject({ uniform: true, mismatched: 0 });
    expect(item.uniformity.maxDifference).toBeLessThanOrEqual(CHANNEL_TOLERANCE);

    const patch = async (color) => {
      const g = await page.evaluate((value) => {
        const host = document.querySelector("#patch-host");
        const range = document.createRange();
        range.selectNodeContents(document.querySelector("#patch-text").firstChild);
        const [line] = range.getClientRects();
        const origin = host.getBoundingClientRect();
        // Whole-pixel patch fully inside the line box, at a quarter of its width.
        const x = Math.ceil(line.left + line.width / 4) - origin.left;
        const y = Math.ceil(line.top) + 2 - origin.top;
        host.style.setProperty("--x", `${x}px`);
        host.style.setProperty("--y", `${y}px`);
        host.style.setProperty("--patch", value);
        const inset = Math.min(2, line.width / 4);
        const my = line.top + line.height / 2;
        const points = [line.left + inset, line.left + line.width / 2, line.right - inset];
        const box = { left: origin.left + x, top: origin.top + y, right: origin.left + x + 4, bottom: origin.top + y + 4 };
        return {
          inside: box.left >= line.left && box.right <= line.right && box.top >= line.top && box.bottom <= line.bottom,
          pointHits: points.filter((px) => px >= box.left && px <= box.right && my >= box.top && my <= box.bottom).length,
          hostAtPatch: document.elementsFromPoint(box.left + 2, box.top + 2).includes(host),
        };
      }, color);
      expect(g.inside, color).toBe(true);
      expect(g.pointHits, color).toBe(0);
      expect(g.hostAtPatch, color).toBe(true);
      return judgeScope(page, `tolerance-${color}`, "#patch-text");
    };
    const oneOff = await patch("rgb(18, 18, 20)");
    expect(oneOff.verdicts).toEqual([[VERDICT.PASS, null]]);
    expect(oneOff.report.items[0].uniformity).toMatchObject({ uniform: true, maxDifference: 1 });
    const twoOff = await patch("rgb(19, 18, 20)");
    expect(twoOff.verdicts).toEqual([[VERDICT.UNMEASURABLE, "background-not-uniform"]]);
    // 4 × 4 CSS px = at least 16 device pixels differ (more on a high-density screen).
    expect(twoOff.report.items[0].uniformity).toMatchObject({ uniform: false, maxDifference: 2 });
    expect(twoOff.report.items[0].uniformity.mismatched).toBeGreaterThanOrEqual(16);
    expect(twoOff.report.items[0].uniformity.firstMismatch.rgba).toEqual([19, 18, 20, 255]);
  });

  test("LM36d: only the measured element's own text is hidden, and the page is restored exactly afterwards", async ({ page }) => {
    await page.evaluate(() => {
      const section = document.createElement("section");
      section.id = "case-own";
      section.innerHTML = '<p id="own-text" style="letter-spacing: 0px">바깥 글자 <b id="own-child">안쪽 굵은 글자</b> 다시 바깥</p>';
      document.body.append(section);
    });
    const state = () => page.evaluate(() => ({
      parentStyle: document.querySelector("#own-text").getAttribute("style"),
      childStyle: document.querySelector("#own-child").getAttribute("style"),
      hidden: document.querySelectorAll("[data-lm36d-hide]").length,
      sheet: Boolean(document.getElementById("lm36d-hide-style")),
      parentColor: getComputedStyle(document.querySelector("#own-text")).color,
      childColor: getComputedStyle(document.querySelector("#own-child")).color,
    }));
    const before = await state();
    expect(before).toMatchObject({ parentStyle: "letter-spacing: 0px", childStyle: null, hidden: 0, sheet: false });
    const seen = [];
    const grab = async (clip) => {
      seen.push(await state());
      return page.screenshot({ clip, animations: "disabled", caret: "hide", scale: "device" });
    };
    const { report } = await judgeScope(page, "own", "#case-own", { grab });
    expect(report.items.map(({ kind }) => kind)).toEqual(["text", "text"]);
    // First the <p> (its two text nodes on one line → captured per line box): its text hidden, the <b> unchanged.
    const parentShots = seen.filter(({ parentColor }) => parentColor === "rgba(0, 0, 0, 0)");
    const childShots = seen.filter(({ childColor }) => childColor === "rgba(0, 0, 0, 0)");
    expect(parentShots.length).toBeGreaterThanOrEqual(1);
    expect(childShots.length).toBeGreaterThanOrEqual(1);
    for (const shot of parentShots) expect(shot.childColor).toBe(before.childColor);
    for (const shot of childShots) expect(shot.parentColor).toBe(before.parentColor);
    expect(seen.every(({ hidden, sheet }) => hidden === 1 && sheet)).toBe(true);
    // Restored byte-for-byte, helper attribute and sheet gone.
    expect(await state()).toEqual(before);
  });

  test("LM36d: a capture that throws or is not a PNG is background-capture-failed, without throwing, and restores the page", async ({ page }) => {
    const styleOf = () => page.evaluate(() => ({
      style: document.querySelector("#case-plain p").getAttribute("style"),
      hidden: document.querySelectorAll("[data-lm36d-hide]").length,
      sheet: Boolean(document.getElementById("lm36d-hide-style")),
    }));
    const before = await styleOf();
    for (const [name, grab] of [
      ["throws", async () => { throw new Error("forced screen failure"); }],
      ["garbage", async () => Buffer.from("not a png")],
      ["empty", async () => Buffer.alloc(0)],
    ]) {
      const { report, sink } = await judgeScope(page, `capture-${name}`, "#case-plain", { grab });
      expect(verdicts(report), name).toEqual([[VERDICT.UNMEASURABLE, "background-capture-failed"]]);
      expect(report.items[0].uniformity.uniform, name).toBeNull();
      expect(report.items[0].uniformity.error, name).toMatch(/forced screen failure|decodePng/);
      expect(sink.unmeasurable[0], name).toMatchObject({ reason: "background-capture-failed", reasonKo: expect.stringContaining("찍거나 읽지 못함") });
      expect(sink.unmeasurable[0].error, name).toEqual(report.items[0].uniformity.error);
      expect(await styleOf(), name).toEqual(before);
    }
    expect(markdownList([])).toContain("채널당 1 넘게");
  });

  test("LM36d 검수 F1: a currentColor border under the text stays painted while the text is hidden → background-not-uniform", async ({ page }) => {
    // border-left 20px in currentColor (the light text colour) and text-indent -10px: the first 10px of the line lie
    // over the border. Hiding the text by colour: transparent would also hide that border; it is pinned instead.
    await page.evaluate(() => {
      const section = document.createElement("section");
      section.id = "case-border";
      section.innerHTML = '<p id="border-text" style="margin-left: 40px; width: 300px; border-left: 20px solid currentColor">테두리 위로 들어간 글자</p>';
      document.body.append(section);
    });
    const geometry = (indent) => page.evaluate((value) => {
      const p = document.querySelector("#border-text");
      p.style.textIndent = value;
      const range = document.createRange();
      range.selectNodeContents(p.firstChild);
      const [line] = range.getClientRects();
      const box = p.getBoundingClientRect();
      return { lineLeft: line.left, borderLeft: box.left, borderRight: box.left + 20 };
    }, indent);
    const seen = [];
    const grab = async (clip) => {
      seen.push(await page.evaluate(() => {
        const s = getComputedStyle(document.querySelector("#border-text"));
        return { color: s.color, border: s.borderLeftColor };
      }));
      return page.screenshot({ clip, animations: "disabled", caret: "hide", scale: "device" });
    };

    // Guard: the line starts inside the border.
    const over = await geometry("-10px");
    expect(over.lineLeft).toBeGreaterThanOrEqual(over.borderLeft);
    expect(over.lineLeft).toBeLessThan(over.borderRight);
    const judged = await judgeScope(page, "border-over", "#case-border", { grab });
    expect(judged.verdicts).toEqual([[VERDICT.UNMEASURABLE, "background-not-uniform"]]);
    // While captured: the text was transparent and the border kept the original text colour.
    expect(seen).toEqual([{ color: "rgba(0, 0, 0, 0)", border: "rgb(236, 236, 234)" }]);
    // After: the border follows the text colour again (inline style restored).
    expect(await page.evaluate(() => document.querySelector("#border-text").style.borderLeftColor)).toBe("currentcolor");

    // Control: without the indent the line starts at the border's right edge and the text passes.
    const clear = await geometry("0px");
    expect(clear.lineLeft).toBeGreaterThanOrEqual(clear.borderRight);
    expect((await judgeScope(page, "border-clear", "#case-border")).verdicts).toEqual([[VERDICT.PASS, null]]);
  });

  test("LM36d 검수 F2: paint at the start of a scaled field's content box is never passed — scaled → background-capture-failed", async ({ page }) => {
    // border 5 + padding 10 = 15 CSS px before the content box. An inset shadow 12px wide from the inner border edge
    // covers the padding and the first 2 CSS px of the content box (screen: 2px unscaled, 1px at scale 0.5). The old
    // rule subtracted 15 unscaled px from the scaled screen box (= 7.5 px) and so skipped exactly that strip.
    await page.evaluate(() => {
      const section = document.createElement("section");
      section.id = "case-field";
      section.style.cssText = "position: relative; height: 80px";
      section.innerHTML = '<input id="field" value="입력값" style="box-sizing: content-box; border: 5px solid rgb(17, 18, 20); padding: 10px; background: rgb(17, 18, 20); color: #ececea; font: 16px/20px sans-serif; width: 200px; outline: none; transform-origin: 0 0">';
      document.body.append(section);
    });
    const set = (shadow, transform, ancestor = "none") => page.evaluate(([s, t, a]) => {
      const field = document.querySelector("#field");
      field.style.boxShadow = s;
      field.style.transform = t;
      Object.assign(document.querySelector("#case-field").style, { transform: a, transformOrigin: "0 0" });
    }, [shadow, transform, ancestor]);
    const judge = async (id) => (await judgeScope(page, id, "#case-field")).report.items;
    const SHADOW = "inset 12px 0 0 0 rgb(255, 255, 255)";

    // Control: no shadow, not scaled → measured and passes on a uniform content box.
    await set("none", "none");
    let [item] = await judge("field-plain");
    expect([item.kind, item.verdict, item.reason]).toEqual(["value", VERDICT.PASS, null]);
    expect(item.uniformity).toMatchObject({ uniform: true, lines: 1 });

    // Not scaled (and translated only): the content box capture includes the 2px of shadow → not uniform.
    for (const transform of ["none", "translate(3px, 0px)"]) {
      await set(SHADOW, transform);
      [item] = await judge(`field-shadow-${transform}`);
      expect([item.verdict, item.reason], transform).toEqual([VERDICT.UNMEASURABLE, "background-not-uniform"]);
    }

    // Scaled itself or by an ancestor: no reliable content box → no capture, never a pass.
    for (const [id, transform, ancestor] of [["self", "scale(0.5)", "none"], ["ancestor", "none", "scale(0.5)"]]) {
      await set(SHADOW, transform, ancestor);
      [item] = await judge(`field-scaled-${id}`);
      expect([item.verdict, item.reason], id).toEqual([VERDICT.UNMEASURABLE, "background-capture-failed"]);
      expect(item.uniformity.error, id).toMatch(/scaled, rotated, skewed or zoomed/);
    }
  });

  test("LM36d 검수 F4: a failed restore is listed as capture-restore-failed, rethrown, and stops the region", async ({ page }) => {
    await page.evaluate(() => {
      const section = document.createElement("section");
      section.id = "case-restore";
      section.innerHTML = '<p id="restore-text" style="letter-spacing: 0px">바깥 글자 <b id="restore-child">안쪽 글자</b></p>';
      document.body.append(section);
    });
    const state = () => page.evaluate(() => ({
      parentStyle: document.querySelector("#restore-text").getAttribute("style"),
      childStyle: document.querySelector("#restore-child").getAttribute("style"),
      hidden: document.querySelectorAll("[data-lm36d-hide]").length,
      sheet: Boolean(document.getElementById("lm36d-hide-style")),
    }));
    const before = await state();
    let grabs = 0;
    // Corrupt the saved list so that one restore step throws (a node that is not a node).
    const grab = async (clip) => {
      grabs += 1;
      await page.evaluate(() => { window.__lm36dSaved.push({ node: null, style: "color: red" }); });
      return page.screenshot({ clip, animations: "disabled", caret: "hide", scale: "device" });
    };
    const sink = { regions: {}, unmeasurable: [] };
    await expect(checkRegion(page, { view, id: "restore", region: region("#case-restore"), sink, capture: okCapture, grab }))
      .rejects.toThrow(/restore failed for 1 of 3 nodes/);
    // Two items in the region; the second was never captured.
    expect(grabs).toBe(1);
    expect(sink.unmeasurable).toHaveLength(1);
    expect(sink.unmeasurable[0]).toMatchObject({ reason: "capture-restore-failed", captureStatus: "skipped", reasonKo: "글자를 숨긴 뒤 화면을 되돌리지 못함" });
    expect(sink.unmeasurable[0].error).toContain("restore failed");
    expect(sink.regions.restore).toMatchObject({ verdict: VERDICT.UNMEASURABLE, samplingError: expect.stringContaining("restore failed") });
    // Every real node was still restored; helper attribute and sheet gone.
    expect(await state()).toEqual(before);
  });

  test("a gradient ::before under the text makes it unmeasurable (F2/F5)", async ({ page }) => {
    const { report } = await judgeScope(page, "pseudo", "#case-pseudo");
    expect(verdicts(report)).toEqual([[VERDICT.UNMEASURABLE, "pseudo-element-background"]]);
  });

  test("failed captures are recorded in entries already in the list, and checkRegion does not throw (F7)", async ({ page }) => {
    const sink = { regions: {}, unmeasurable: [] };
    const calls = [];
    const failing = async (locator, name) => {
      calls.push({ name, listed: sink.unmeasurable.length, reported: Boolean(sink.regions.pseudo) });
      throw new Error("forced capture failure");
    };
    const { report } = await checkRegion(page, { view, id: "pseudo", region: region("#case-pseudo"), sink, capture: failing });
    // Region capture and element capture were both attempted, each after the entry was in the sink.
    expect(calls.map(({ name }) => name)).toEqual(["fixture-pseudo", "fixture-pseudo-unmeasurable-0"]);
    expect(calls.every(({ listed, reported }) => listed === 1 && reported)).toBe(true);
    expect(report.regionCapture).toBeNull();
    expect(report.regionCaptureError).toContain("forced capture failure");
    const [entry] = sink.unmeasurable;
    expect(entry).toMatchObject({
      reason: "pseudo-element-background", capture: null, captureStatus: "failed",
      regionCapture: null, regionCaptureStatus: "failed",
    });
    expect(entry.captureError).toContain("forced capture failure");
    expect(entry.regionCaptureError).toContain("forced capture failure");
    const md = markdownList(sink.unmeasurable);
    expect(md).toContain("캡처 실패: forced capture failure");
    expect(md).not.toContain(".png");
  });

  test("a sampling failure is listed before it is rethrown; a missing region is listed without captures (F3/F7)", async ({ page }) => {
    const sink = { regions: {}, unmeasurable: [] };
    let captured = 0;
    const counting = async (locator, name) => { captured += 1; return `${name}.png`; };
    // An invalid selector makes the browser-side querySelectorAll throw.
    await expect(checkRegion(page, { view, id: "broken", region: region("#case-plain[["), sink, capture: counting })).rejects.toThrow();
    expect(sink.regions.broken).toMatchObject({ verdict: VERDICT.UNMEASURABLE, samplingError: expect.any(String) });
    expect(sink.unmeasurable).toHaveLength(1);
    expect(sink.unmeasurable[0]).toMatchObject({ reason: "sampling-failed", captureStatus: "skipped", regionCaptureStatus: "skipped" });
    expect(sink.unmeasurable[0].error.length).toBeGreaterThan(0);

    const { report } = await checkRegion(page, { view, id: "missing", region: region("#no-such-region"), sink, capture: counting });
    expect(report).toMatchObject({ found: 0, verdict: VERDICT.UNMEASURABLE });
    expect(sink.unmeasurable[1]).toMatchObject({ reason: "region-not-found", captureStatus: "skipped" });
    expect(captured).toBe(0);
    const md = markdownList(sink.unmeasurable);
    expect(md).toContain("캡처 안 함");
    expect(md).toContain("항목 수: 2");
    // An entry stopped before its capture is shown as such, not as a file.
    expect(markdownList([{ ...sink.unmeasurable[1], captureStatus: "pending", regionCaptureStatus: "pending" }])).toContain("캡처 전에 중단됨");
  });

  // LM41f (2026-12-21 real run: only mobile marked the boundary paragraph and the '모의 밴픽으로' button unmeasurable):
  // the app has html { scroll-behavior: smooth } (globals.css), so the sampler's scrollIntoView/scrollBy animated and
  // could read geometry and cut clips while the page still moved (scroll-race hypothesis; the real per-item cause of
  // that run is unconfirmed, 미확인). Here the text is on screen at sampling time but below the
  // centre (so the check scrolls), and a white block lies right under it: a clip cut before the scroll ends shows the
  // white block (background-not-uniform). Both views of the app spec use the same sampler. The spacer is
  // calc(100vh - 60px) so the line (top ≈ 100vh - 56px, bottom ≈ 100vh - 36px) is on screen and its centre is more
  // than 100px below the viewport centre for any viewport taller than about 300px (검수 1차 F1: a fixed 460px put it
  // above the centre of the 1000px desktop viewport); the geometry guard below checks this on the real page.
  const SMOOTH_FIXTURE = `<!doctype html><html><head><meta charset="utf-8"><style>
    html { background: ${PAGE_COLOR}; scroll-behavior: smooth; }
    body { margin: 0; background: transparent; color: #ececea; font: 16px/20px sans-serif; }
    p { margin: 0; padding: 4px 0; }
  </style></head><body>
    <div style="height: calc(100vh - 60px)"></div>
    <section id="case-smooth"><p>부드럽게 움직이는 화면 아래 글자</p></section>
    <div id="bright" style="height: 1200px; background: #ffffff"></div>
  </body></html>`;
  /**
   * Guard: smooth scrolling really animates here (nothing moves synchronously), then back to the top instantly.
   * LM41g (2026-12-21 real run, desktop, with the other spec files: scrollY 28 two frames after the instant
   * scrollTo): an instant scroll issued while the smooth one is still running did not reliably win within a fixed
   * number of frames under load. So the guard no longer races the animation: it waits (by time, not frames) until
   * the smooth scroll has ended at its target, then scrolls to the top instantly and checks that the position,
   * observed every 25ms for STAY_MS of wall-clock time, is always 0 (periodic observation: moments between two reads
   * are not covered). Only this precondition changed; the sampler and the tests' expectations did not.
   */
  const STAY_MS = 300;
  const smoothGuard = async (page) => {
    const seen = await page.evaluate(() => {
      const p = document.querySelector("#case-smooth p");
      const before = window.scrollY;
      p.scrollIntoView({ block: "center" });
      return { behavior: getComputedStyle(document.documentElement).scrollBehavior, before, immediately: window.scrollY };
    });
    expect(seen, "smooth scrolling animates in this browser").toEqual({ behavior: "smooth", before: 0, immediately: 0 });
    await expect.poll(() => page.evaluate(() => window.scrollY), { message: "the smooth scroll started" }).toBeGreaterThan(0);
    // Ended = the paragraph is centred (within 1px) and scrollY reads the same twice 100ms apart.
    await expect.poll(() => page.evaluate(() => new Promise((resolve) => {
      const first = window.scrollY;
      setTimeout(() => {
        const r = document.querySelector("#case-smooth p").getBoundingClientRect();
        const centred = Math.abs((r.top + r.bottom) / 2 - window.innerHeight / 2) <= 1;
        resolve(centred && window.scrollY === first && first > 0);
      }, 100);
    })), { message: "the smooth scroll ended at its target", timeout: 10_000 }).toBe(true);
    // No animation is running now: the instant scroll lands at 0 at once, and every read in STAY_MS (every 25ms) is 0.
    const settled = await page.evaluate((stayMs) => new Promise((resolve) => {
      window.scrollTo({ top: 0, behavior: "instant" });
      const now = window.scrollY;
      const values = new Set([now]);
      const start = performance.now();
      const tick = () => {
        values.add(window.scrollY);
        if (performance.now() - start < stayMs) setTimeout(tick, 25);
        else resolve({ now, values: [...values] });
      };
      setTimeout(tick, 25);
    }), STAY_MS);
    expect(settled, "back at the top instantly and kept there").toEqual({ now: 0, values: [0] });
  };

  test("LM41f: with html scroll-behavior smooth the hidden-text capture waits for no animation and passes plain text", async ({ page }) => {
    await page.setContent(SMOOTH_FIXTURE);
    await smoothGuard(page);
    // Guard: the line is fully on screen (so sampling measures it) and its centre is below the viewport centre
    // (so the check has to scroll), and the white block starts right below the paragraph.
    const geometry = await page.evaluate(() => {
      const p = document.querySelector("#case-smooth p");
      const range = document.createRange();
      range.selectNodeContents(p.firstChild);
      const [line] = range.getClientRects();
      return { top: line.top, bottom: line.bottom, inside: line.top >= p.getBoundingClientRect().top && line.bottom <= p.getBoundingClientRect().bottom, bright: document.querySelector("#bright").getBoundingClientRect().top, paragraphBottom: p.getBoundingClientRect().bottom, height: window.innerHeight };
    });
    expect(geometry.bottom).toBeLessThanOrEqual(geometry.height);
    expect((geometry.top + geometry.bottom) / 2).toBeGreaterThan(geometry.height / 2 + 100);
    expect(geometry.inside).toBe(true);
    expect(geometry.bright).toBe(geometry.paragraphBottom);
    const { report, sink } = await judgeScope(page, "smooth", "#case-smooth");
    expect(verdicts(report)).toEqual([[VERDICT.PASS, null]]);
    expect(report.items[0].uniformity).toMatchObject({ uniform: true, lines: 1, mismatched: 0, error: null });
    expect(sink.unmeasurable).toEqual([]);
    // The check did scroll (instantly) to centre the line.
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  });

  test("LM41f: a page that moves between cutting the clip and the capture is background-capture-failed, never pass or not-uniform", async ({ page }) => {
    await page.setContent(SMOOTH_FIXTURE);
    const styleOf = () => page.evaluate(() => ({
      style: document.querySelector("#case-smooth p").getAttribute("style"),
      hidden: document.querySelectorAll("[data-lm36d-hide]").length,
      sheet: Boolean(document.getElementById("lm36d-hide-style")),
    }));
    const before = await styleOf();
    let grabs = 0;
    // The capture runs after the page scrolled 7px (as a smooth scroll still running would): the pixels are from
    // another place, so they must not decide the verdict.
    const grab = async (clip) => {
      grabs += 1;
      await page.evaluate(() => window.scrollBy({ top: 7, behavior: "instant" }));
      return page.screenshot({ clip, animations: "disabled", caret: "hide", scale: "device" });
    };
    const { report, sink } = await judgeScope(page, "moved", "#case-smooth", { grab });
    expect(grabs).toBe(1);
    expect(verdicts(report)).toEqual([[VERDICT.UNMEASURABLE, "background-capture-failed"]]);
    expect(report.items[0].uniformity).toMatchObject({ uniform: null, lines: 0 });
    expect(report.items[0].uniformity.error).toMatch(/^line box moved during capture \(.*scrollY.*\)$/);
    expect(sink.unmeasurable[0]).toMatchObject({ reason: "background-capture-failed", error: report.items[0].uniformity.error });
    // Restored byte-for-byte, helper attribute and sheet gone.
    expect(await styleOf()).toEqual(before);
    // Control: the same page with the default capture passes.
    expect((await judgeScope(page, "still", "#case-smooth")).verdicts).toEqual([[VERDICT.PASS, null]]);
  });

  // 검수 1차 F2/F4/F8: the hit test in sampleRegion (hitBlock) scrolls too. Here the target starts below the viewport
  // and has four lines 50vh apart (line-height 50vh, paragraph 200vh tall): centring the paragraph leaves the first
  // and the last line off screen, so hitBlock also takes its per-line scrollBy path, and so does the hidden-text
  // capture (lineClip). With an animated scroll the geometry would be read before the page moved (the line still
  // off screen → text-point-off-screen); with instant scrolls every line is on screen when read and passes.
  const OFFSCREEN_FIXTURE = `<!doctype html><html><head><meta charset="utf-8"><style>
    html { background: ${PAGE_COLOR}; scroll-behavior: smooth; }
    body { margin: 0; background: transparent; color: #ececea; font: 16px/50vh sans-serif; }
    p { margin: 0; }
  </style></head><body>
    <div style="height: calc(100vh + 200px)"></div>
    <section id="case-far"><p>첫째 줄<br>둘째 줄<br>셋째 줄<br>넷째 줄</p></section>
    <div style="height: 100vh"></div>
  </body></html>`;

  test("LM41f: with html scroll-behavior smooth an off-screen multi-line target is hit-tested and captured after instant scrolls and passes", async ({ page }) => {
    await page.setContent(OFFSCREEN_FIXTURE);
    // Guard: smooth scrolling is in effect, the page is at the top, and all four lines start below the viewport.
    const start = await page.evaluate(() => {
      const p = document.querySelector("#case-far p");
      const lines = [];
      for (const node of p.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        lines.push(...[...range.getClientRects()].map((box) => ({ top: box.top, bottom: box.bottom })));
      }
      return { behavior: getComputedStyle(document.documentElement).scrollBehavior, scrollY: window.scrollY, lines, height: window.innerHeight, paragraph: p.getBoundingClientRect().height };
    });
    expect(start.behavior).toBe("smooth");
    expect(start.scrollY).toBe(0);
    expect(start.lines).toHaveLength(4);
    for (const line of start.lines) expect(line.top).toBeGreaterThan(start.height);
    // Taller than the viewport, so centring the paragraph cannot bring every line on screen (per-line scrollBy path).
    expect(start.paragraph).toBeGreaterThan(start.height);
    const { report, sink } = await judgeScope(page, "far", "#case-far");
    expect(verdicts(report)).toEqual([[VERDICT.PASS, null]]);
    expect(report.items[0].uniformity).toMatchObject({ uniform: true, lines: 4, mismatched: 0, error: null });
    expect(sink.unmeasurable).toEqual([]);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(start.height);
  });
});

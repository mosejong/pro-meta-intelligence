import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { deflateSync } from "node:zlib";
import {
  AA_BODY_TEXT, CHANNEL_TOLERANCE, LIGHT_SURFACE_LUMINANCE, PAGE_COLOR, VERDICT, applyBackgroundCheck, backgroundUniformity,
  boxesIntersect, compareViewVerdicts, compositeOver, contrastRatio, effectiveBackground, judgeTextContrast, paintTextOnChain,
  parseColor, regionContrastSummary, relativeLuminance, requiredRatio, toColor,
} from "./color-contrast.mjs";
import { MAX_PNG_PIXELS, decodePng } from "./png-pixels.mjs";

// LM36a: dark-mode colour repairs. The studio and the page shell must not keep white bars, buttons or
// sheets from bright-theme.css, and the text/background pairs declared in the CSS meet WCAG AA 4.5:1.
// Captures and E2E are LM36b.
const read = (name) => readFileSync(new URL(`../app/${name}`, import.meta.url), "utf8");
// Screen rules only: comments and @-blocks (@media print, …) are cut out, so e.g. the print rule
// `html, body { background: white }` is not read as the screen `body` rule.
const screenRules = (css) => {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  let out = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] !== "@") { out += text[i]; i += 1; continue; }
    const open = text.indexOf("{", i);
    const semi = text.indexOf(";", i);
    if (open < 0 || (semi >= 0 && semi < open)) { i = semi < 0 ? text.length : semi + 1; continue; } // @import …;
    let depth = 0;
    let j = open;
    for (; j < text.length; j += 1) {
      if (text[j] === "{") depth += 1;
      else if (text[j] === "}" && --depth === 0) break;
    }
    out += "\n";
    i = j + 1;
  }
  return out;
};
const globalsSource = read("globals.css");
const studioCss = screenRules(read("draft-studio.css"));
const globalsCss = screenRules(globalsSource);

// Message label that never throws (BigInt, Symbol and null-prototype objects break JSON.stringify/String).
const label = (value) => {
  try {
    if (typeof value === "bigint" || typeof value === "symbol" || typeof value === "function") return String(value);
    return JSON.stringify(value) ?? String(value);
  } catch { return Object.prototype.toString.call(value); }
};

class ColorLike { constructor() { this.r = 1; this.g = 2; this.b = 3; } }
// Every non-string kind of value. parseColor accepts none of them.
const NON_STRINGS = [
  undefined, null, 0, 42, -1, NaN, Infinity, 255n, true, false, Symbol("c"), () => "#fff",
  [], [1, 2, 3], {}, { r: 1, g: 2, b: 3 }, new Map(), new Date(0), new String("#ffffff"), new ColorLike(),
];
// Everything toColor rejects; every helper built on toColor must return exactly null for each of these.
const REJECTED = [
  undefined, null, 0, 42, -1, NaN, Infinity, 255n, true, false, Symbol("c"), () => "#fff",
  [], [1, 2, 3], {}, new Map(), new Date(0), new String("#ffffff"), new ColorLike(),
  "", "   ", "NaN", "#12", "#ggg", "white", "rgb(NaN, 0, 0)", "rgb(-1, 0, 0)", "rgb(256, 0, 0)", "rgb(0x10, 0, 0)",
  "rgb(1e2, 0, 0)", "rgb(0, 0)", "rgba(0, 0, 0, -0.1)", "rgba(0, 0, 0, 2)", "rgba(0, 0, 0, 150%)",
  { r: NaN, g: 0, b: 0 }, { r: -1, g: 0, b: 0 }, { r: 256, g: 0, b: 0 }, { r: Infinity, g: 0, b: 0 },
  { r: "1", g: 0, b: 0 }, { r: true, g: 0, b: 0 }, { r: 0, g: 0 }, { r: 0, g: 0, b: 0, a: NaN },
  { r: 0, g: 0, b: 0, a: -0.1 }, { r: 0, g: 0, b: 0, a: 1.5 }, { r: 0, g: 0, b: 0, a: Infinity },
  { r: 0, g: 0, b: 0, a: "1" }, { r: 0, g: 0, b: 0, a: null },
];

test("contrast helpers follow WCAG on known pairs", () => {
  assert.equal(contrastRatio("#000000", "#ffffff").toFixed(2), "21.00");
  assert.equal(contrastRatio("#ffffff", "#ffffff"), 1);
  assert.equal(contrastRatio("#777", "#fff").toFixed(2), "4.48");
  assert.ok(Math.abs(relativeLuminance("#ffffff") - 1) < 1e-9);
  assert.equal(relativeLuminance("#000"), 0);
  assert.deepEqual(parseColor("rgba(255, 255, 255, 0.5)"), { r: 255, g: 255, b: 255, a: 0.5 });
  assert.deepEqual(parseColor("rgb(1 2 3 / 50%)"), { r: 1, g: 2, b: 3, a: 0.5 });
  assert.deepEqual(parseColor(" #FFF "), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(parseColor("transparent"), { r: 0, g: 0, b: 0, a: 0 });
});

test("parseColor takes strings only and returns null for every non-string input", () => {
  for (const value of NON_STRINGS) assert.equal(parseColor(value), null, label(value));
  // Even a valid colour object is not a string: parseColor does not read it (toColor does).
  assert.equal(parseColor({ r: 1, g: 2, b: 3 }), null);
});

test("toColor accepts colour strings and plain {r, g, b, a} objects and nothing else", () => {
  assert.deepEqual(toColor("#010203"), { r: 1, g: 2, b: 3, a: 1 });
  assert.deepEqual(toColor({ r: 1, g: 2, b: 3 }), { r: 1, g: 2, b: 3, a: 1 });
  assert.deepEqual(toColor({ r: 0, g: 255, b: 0.5, a: 0 }), { r: 0, g: 255, b: 0.5, a: 0 });
  const bare = Object.assign(Object.create(null), { r: 4, g: 5, b: 6, a: 1 });
  assert.deepEqual(toColor(bare), { r: 4, g: 5, b: 6, a: 1 });
  const input = { r: 1, g: 2, b: 3, a: 1, extra: "ignored" };
  const out = toColor(input);
  assert.notEqual(out, input, "returns a new object");
  assert.deepEqual(out, { r: 1, g: 2, b: 3, a: 1 });
  for (const value of REJECTED) assert.equal(toColor(value), null, label(value));
});

test("every helper built on toColor returns exactly null for what toColor rejects", () => {
  for (const value of REJECTED) {
    assert.equal(relativeLuminance(value), null, `relativeLuminance ${label(value)}`);
    assert.equal(contrastRatio(value, PAGE_COLOR), null, `contrastRatio fg ${label(value)}`);
    assert.equal(contrastRatio("#ececea", value), null, `contrastRatio bg ${label(value)}`);
    assert.equal(compositeOver(value, PAGE_COLOR), null, `compositeOver top ${label(value)}`);
    assert.equal(compositeOver("#ececea", value), null, `compositeOver bottom ${label(value)}`);
    assert.equal(effectiveBackground([value]), null, `effectiveBackground layer ${label(value)}`);
    // An omitted (undefined) page colour means the default PAGE_COLOR; see the next test.
    if (value !== undefined) assert.equal(effectiveBackground([], value), null, `effectiveBackground page ${label(value)}`);
  }
  // An accepted object gives the same numbers as the same colour written as a string.
  assert.equal(relativeLuminance({ r: 236, g: 236, b: 234 }), relativeLuminance("#ececea"));
  assert.equal(contrastRatio({ r: 236, g: 236, b: 234 }, { r: 17, g: 18, b: 20 }), contrastRatio("#ececea", "#111214"));
});

test("effectiveBackground: no stack is the page colour, a non-array stack is null, layers flatten onto the dark page", () => {
  const page = { r: 17, g: 18, b: 20, a: 1 };
  assert.deepEqual(effectiveBackground(undefined), page);
  assert.deepEqual(effectiveBackground(null), page);
  assert.deepEqual(effectiveBackground([]), page);
  assert.deepEqual(effectiveBackground([], undefined), page, "omitted page colour is PAGE_COLOR");
  assert.equal(effectiveBackground([], null), null, "null page colour is rejected, not defaulted");
  for (const value of ["#111214", 42, true, {}, new Map()]) assert.equal(effectiveBackground(value), null, label(value));
  assert.deepEqual(effectiveBackground(["rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0)"]), page);
  assert.deepEqual(effectiveBackground(["rgba(0, 0, 0, 0)", "rgb(24, 26, 29)", "rgb(255, 255, 255)"]), { r: 24, g: 26, b: 29, a: 1 });
  // A translucent page colour still gives an opaque result (put on the dark page, not on white).
  assert.deepEqual(effectiveBackground([], "rgba(255, 255, 255, 0)"), page);
  // A fully transparent page has no effect, also under a translucent layer (review F1): white 50 % on the
  // dark page, not on the transparent red.
  assert.deepEqual(effectiveBackground(["rgba(255, 255, 255, 0.5)"], "rgba(255, 0, 0, 0)"), { r: 136, g: 136.5, b: 137.5, a: 1 });
  // Translucent page + several translucent layers: page white 50 % on #111214 → (136, 136.5, 137.5),
  // then white 50 % → (195.5, 195.75, 196.25), then black 50 % (the element) → (97.75, 97.875, 98.125).
  assert.deepEqual(effectiveBackground([], "rgba(255, 255, 255, 0.5)"), { r: 136, g: 136.5, b: 137.5, a: 1 });
  assert.deepEqual(
    effectiveBackground(["rgba(0, 0, 0, 0.5)", "rgba(255, 255, 255, 0.5)"], "rgba(255, 255, 255, 0.5)"),
    { r: 97.75, g: 97.875, b: 98.125, a: 1 },
  );
  for (const result of [
    effectiveBackground(["rgba(0, 0, 0, 0.5)"], "rgba(0, 0, 0, 0)"),
    effectiveBackground(["transparent", "rgba(10, 20, 30, 0.25)"], "rgba(200, 100, 50, 0.3)"),
    effectiveBackground(["rgba(9, 9, 9, 0.1)", "rgba(250, 250, 250, 0.7)"], "rgba(1, 2, 3, 0.9)"),
  ]) assert.equal(result.a, 1, "always opaque");
});

test("compositeOver counts the bottom colour's alpha (source-over)", () => {
  // Opaque bottom: the usual mix, opaque result.
  assert.deepEqual(compositeOver("rgba(255, 255, 255, 0.5)", PAGE_COLOR), { r: 136, g: 136.5, b: 137.5, a: 1 });
  // A fully transparent bottom does not tint the result: only the top remains, at the top's alpha.
  assert.deepEqual(compositeOver("rgba(255, 255, 255, 0.5)", "rgba(255, 0, 0, 0)"), { r: 255, g: 255, b: 255, a: 0.5 });
  // Both translucent: alpha 0.5 + 0.5·0.5 = 0.75; red (127.5)/0.75 = 170, blue (63.75)/0.75 = 85.
  assert.deepEqual(compositeOver("rgba(255, 0, 0, 0.5)", "rgba(0, 0, 255, 0.5)"), { r: 170, g: 0, b: 85, a: 0.75 });
  // Opaque top hides the bottom; both transparent → transparent black.
  assert.deepEqual(compositeOver("#010203", "rgba(255, 0, 0, 0.5)"), { r: 1, g: 2, b: 3, a: 1 });
  assert.deepEqual(compositeOver("transparent", "rgba(255, 0, 0, 0)"), { r: 0, g: 0, b: 0, a: 0 });
  // contrastRatio stays defined on translucent inputs (background put on the dark page first).
  assert.equal(contrastRatio("#ececea", "rgba(0, 0, 0, 0)"), contrastRatio("#ececea", PAGE_COLOR));
});

test("requiredRatio is never null: non-number sizes and weights get the strict 4.5", () => {
  assert.equal(AA_BODY_TEXT, 4.5);
  assert.equal(requiredRatio(16, 400), 4.5);
  assert.equal(requiredRatio(24, 400), 3);
  assert.equal(requiredRatio(19, 700), 3);
  assert.equal(requiredRatio(19, 400), 4.5);
  assert.equal(requiredRatio(18.65, 700), 4.5);
  for (const size of [undefined, null, "24", "", true, [24], {}, 24n, NaN, Infinity, -Infinity, -5, 0]) {
    assert.equal(requiredRatio(size, 700), 4.5, `size ${label(size)}`);
  }
  // A non-number weight is "not bold": 19px stays body text, 24px is large either way.
  for (const weight of [undefined, null, "700", true, [700], NaN]) {
    assert.equal(requiredRatio(19, weight), 4.5, `weight ${label(weight)}`);
    assert.equal(requiredRatio(24, weight), 3, `weight ${label(weight)}`);
  }
});

// ---- CSS reading --------------------------------------------------------------------------------------

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** All rule bodies whose (last) selector is exactly `selector`, joined in source order; null if none. */
const rule = (css, selector) => {
  const bodies = [...css.matchAll(new RegExp(`(?:^|[}\\n,])\\s*${escape(selector)}\\s*\\{([^}]*)\\}`, "g"))].map((match) => match[1]);
  return bodies.length ? bodies.join(";") : null;
};
/** Declarations of a body in source order; a later declaration of the same property wins. */
const declarations = (body) => {
  const map = new Map();
  for (const part of (body ?? "").split(";")) {
    const at = part.indexOf(":");
    if (at < 0) continue;
    map.set(part.slice(0, at).trim().toLowerCase(), part.slice(at + 1).trim());
  }
  return map;
};

const tokenBlock = /^main\.draft-lab\.draft-studio \{([^}]*)\}/m.exec(studioCss)?.[1] ?? "";
const TOKENS = Object.fromEntries([...tokenBlock.matchAll(/--studio-([a-z-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
/** A declared colour value: var(--studio-x) → the token, otherwise the literal. Unknown → null. */
const resolve = (value) => {
  if (typeof value !== "string") return null;
  const token = /^var\(--studio-([a-z-]+)\)$/.exec(value);
  return toColor(token ? TOKENS[token[1]] : value);
};
const background = (decls) => resolve(decls.get("background-color") ?? decls.get("background"));

test("studio tokens are declared in draft-studio.css and every text token meets 4.5:1 on every surface", () => {
  for (const name of ["bg", "panel", "raised", "line", "text", "muted", "action"]) {
    assert.ok(toColor(TOKENS[name]), `--studio-${name} missing or unreadable: ${TOKENS[name]}`);
  }
  for (const fg of ["text", "muted"]) {
    for (const bg of ["bg", "panel", "raised"]) {
      const ratio = contrastRatio(TOKENS[fg], TOKENS[bg]);
      assert.ok(ratio >= AA_BODY_TEXT, `--studio-${fg} on --studio-${bg}: ${ratio?.toFixed(2)}`);
    }
  }
  for (const surface of ["bg", "panel", "raised"]) {
    assert.ok(relativeLuminance(TOKENS[surface]) < LIGHT_SURFACE_LUMINANCE, surface);
  }
});

// [text rule, background rule (the same rule when it declares its own background), what it is]
const S = "main.draft-lab.draft-studio";
const PAIRS = [
  [`${S} .draft-workspace-nav :is(a, button)`, null, "상세 분석 상단 막대 버튼"],
  [`${S} .draft-workspace-nav a:first-child`, null, "상세 분석 첫 링크(강조색)"],
  [`${S} .draft-lab-boundary`, null, "'검증 경계' 문단"],
  [`${S} .draft-lab-boundary a`, null, "'검증 경계' 옆 버튼"],
  [`${S} .team-chooser-sheet`, null, "팀 선택 창"],
  [`${S} .team-chooser-sheet header > button`, null, "팀 선택 창 버튼"],
  [`${S} .team-chooser-sheet :is(input, select)`, null, "팀 선택 창 검색칸·리그 선택"],
  [`${S} .team-chooser-sheet input::placeholder`, `${S} .team-chooser-sheet :is(input, select)`, "검색칸 placeholder"],
  [`${S} .team-chooser-sheet .team-choice-grid :is(span, small)`, `${S} .team-chooser-sheet`, "창 안 보조 글자"],
  [`${S} .team-chooser-sheet .team-choice-grid :is(span, small)`, `${S} .team-chooser-sheet header > button`, "팀 버튼 안 보조 글자"],
  [`${S} .team-chooser-sheet .team-choice-grid button[aria-pressed="true"]`, null, "선택된 팀·리그 칩"],
  [`${S} .team-chooser-sheet .team-choice-grid button[aria-pressed="true"] :is(span, small)`, `${S} .team-chooser-sheet .team-choice-grid button[aria-pressed="true"]`, "선택된 팀 안 보조 글자"],
];

test("text and background colours declared in the LM36 studio rules meet WCAG AA 4.5:1", () => {
  for (const [textSelector, backgroundSelector, what] of PAIRS) {
    const textRule = rule(studioCss, textSelector);
    assert.ok(textRule, `${what}: missing rule ${textSelector}`);
    const fg = resolve(declarations(textRule).get("color"));
    const bgRule = backgroundSelector ? rule(studioCss, backgroundSelector) : textRule;
    assert.ok(bgRule, `${what}: missing rule ${backgroundSelector}`);
    const bg = background(declarations(bgRule));
    assert.ok(fg, `${what}: text colour not declared or unreadable`);
    assert.ok(bg, `${what}: background not declared or unreadable`);
    const ratio = contrastRatio(fg, bg);
    assert.ok(ratio >= AA_BODY_TEXT, `${what}: ${ratio?.toFixed(2)} < ${AA_BODY_TEXT}`);
  }
  // The placeholder is drawn at full strength (no default dimming).
  assert.equal(declarations(rule(studioCss, `${S} .team-chooser-sheet input::placeholder`)).get("opacity"), "1");
});

test("bright-theme white bars, buttons and sheets are overridden inside the studio", () => {
  const checks = [
    [`${S} .draft-workspace-nav`, "--studio-panel"],
    [`${S} .draft-workspace-nav :is(a, button)`, "--studio-raised"],
    [`${S} .draft-workspace-nav a:first-child`, "--studio-action"],
    [`${S} .draft-lab-boundary a`, "--studio-raised"],
    [`${S} .team-chooser-sheet`, "--studio-panel"],
    [`${S} .team-chooser-sheet :is(input, select)`, "--studio-bg"],
  ];
  for (const [selector, token] of checks) {
    const body = rule(studioCss, selector);
    assert.ok(body, `missing rule: ${selector}`);
    assert.equal(declarations(body).get("background"), `var(${token})`, selector);
  }
});

test("page shell and first-load fallback are dark and readable; print and brand tokens stay as before", () => {
  assert.equal(declarations(rule(globalsCss, "html")).get("background"), PAGE_COLOR);
  for (const selector of ["body", ".draft-lab-loading"]) {
    const decls = declarations(rule(globalsCss, selector));
    assert.equal(decls.get("background"), PAGE_COLOR, selector);
    const ratio = contrastRatio(decls.get("color"), decls.get("background"));
    assert.ok(ratio >= AA_BODY_TEXT, `${selector}: ${ratio?.toFixed(2)}`);
  }
  // The print rule is read from the source file (screenRules drops @media blocks).
  assert.match(globalsSource, /@media print \{ html, body \{ background: white; color: #172b49;/);
  assert.match(globalsSource, /:root \{[^}]*--paper: #f4f7fc;[^}]*--ink: #172b49;/);
});

// LM36b: verdict helpers used by e2e/dark-mode-contrast.spec.mjs on browser-computed colours.
test("LM36b judgeTextContrast: 4.5:1 for every text, unmeasurable is never a pass", () => {
  const html = { background: PAGE_COLOR };
  const pass = judgeTextContrast({ fg: "rgb(236, 236, 234)", chain: [{ background: "rgb(17, 18, 20)" }, html] });
  assert.equal(pass.verdict, VERDICT.PASS);
  assert.equal(pass.required, AA_BODY_TEXT);
  assert.equal(pass.reason, null);
  assert.ok(pass.ratio >= AA_BODY_TEXT);
  // 4.48:1 is below the line even though WCAG would allow 3:1 for large text: the criterion is 4.5 for all.
  const fail = judgeTextContrast({ fg: "#777", chain: [{ background: "#fff" }, html] });
  assert.deepEqual([fail.verdict, fail.ratio.toFixed(2), fail.required], [VERDICT.FAIL, "4.48", 4.5]);
  // Translucent layers flatten onto the page colour.
  assert.equal(judgeTextContrast({ fg: "rgba(236, 236, 234, 0.2)", chain: [{ background: "rgba(0, 0, 0, 0)" }, html] }).verdict, VERDICT.FAIL);
  assert.equal(judgeTextContrast({ fg: "#ececea", chain: [] }).verdict, VERDICT.PASS);
  const unmeasurable = (reason) => ({ verdict: VERDICT.UNMEASURABLE, ratio: null, required: AA_BODY_TEXT, reason });
  // A reason from the browser side wins even when the colours would pass.
  assert.deepEqual(judgeTextContrast({ fg: "#fff", chain: [{ background: "#000" }], blocked: "text-over-picture" }), unmeasurable("text-over-picture"));
  // A blocked value that is not a non-empty string is ignored.
  for (const blocked of [undefined, null, "", 0, 1, true, {}, ["x"]]) {
    assert.equal(judgeTextContrast({ fg: "#fff", chain: [{ background: "#000" }], blocked }).verdict, VERDICT.PASS, label(blocked));
  }
  for (const sample of [undefined, null, 0, NaN, "rgb(0, 0, 0)", [], [{ fg: "#fff" }], new Map(), new ColorLike()]) {
    assert.deepEqual(judgeTextContrast(sample), unmeasurable("invalid-sample"), label(sample));
  }
  for (const chain of [undefined, null, "#000", 5, {}, [null], ["#000"], [new ColorLike()], [{ background: "color(display-p3 1 0 0)" }],
    [{ background: NaN }], [{ background: "rgb(256, 0, 0)" }], [{}], [{ background: "#000", opacity: -0.1 }],
    [{ background: "#000", opacity: 1.5 }], [{ background: "#000", opacity: NaN }], [{ background: "#000", opacity: "0.5" }],
    [{ background: "#000", opacity: null }], [{ background: "#000" }, { background: "oklch(0.2 0 0)" }]]) {
    assert.deepEqual(judgeTextContrast({ fg: "#fff", chain }), unmeasurable("background-unreadable"), label(chain));
  }
  for (const fg of [undefined, null, "", "oklch(0.9 0 0)", NaN, Infinity, -1, { r: 0, g: 0 }]) {
    assert.deepEqual(judgeTextContrast({ fg, chain: [{ background: "#000" }] }), unmeasurable("foreground-unreadable"), label(fg));
  }
});

test("LM36b paintTextOnChain: CSS opacity fades the whole group (background and text), not the text alone", () => {
  const near = (actual, expected, message) => {
    for (const key of ["r", "g", "b", "a"]) assert.ok(Math.abs(actual[key] - expected[key]) < 1e-9, `${message} ${key}: ${actual[key]} vs ${expected[key]}`);
  };
  // A white panel at opacity 0.6 with black text on the #111214 page: both the panel and the text are mixed
  // 60/40 with the page — by hand, background 0.6·255 + 0.4·(17, 18, 20), text 0.4·(17, 18, 20).
  const panel = paintTextOnChain("#000", [{ background: "#fff", opacity: 0.6 }, { background: PAGE_COLOR }]);
  near(panel.background, { r: 159.8, g: 160.2, b: 161, a: 1 }, "panel background");
  near(panel.text, { r: 6.8, g: 7.2, b: 8, a: 1 }, "panel text");
  const judged = judgeTextContrast({ fg: "#000", chain: [{ background: "#fff", opacity: 0.6 }, { background: PAGE_COLOR }] });
  assert.ok(Math.abs(judged.ratio - contrastRatio(panel.text, panel.background)) < 1e-9);
  assert.ok(judged.ratio < contrastRatio("#000", "#fff"), "a faded group has less contrast than the opaque one");
  // Opacity on an outer group over an opaque inner panel: the outer background shows through both.
  const outer = paintTextOnChain("#000", [{ background: "#fff" }, { background: "transparent", opacity: 0.5 }, { background: "#000" }]);
  near(outer.background, { r: 127.5, g: 127.5, b: 127.5, a: 1 }, "outer background");
  near(outer.text, { r: 0, g: 0, b: 0, a: 1 }, "outer text");
  // Opacity on the text's own transparent element over an opaque ancestor fades the text only.
  const own = paintTextOnChain("#000", [{ background: "transparent", opacity: 0.5 }, { background: "#fff" }]);
  near(own.background, { r: 255, g: 255, b: 255, a: 1 }, "own background");
  near(own.text, { r: 127.5, g: 127.5, b: 127.5, a: 1 }, "own text");
  // Missing opacity is 1; opacity 0 hides everything down to the page colour; an empty chain is the page.
  near(paintTextOnChain("#fff", [{ background: "#000" }]).background, { r: 0, g: 0, b: 0, a: 1 }, "default opacity");
  const hidden = paintTextOnChain("#fff", [{ background: "#fff", opacity: 0 }]);
  near(hidden.text, hidden.background, "opacity 0");
  near(paintTextOnChain("#fff", []).background, toColor(PAGE_COLOR), "empty chain");
  // Results are always valid opaque colours (no float drift past 255 or 1).
  const drift = paintTextOnChain("rgba(255, 255, 255, 0.3)", [{ background: "rgba(255, 255, 255, 0.7)", opacity: 0.9 }, { background: "#fff" }]);
  assert.ok(toColor(drift.text) && toColor(drift.background) && drift.text.a === 1 && drift.background.a === 1);
  for (const [fg, chain] of [["nope", []], ["#fff", "x"], ["#fff", [5]], ["#fff", [{ background: "#000", opacity: 2 }]]]) {
    assert.equal(paintTextOnChain(fg, chain), null, label([fg, chain]));
  }
});

test("LM36b regionContrastSummary: any fail fails, unmeasurable or empty is never a pass", () => {
  const v = (...verdicts) => verdicts.map((verdict) => ({ verdict }));
  assert.deepEqual(regionContrastSummary(v("pass", "pass")), { verdict: "pass", pass: 2, fail: 0, unmeasurable: 0 });
  assert.deepEqual(regionContrastSummary(v("pass", "unmeasurable")), { verdict: "unmeasurable", pass: 1, fail: 0, unmeasurable: 1 });
  assert.deepEqual(regionContrastSummary(v("unmeasurable", "fail", "pass")), { verdict: "fail", pass: 1, fail: 1, unmeasurable: 1 });
  assert.deepEqual(regionContrastSummary([]), { verdict: "unmeasurable", pass: 0, fail: 0, unmeasurable: 0 });
  assert.deepEqual(regionContrastSummary(v("pass")), { verdict: "pass", pass: 1, fail: 0, unmeasurable: 0 });
  for (const input of [undefined, null, 0, "pass", {}, new Map(), [null], [{ verdict: "PASS" }], [{ verdict: "skip" }], [{}], ["pass"]]) {
    assert.equal(regionContrastSummary(input), null, label(input));
  }
});

test("LM36b compareViewVerdicts: PC and mobile must agree per region and per shared item", () => {
  const region = (verdict, ...items) => ({ verdict, items: items.map(([key, itemVerdict]) => ({ key, verdict: itemVerdict })) });
  const pc = { nav: region("pass", ["a#0", "pass"], ["b#0", "pass"]), boundary: region("unmeasurable", ["c#0", "unmeasurable"]) };
  assert.deepEqual(compareViewVerdicts(pc, structuredClone(pc)), []);
  // An item only one layout shows is not a difference.
  assert.deepEqual(compareViewVerdicts(pc, { ...pc, nav: region("pass", ["a#0", "pass"]) }), []);
  assert.deepEqual(compareViewVerdicts(pc, { ...pc, nav: region("fail", ["a#0", "fail"], ["b#0", "pass"]) }),
    ["nav: region pass vs fail", "nav: a#0 pass vs fail"]);
  // Same region verdict but a shared item judged differently is still a difference.
  assert.deepEqual(compareViewVerdicts(pc, { ...pc, boundary: region("unmeasurable", ["c#0", "pass"], ["d#0", "unmeasurable"]) }),
    ["boundary: c#0 unmeasurable vs pass"]);
  assert.deepEqual(compareViewVerdicts(pc, { nav: pc.nav }), ["boundary: only in first view"]);
  assert.deepEqual(compareViewVerdicts({ nav: pc.nav }, pc), ["boundary: only in second view"]);
  assert.deepEqual(compareViewVerdicts({}, {}), []);
  for (const bad of [undefined, null, 0, "x", [], [pc.nav], new Map(), { nav: null }, { nav: { verdict: "pass" } }, { nav: { verdict: "pass", items: "a" } }]) {
    assert.deepEqual(compareViewVerdicts(pc, bad), ["invalid report"], label(bad));
    assert.deepEqual(compareViewVerdicts(bad, pc), ["invalid report"], label(bad));
  }
});

// LM36c (3rd review ①③): any partial overlap counts; the old "more than 1px" tolerance is gone.
test("LM36c boxesIntersect: exactly 1px and sub-pixel overlaps count, touching edges do not", () => {
  const box = (left, top, right, bottom) => ({ left, top, right, bottom });
  const line = box(0, 0, 100, 20);
  // Exactly 1px wide, full height — the old `<= 1` rule skipped this.
  assert.equal(boxesIntersect(line, box(99, 0, 120, 20)), true);
  // Exactly 1px high.
  assert.equal(boxesIntersect(line, box(10, 19, 30, 40)), true);
  // 1px × 1px corner.
  assert.equal(boxesIntersect(line, box(99, 19, 130, 40)), true);
  // Sub-pixel: 0.5px wide, 0.25px high.
  assert.equal(boxesIntersect(line, box(99.5, 0, 120, 20)), true);
  assert.equal(boxesIntersect(line, box(10, 19.75, 30, 40)), true);
  assert.equal(boxesIntersect(line, box(99.9, 19.9, 101, 21)), true);
  // Fully inside / containing.
  assert.equal(boxesIntersect(line, box(10, 5, 20, 15)), true);
  assert.equal(boxesIntersect(line, box(-10, -10, 200, 200)), true);
  // Touching edges (zero width or zero height) and apart: no overlap.
  assert.equal(boxesIntersect(line, box(100, 0, 120, 20)), false);
  assert.equal(boxesIntersect(line, box(0, 20, 100, 40)), false);
  assert.equal(boxesIntersect(line, box(100, 20, 120, 40)), false);
  assert.equal(boxesIntersect(line, box(200, 200, 300, 300)), false);
  // A zero-size box inside the line (a point) does not paint an area.
  assert.equal(boxesIntersect(line, box(50, 10, 50, 10)), false);
  // Symmetric.
  assert.equal(boxesIntersect(box(99.5, 0, 120, 20), line), true);
  // Anything that is not a box → null (the caller reads null as 'cannot tell' = unmeasurable).
  for (const bad of [undefined, null, 0, "box", [], [0, 0, 1, 1], new Map(), new ColorLike(), {}, { left: 0, top: 0, right: 1 },
    box(NaN, 0, 1, 1), box(0, Infinity, 1, 1), box(0, 0, -Infinity, 1), box("0", 0, 1, 1), box(0, 0, 1, null), box(true, 0, 1, 1)]) {
    assert.equal(boxesIntersect(line, bad), null, label(bad));
    assert.equal(boxesIntersect(bad, line), null, label(bad));
  }
});

// LM36d: hidden-text captures. A small PNG encoder written here, independently of png-pixels.mjs (its own
// bitwise CRC and forward filters), so decodePng is checked against bytes it did not produce itself.
const testCrc = (bytes) => {
  let c = 0xffffffff;
  for (const byte of bytes) {
    c ^= byte;
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (~c) >>> 0;
};
const u32 = (value) => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const pngChunk = (type, data) => {
  const body = [...Buffer.from(type, "latin1"), ...data];
  return [...u32(data.length), ...body, ...u32(testCrc(body))];
};
const paeth = (a, b, c) => {
  const p = a + b - c;
  const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};
/** rows = raw pixel bytes per row; filters = filter type per row (0–4). */
const encodePng = ({ width, height, colorType = 2, bitDepth = 8, interlace = 0, rows, filters, chunksAfterHeader = [] }) => {
  const bpp = colorType === 6 ? 4 : 3;
  const filtered = [];
  let previous = new Array(width * bpp).fill(0);
  rows.forEach((raw, y) => {
    const type = filters?.[y] ?? 0;
    filtered.push(type);
    raw.forEach((value, i) => {
      const left = i >= bpp ? raw[i - bpp] : 0;
      const up = previous[i];
      const upLeft = i >= bpp ? previous[i - bpp] : 0;
      const predictor = [0, left, up, (left + up) >> 1, paeth(left, up, upLeft)][type] ?? 0;
      filtered.push((value - predictor) & 0xff);
    });
    previous = raw;
  });
  return Buffer.from([
    137, 80, 78, 71, 13, 10, 26, 10,
    ...pngChunk("IHDR", [...u32(width), ...u32(height), bitDepth, colorType, 0, 0, interlace]),
    ...chunksAfterHeader.flatMap(([type, data]) => pngChunk(type, data)),
    ...pngChunk("IDAT", [...deflateSync(Buffer.from(filtered))]),
    ...pngChunk("IEND", []),
  ]);
};

test("LM36d decodePng: RGB and RGBA, all five filters, and every malformed input throws", () => {
  // 3×5 RGB, one row per filter type, values chosen so that every predictor matters (and wraps past 255).
  const rgbRows = [
    [17, 18, 20, 200, 10, 250, 0, 255, 128],
    [255, 0, 1, 17, 18, 20, 99, 98, 97],
    [3, 250, 7, 251, 4, 252, 5, 253, 6],
    [128, 128, 128, 0, 0, 0, 255, 255, 255],
    [10, 200, 30, 220, 40, 240, 50, 250, 60],
  ];
  const rgb = decodePng(encodePng({ width: 3, height: 5, rows: rgbRows, filters: [0, 1, 2, 3, 4], chunksAfterHeader: [["sRGB", [0]]] }));
  assert.equal(rgb.width, 3);
  assert.equal(rgb.height, 5);
  assert.ok(rgb.data instanceof Uint8Array);
  const expectedRgb = rgbRows.flatMap((row) => [0, 1, 2].flatMap((x) => [...row.slice(x * 3, x * 3 + 3), 255]));
  assert.deepEqual([...rgb.data], expectedRgb);
  // 2×5 RGBA with the filters in another order.
  const rgbaRows = [
    [1, 2, 3, 255, 4, 5, 6, 254],
    [200, 100, 50, 0, 50, 100, 200, 128],
    [9, 9, 9, 9, 250, 250, 250, 250],
    [0, 255, 0, 255, 255, 0, 255, 0],
    [17, 18, 20, 255, 17, 18, 20, 255],
  ];
  const rgba = decodePng(encodePng({ width: 2, height: 5, colorType: 6, rows: rgbaRows, filters: [4, 3, 2, 1, 0] }));
  assert.deepEqual([...rgba.data], rgbaRows.flat());

  const good = encodePng({ width: 1, height: 1, rows: [[17, 18, 20]] });
  assert.deepEqual([...decodePng(new Uint8Array(good)).data], [17, 18, 20, 255]);
  for (const bad of [undefined, null, "png", 5, [137, 80], {}, new ArrayBuffer(8)]) {
    assert.throws(() => decodePng(bad), TypeError, label(bad));
  }
  const flipped = Buffer.from(good);
  flipped[flipped.length - 20] ^= 0xff; // inside IDAT → its CRC no longer matches
  const noEnd = good.subarray(0, good.length - 12);
  const cases = [
    [Buffer.alloc(0), /bad signature/],
    [Buffer.from("not a png at all"), /bad signature/],
    [flipped, /bad CRC/],
    [good.subarray(0, 20), /truncated/],
    [noEnd, /missing IEND/],
    [encodePng({ width: 1, height: 1, colorType: 0, rows: [[17, 18, 20]] }), /unsupported format/],
    [encodePng({ width: 1, height: 1, bitDepth: 16, rows: [[17, 18, 20]] }), /unsupported format/],
    [encodePng({ width: 1, height: 1, interlace: 1, rows: [[17, 18, 20]] }), /interlace/],
    [encodePng({ width: 2, height: 1, rows: [[17, 18, 20]] }), /size does not match/],
    [encodePng({ width: 1, height: 1, rows: [[17, 18, 20]], filters: [5] }), /unknown filter 5/],
    [encodePng({ width: 0, height: 1, rows: [[]] }), /empty image/],
    // Too large is refused from the header alone (nothing is allocated or inflated).
    [encodePng({ width: 4097, height: 4096, rows: [[0, 0, 0]] }), /too large/],
  ];
  for (const [bytes, message] of cases) assert.throws(() => decodePng(bytes), message, String(message));
  assert.equal(MAX_PNG_PIXELS, 4096 * 4096);
  // IHDR not first.
  const late = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, ...pngChunk("IDAT", []), ...good.subarray(8)]);
  assert.throws(() => decodePng(late), /IHDR is not the first/);
});

test("LM36d backgroundUniformity: every pixel within 1 of the computed background, or not uniform", () => {
  const image = (width, height, pixel) => ({ width, height, data: Uint8Array.from({ length: width * height * 4 }, (_, i) => pixel[i % 4]) });
  const page = image(4, 3, [17, 18, 20, 255]);
  assert.deepEqual(backgroundUniformity(page, PAGE_COLOR), { uniform: true, pixels: 12, mismatched: 0, maxDifference: 0, firstMismatch: null });
  // The computed background is a float: 159.8, 160.2, 161 (white at opacity 0.6 on the page).
  const panel = paintTextOnChain("#000", [{ background: "#fff", opacity: 0.6 }, { background: PAGE_COLOR }]).background;
  const near = backgroundUniformity(image(2, 2, [160, 160, 161, 255]), panel);
  assert.equal(near.uniform, true);
  assert.ok(near.maxDifference > 0 && near.maxDifference <= CHANNEL_TOLERANCE);
  assert.equal(backgroundUniformity(image(1, 1, [159, 161, 160, 255]), panel).uniform, true); // 0.8, 0.8, 1
  assert.equal(backgroundUniformity(image(1, 1, [161, 160, 161, 255]), panel).uniform, false); // 1.2 on red
  // ONE pixel off by 2 among many → not uniform (no share of pixels may differ).
  const one = image(50, 20, [17, 18, 20, 255]);
  const at = (7 * 50 + 31) * 4;
  one.data[at + 2] = 22;
  const result = backgroundUniformity(one, PAGE_COLOR);
  assert.deepEqual(result, { uniform: false, pixels: 1000, mismatched: 1, maxDifference: 2, firstMismatch: { x: 31, y: 7, rgba: [17, 18, 22, 255] } });
  // Exactly 1 off is the same colour; alpha is compared to 255 the same way.
  assert.equal(backgroundUniformity(image(1, 1, [18, 19, 21, 255]), PAGE_COLOR).uniform, true);
  assert.equal(backgroundUniformity(image(1, 1, [17, 18, 20, 254]), PAGE_COLOR).uniform, true);
  assert.equal(backgroundUniformity(image(1, 1, [17, 18, 20, 253]), PAGE_COLOR).uniform, false);
  assert.equal(backgroundUniformity({ ...image(1, 1, [17, 18, 20, 255]), data: new Uint8ClampedArray([17, 18, 20, 255]) }, PAGE_COLOR).uniform, true);
  // Not an image or not a usable background colour → null (the caller reports background-capture-failed).
  const ok = image(1, 1, [17, 18, 20, 255]);
  for (const bad of [undefined, null, 0, "png", [], new Map(), new ColorLike(), {}, { ...ok, width: 0 }, { ...ok, width: -1 },
    { ...ok, width: NaN }, { ...ok, width: Infinity }, { ...ok, width: 1.5 }, { ...ok, width: true }, { ...ok, height: "1" },
    { ...ok, data: [17, 18, 20, 255] }, { ...ok, data: new Uint8Array(3) }, { ...ok, data: new Uint8Array(0), width: 0, height: 0 },
    { ...ok, data: new Float32Array(4) }]) {
    assert.equal(backgroundUniformity(bad, PAGE_COLOR), null, label(bad));
  }
  for (const expected of [undefined, null, "", "nope", "rgba(17, 18, 20, 0.5)", "transparent", NaN, { r: 0, g: 0 }]) {
    assert.equal(backgroundUniformity(ok, expected), null, label(expected));
  }
});

test("LM36d applyBackgroundCheck: a computed verdict stands only on a uniform capture", () => {
  const pass = judgeTextContrast({ fg: "#ececea", chain: [{ background: PAGE_COLOR }] });
  const fail = judgeTextContrast({ fg: "#777", chain: [{ background: "#fff" }] });
  const unmeasurable = (reason) => ({ verdict: VERDICT.UNMEASURABLE, ratio: null, required: AA_BODY_TEXT, reason });
  assert.equal(applyBackgroundCheck(pass, { uniform: true }), pass);
  assert.equal(applyBackgroundCheck(fail, { uniform: true }), fail);
  assert.deepEqual(applyBackgroundCheck(pass, { uniform: false, mismatched: 1 }), unmeasurable("background-not-uniform"));
  assert.deepEqual(applyBackgroundCheck(fail, { uniform: false }), unmeasurable("background-not-uniform"));
  for (const check of [undefined, null, {}, { uniform: null }, { uniform: "true" }, { uniform: 1 }, [true], new Map(), new ColorLike()]) {
    assert.deepEqual(applyBackgroundCheck(pass, check), unmeasurable("background-capture-failed"), label(check));
  }
  // An unmeasurable judgement keeps its own reason whatever the capture said.
  const blocked = judgeTextContrast({ fg: "#fff", chain: [], blocked: "text-over-picture" });
  assert.equal(applyBackgroundCheck(blocked, { uniform: true }), blocked);
  assert.equal(applyBackgroundCheck(blocked, null), blocked);
  for (const judged of [undefined, null, {}, { verdict: "PASS" }, "pass"]) {
    assert.deepEqual(applyBackgroundCheck(judged, { uniform: true }), unmeasurable("invalid-sample"), label(judged));
  }
});

test("LM36d CHANNEL_TOLERANCE 1: why an 8-bit screen pixel can differ from the float background by up to 1, not 0", () => {
  assert.equal(CHANNEL_TOLERANCE, 1);
  // (1) The computed background is often not an integer, so exact equality with any 8-bit pixel is impossible.
  const panel = paintTextOnChain("#000", [{ background: "#fff", opacity: 0.6 }, { background: PAGE_COLOR }]).background;
  assert.ok(!Number.isInteger(panel.r) && !Number.isInteger(panel.g), `${panel.r}, ${panel.g}`);
  // (2) One translucent layer the way an 8-bit compositor stores it: alpha as a byte (a8/255), then the mix
  // rounded to a byte. Alpha quantisation moves a channel by at most 255·(0.5/255) = 0.5 and rounding by 0.5,
  // so the pixel stays within 1 of the float result; and it does go past 0.5 (rounding alone is not enough).
  // The loop below checks samples of that bound (6 channel pairs × alpha in 0.001 steps), not every case.
  let worst = 0;
  for (let step = 0; step <= 1000; step += 1) {
    const alpha = step / 1000;
    for (const [top, bottom] of [[255, 0], [0, 255], [255, 17], [17, 255], [236, 20], [128, 18]]) {
      const float = toColor(paintTextOnChain("#000", [{ background: { r: top, g: top, b: top, a: alpha } }, { background: { r: bottom, g: bottom, b: bottom } }]).background).r;
      const a8 = Math.round(alpha * 255) / 255;
      const pixel = Math.round(top * a8 + bottom * (1 - a8));
      worst = Math.max(worst, Math.abs(pixel - float));
    }
  }
  assert.ok(worst <= CHANNEL_TOLERANCE, `worst ${worst}`);
  assert.ok(worst > 0.5, `worst ${worst}: a 0.5 rule would flag correct pixels`);
  // (3) The tolerance does not hide a real patch: 2 off on any channel is not uniform.
  const patch = { width: 1, height: 1, data: Uint8Array.from([Math.round(panel.r) + 2, Math.round(panel.g), Math.round(panel.b), 255]) };
  assert.equal(backgroundUniformity(patch, panel).uniform, false);
});

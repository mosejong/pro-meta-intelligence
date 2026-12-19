import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  AA_BODY_TEXT, LIGHT_SURFACE_LUMINANCE, PAGE_COLOR, compositeOver, contrastRatio, effectiveBackground,
  parseColor, relativeLuminance, requiredRatio, toColor,
} from "./color-contrast.mjs";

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

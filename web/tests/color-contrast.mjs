// LM36a: WCAG 2.x contrast helpers for the dark-mode unit test (dark-contrast.test.mjs).
// LM36b adds the verdict helpers at the end of this file for the PC/mobile E2E (e2e/dark-mode-contrast.spec.mjs);
// LM36d adds the background-uniformity helpers used on hidden-text captures.
// Pure functions. What each helper returns for input it does not accept is part of its contract and is
// asserted exactly in dark-contrast.test.mjs:
//   parseColor(input)          string only; any non-string (number, boolean, object, array, null, …) → null
//   toColor(value)             colour string, or a plain {r, g, b, a?} object with number channels → new
//                              {r, g, b, a}; everything else (numbers, booleans, arrays, Map, Date, boxed
//                              strings, class instances, string/boolean channels, NaN, ±Infinity, -1, 256,
//                              alpha outside 0–1) → null
//   compositeOver, relativeLuminance, contrastRatio
//                              go through toColor; any argument toColor rejects → null
//   compositeOver(top, bottom) source-over that counts both alphas (a translucent bottom is not treated as
//                              opaque); the result is opaque only when top or bottom is opaque
//   effectiveBackground(stack, page)
//                              stack undefined/null → no layers (the page colour); any other non-array → null;
//                              page omitted (undefined) → PAGE_COLOR, page null or other rejected value → null;
//                              a rejected layer or page colour → null. A translucent page colour is first put on
//                              PAGE_COLOR, then the layers on that, so the result is always opaque
//   requiredRatio(size, weight) never null: it is a threshold, so anything that is not a finite positive
//                              number of pixels (strings such as "24", booleans, null, NaN, …) gets the
//                              strict body-text value 4.5; a non-number weight counts as not bold

// A channel token inside rgb(): plain decimal only (no hex "0x10", no exponent "1e2", no percentages).
const DECIMAL = /^(?:\d+(?:\.\d+)?|\.\d+)$/;

/** Parse "#rgb", "#rrggbb", "#rrggbbaa", "rgb(r, g, b)", "rgba(r, g, b, a)" or "rgb(r g b / a)". */
export function parseColor(input) {
  if (typeof input !== "string") return null;
  const text = input.trim().toLowerCase();
  if (!text) return null;
  if (text === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(text);
  if (hex) {
    const digits = hex[1].length === 3 ? [...hex[1]].map((ch) => ch + ch).join("") : hex[1];
    const at = (index) => Number.parseInt(digits.slice(index, index + 2), 16);
    return { r: at(0), g: at(2), b: at(4), a: digits.length === 8 ? at(6) / 255 : 1 };
  }
  const fn = /^rgba?\((.*)\)$/.exec(text);
  if (!fn) return null;
  const parts = fn[1].split(/[\s,/]+/).filter(Boolean);
  if (parts.length !== 3 && parts.length !== 4) return null;
  if (!parts.slice(0, 3).every((part) => DECIMAL.test(part))) return null;
  const channels = parts.slice(0, 3).map(Number);
  const alphaText = parts[3] ?? "1";
  const percent = alphaText.endsWith("%");
  const alphaNumber = percent ? alphaText.slice(0, -1) : alphaText;
  if (!DECIMAL.test(alphaNumber)) return null;
  const a = percent ? Number(alphaNumber) / 100 : Number(alphaNumber);
  if (channels.some((value) => value > 255)) return null;
  if (a > 1) return null;
  return { r: channels[0], g: channels[1], b: channels[2], a };
}

const isChannel = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 255;
const isAlpha = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
const isPlainObject = (value) => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

/** A colour string or a plain {r, g, b, a?} object; see the contract at the top of this file. */
export function toColor(value) {
  if (typeof value === "string") return parseColor(value);
  if (!isPlainObject(value)) return null;
  const a = value.a === undefined ? 1 : value.a;
  if (![value.r, value.g, value.b].every(isChannel) || !isAlpha(a)) return null;
  return { r: value.r, g: value.g, b: value.b, a };
}

/**
 * Source-over: put `top` over `bottom`, both possibly translucent (the bottom's alpha counts too).
 * Result alpha = ta + ba·(1 − ta); opaque only when one of them is opaque. Both fully transparent →
 * {0, 0, 0, 0}. Rejected input → null.
 */
export function compositeOver(topInput, bottomInput) {
  const top = toColor(topInput);
  const bottom = toColor(bottomInput);
  if (!top || !bottom) return null;
  // Exactly 1 when either side is opaque (no 0.999… from float rounding).
  const a = top.a >= 1 || bottom.a >= 1 ? 1 : top.a + bottom.a * (1 - top.a);
  if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
  const mix = (key) => (top[key] * top.a + bottom[key] * bottom.a * (1 - top.a)) / a;
  return { r: mix("r"), g: mix("g"), b: mix("b"), a };
}

/** The dark page colour (globals.css html/body) that translucent backgrounds sit on. */
export const PAGE_COLOR = "#111214";

/** Flatten a background stack (element first, root last) onto the page colour. */
export function effectiveBackground(stack, pageColor = PAGE_COLOR) {
  const page = toColor(pageColor);
  if (!page) return null;
  // The page colour is made opaque first (a translucent page sits on PAGE_COLOR), so every layer below
  // composites onto an opaque base and the result is always opaque.
  let base = page.a >= 1 ? page : compositeOver(page, PAGE_COLOR);
  if (stack !== undefined && stack !== null && !Array.isArray(stack)) return null;
  const layers = [];
  for (const value of stack ?? []) {
    const color = toColor(value);
    if (!color) return null;
    layers.push(color);
    if (color.a >= 1) break;
  }
  for (const layer of layers.reverse()) base = compositeOver(layer, base);
  return base;
}

/** WCAG relative luminance of the colour's r, g, b (alpha is ignored; flatten first). Rejected input → null. */
export function relativeLuminance(color) {
  const parsed = toColor(color);
  if (!parsed) return null;
  const linear = (channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(parsed.r) + 0.7152 * linear(parsed.g) + 0.0722 * linear(parsed.b);
}

/**
 * WCAG contrast ratio (1–21). A translucent background is first put on the dark page colour, a translucent
 * foreground on that background. Rejected input → null.
 */
export function contrastRatio(foreground, background) {
  const fg = toColor(foreground);
  const bgRaw = toColor(background);
  if (!fg || !bgRaw) return null;
  const bg = bgRaw.a >= 1 ? bgRaw : compositeOver(bgRaw, PAGE_COLOR);
  const fgFlat = fg.a >= 1 ? fg : compositeOver(fg, bg);
  const [light, dark] = [relativeLuminance(fgFlat), relativeLuminance(bg)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** The WCAG AA body-text ratio this project checks against (unchanged by LM36a). */
export const AA_BODY_TEXT = 4.5;

/** WCAG AA: 4.5:1 for body text, 3:1 for large text (24px+, or 18.66px+ bold). Never null; see the contract. */
export function requiredRatio(fontSizePx, fontWeight) {
  const isNumber = (value) => typeof value === "number" && Number.isFinite(value);
  if (!isNumber(fontSizePx) || fontSizePx <= 0) return AA_BODY_TEXT;
  const bold = isNumber(fontWeight) && fontWeight >= 700;
  return fontSizePx >= 24 || (fontSizePx >= 18.66 && bold) ? 3 : AA_BODY_TEXT;
}

/** "Light" surface on the dark theme: luminance above this reads as a white patch. */
export const LIGHT_SURFACE_LUMINANCE = 0.7;

// LM36b: verdicts for the PC/mobile E2E (e2e/dark-mode-contrast.spec.mjs), on colours the browser computed
// (getComputedStyle). Contract, asserted exactly in dark-contrast.test.mjs:
//   paintTextOnChain(fg, chain)
//                              chain = the text's element and its ancestors up to <html>, innermost first, each a
//                              plain { background, opacity? } (opacity missing → 1). CSS opacity groups: each
//                              element's group is its background with its inside on top, then the whole group is
//                              faded by its opacity; the outermost group sits on PAGE_COLOR. Painted once with the
//                              text and once without → { text, background }, both opaque. A foreground toColor
//                              rejects, a non-array chain, a non-plain-object link, a background toColor rejects
//                              or an opacity that is not a number in 0–1 → null.
//   judgeTextContrast(sample)  sample = { fg, chain, blocked? }. Always returns
//                              { verdict, ratio, required, reason } with required = AA_BODY_TEXT (4.5) for every
//                              text, never null. verdict is "pass" (ratio ≥ 4.5), "fail" (ratio < 4.5) or
//                              "unmeasurable" (ratio null). Unmeasurable is never a pass: a non-plain-object
//                              sample ("invalid-sample"), a non-empty string `blocked` (the reason the browser
//                              side gave, e.g. text over a picture), a foreground toColor rejects
//                              ("foreground-unreadable"), or a chain paintTextOnChain rejects
//                              ("background-unreadable"). A `blocked` that is not a non-empty string is ignored.
//   regionContrastSummary(judged)
//                              array of judgements → { verdict, pass, fail, unmeasurable }. Any fail → "fail";
//                              otherwise any unmeasurable or no pass at all (empty array) → "unmeasurable";
//                              otherwise "pass". A non-array, or an entry without a known verdict → null.
//   compareViewVerdicts(first, second)
//                              two { [region]: { verdict, items: [{ key, verdict }] } } reports → array of
//                              difference lines (empty = same verdicts). Regions present in only one view, a
//                              different region verdict, or a different verdict for an item key present in both
//                              views are differences. Item keys present in one view only are not (layouts
//                              differ); they are counted by the caller. A non-plain-object report or region →
//                              a single "invalid report" line, never an empty array.
//   boxesIntersect(a, b)       LM36c: two { left, top, right, bottom } boxes → true when the intersection has
//                              width > 0 AND height > 0 (any partial overlap, no tolerance: exactly 1px or a
//                              fraction of a pixel counts; only touching edges or no overlap does not). A box
//                              that is not a plain object, or whose four sides are not finite numbers → null
//                              (the caller treats null as 'cannot tell' = unmeasurable, never as clear).
export const VERDICT = Object.freeze({ PASS: "pass", FAIL: "fail", UNMEASURABLE: "unmeasurable" });
const VERDICTS = new Set(Object.values(VERDICT));

const unmeasurable = (reason) => ({ verdict: VERDICT.UNMEASURABLE, ratio: null, required: AA_BODY_TEXT, reason });

// Float compositing can land a hair outside 0–255 / 0–1, which toColor would then reject.
const clampColor = ({ r, g, b, a }) => {
  const channel = (value) => Math.min(255, Math.max(0, value));
  return { r: channel(r), g: channel(g), b: channel(b), a: Math.min(1, Math.max(0, a)) };
};

/** Text and background as really painted through nested opacity groups; see the LM36b contract above. */
export function paintTextOnChain(fg, chain) {
  const text = toColor(fg);
  if (!text || !Array.isArray(chain)) return null;
  const links = [];
  for (const link of chain) {
    if (!isPlainObject(link)) return null;
    const background = toColor(link.background);
    const opacity = link.opacity === undefined ? 1 : link.opacity;
    if (!background || !isAlpha(opacity)) return null;
    links.push({ background, opacity });
  }
  const paint = (start) => {
    let content = start;
    for (const { background, opacity } of links) {
      content = clampColor(compositeOver(content, background));
      content = { ...content, a: content.a * opacity };
    }
    return clampColor(compositeOver(content, PAGE_COLOR));
  };
  return { text: paint(text), background: paint({ r: 0, g: 0, b: 0, a: 0 }) };
}

/** One text sample → pass / fail / unmeasurable against 4.5:1; see the LM36b contract above. */
export function judgeTextContrast(sample) {
  if (!isPlainObject(sample)) return unmeasurable("invalid-sample");
  if (typeof sample.blocked === "string" && sample.blocked) return unmeasurable(sample.blocked);
  if (!toColor(sample.fg)) return unmeasurable("foreground-unreadable");
  const painted = paintTextOnChain(sample.fg, sample.chain);
  if (!painted) return unmeasurable("background-unreadable");
  const ratio = contrastRatio(painted.text, painted.background);
  if (typeof ratio !== "number" || !Number.isFinite(ratio)) return unmeasurable("background-unreadable");
  return { verdict: ratio >= AA_BODY_TEXT ? VERDICT.PASS : VERDICT.FAIL, ratio, required: AA_BODY_TEXT, reason: null };
}

/** Region verdict from its text judgements; unmeasurable or empty never counts as a pass. */
export function regionContrastSummary(judged) {
  if (!Array.isArray(judged)) return null;
  const counts = { pass: 0, fail: 0, unmeasurable: 0 };
  for (const item of judged) {
    if (!isPlainObject(item) || !VERDICTS.has(item.verdict)) return null;
    counts[item.verdict] += 1;
  }
  const verdict = counts.fail > 0 ? VERDICT.FAIL
    : counts.unmeasurable > 0 || counts.pass === 0 ? VERDICT.UNMEASURABLE : VERDICT.PASS;
  return { verdict, ...counts };
}

/** PC ↔ mobile: same region verdicts and the same verdict for every item key both views have. */
export function compareViewVerdicts(first, second) {
  const valid = (report) => isPlainObject(report)
    && Object.values(report).every((region) => isPlainObject(region) && Array.isArray(region.items));
  if (!valid(first) || !valid(second)) return ["invalid report"];
  const differences = [];
  const names = [...new Set([...Object.keys(first), ...Object.keys(second)])].sort();
  for (const name of names) {
    const a = first[name];
    const b = second[name];
    if (!a || !b) { differences.push(`${name}: only in ${a ? "first" : "second"} view`); continue; }
    if (a.verdict !== b.verdict) differences.push(`${name}: region ${String(a.verdict)} vs ${String(b.verdict)}`);
    const byKey = new Map(b.items.filter(isPlainObject).map((item) => [item.key, item.verdict]));
    for (const item of a.items) {
      if (!isPlainObject(item) || !byKey.has(item.key)) continue;
      const other = byKey.get(item.key);
      if (item.verdict !== other) differences.push(`${name}: ${String(item.key)} ${String(item.verdict)} vs ${String(other)}`);
    }
  }
  return differences;
}

/** LM36c: any partial overlap (width > 0 and height > 0, no 1px tolerance); see the contract above. */
export function boxesIntersect(a, b) {
  const sides = (box) => isPlainObject(box)
    && ["left", "top", "right", "bottom"].every((side) => typeof box[side] === "number" && Number.isFinite(box[side]));
  if (!sides(a) || !sides(b)) return null;
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return width > 0 && height > 0;
}

// LM36d: a computed contrast is used only when the screen agrees with the computed background. The E2E sampler
// hides the text of one element (colour transparent, no text-shadow), captures its line boxes and hands the
// decoded pixels here. Contract, asserted exactly in dark-contrast.test.mjs:
//   CHANNEL_TOLERANCE          1. A pixel is "the same colour" as the computed background when each of r, g, b
//                              differs by at most 1 and alpha by at most 1 from 255. Why not 0: the computed
//                              background is a float (e.g. white at opacity 0.6 on #111214 = 159.8, 160.2, 161),
//                              so an 8-bit pixel can never equal it exactly; the browser stores alpha in 8 bits
//                              (≤ 0.5 channel error for one translucent layer) and rounds the result (≤ 0.5), so
//                              one translucent layer stays within 1. That bound is the argument; it is not checked
//                              exhaustively: dark-contrast.test.mjs computes samples of it (6 channel pairs × alpha
//                              in 0.001 steps), and the browser regression in e2e/dark-mode-contrast-sampler.spec.mjs
//                              measures one case (검수 F5). Deeper
//                              translucent stacks may drift further; they are then unmeasurable, never a pass.
//   backgroundUniformity(image, expected)
//                              image = { width, height, data } with positive integer sizes and data a Uint8Array /
//                              Uint8ClampedArray of exactly width·height·4 RGBA bytes (decodePng in png-pixels.mjs);
//                              expected = an opaque colour toColor accepts. → { uniform, pixels, mismatched,
//                              maxDifference, firstMismatch } where uniform is true only when EVERY pixel is within
//                              CHANNEL_TOLERANCE (no share of pixels may differ). Anything else (non-plain-object
//                              image, wrong sizes or byte count, NaN/Infinity/bool sizes, a translucent or
//                              unreadable expected colour) → null.
//   applyBackgroundCheck(judged, check)
//                              judged = a judgeTextContrast result. Unmeasurable stays as it is. A pass or fail
//                              stands only when check is a plain object with uniform === true; uniform === false →
//                              unmeasurable "background-not-uniform"; anything else (null, a capture error, a
//                              non-boolean uniform) → unmeasurable "background-capture-failed". A judged value
//                              without a known verdict → unmeasurable "invalid-sample".
export const CHANNEL_TOLERANCE = 1;

/** Every captured pixel vs the computed background (within CHANNEL_TOLERANCE); see the LM36d contract above. */
export function backgroundUniformity(image, expected) {
  if (!isPlainObject(image)) return null;
  const { width, height, data } = image;
  const size = (value) => Number.isSafeInteger(value) && value > 0;
  if (!size(width) || !size(height)) return null;
  if (!(data instanceof Uint8Array || data instanceof Uint8ClampedArray) || data.length !== width * height * 4) return null;
  const bg = toColor(expected);
  if (!bg || bg.a !== 1) return null;
  let mismatched = 0;
  let maxDifference = 0;
  let firstMismatch = null;
  for (let i = 0; i < data.length; i += 4) {
    const difference = Math.max(Math.abs(data[i] - bg.r), Math.abs(data[i + 1] - bg.g), Math.abs(data[i + 2] - bg.b), 255 - data[i + 3]);
    if (difference > maxDifference) maxDifference = difference;
    if (difference > CHANNEL_TOLERANCE) {
      mismatched += 1;
      const pixel = i / 4;
      firstMismatch ??= { x: pixel % width, y: Math.floor(pixel / width), rgba: [data[i], data[i + 1], data[i + 2], data[i + 3]] };
    }
  }
  return { uniform: mismatched === 0, pixels: width * height, mismatched, maxDifference, firstMismatch };
}

/** A computed pass/fail stands only on a uniform background capture; see the LM36d contract above. */
export function applyBackgroundCheck(judged, check) {
  if (!isPlainObject(judged) || !VERDICTS.has(judged.verdict)) return unmeasurable("invalid-sample");
  if (judged.verdict === VERDICT.UNMEASURABLE) return judged;
  if (isPlainObject(check) && check.uniform === true) return judged;
  if (isPlainObject(check) && check.uniform === false) return unmeasurable("background-not-uniform");
  return unmeasurable("background-capture-failed");
}

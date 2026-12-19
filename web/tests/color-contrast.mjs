// LM36a: WCAG 2.x contrast helpers for the dark-mode unit test (dark-contrast.test.mjs).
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

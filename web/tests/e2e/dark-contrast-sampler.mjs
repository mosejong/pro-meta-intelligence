import { basename } from "node:path";
import {
  AA_BODY_TEXT, CHANNEL_TOLERANCE, VERDICT, applyBackgroundCheck, backgroundUniformity, judgeTextContrast, paintTextOnChain,
  regionContrastSummary,
} from "../color-contrast.mjs";
import { decodePng } from "../png-pixels.mjs";

// LM36b: shared by dark-mode-contrast.spec.mjs (the four LM36 regions on PC and mobile) and
// dark-mode-contrast-sampler.spec.mjs (fixed-HTML regressions for this sampler). Not a .spec file, so
// Playwright does not collect it as a test. Moved into place from build/ref/lm36b-p1 by LM36c (any partial overlap
// counts, no 1px tolerance) and from build/ref/lm36c-p1 by LM36d, which replaced the ::before/::after extent
// geometry of LM36c (inset, size, rounding, transform, zoom, float branches) with a screen check (step 3 below).
//
// What the sampler guarantees:
//   1. colours come from getComputedStyle (sampleRegion). Every visible text (own text nodes, form value /
//      placeholder / selected option) is one item with the text colour and its opacity chain (the element and
//      every ancestor up to <html>, innermost first, each { background, opacity }); paintTextOnChain in
//      color-contrast.mjs fades whole groups by opacity, so the background and the text are both faded;
//   2. an item is 'blocked' (unmeasurable, never a pass) when, wherever its background can still show through,
//      an element or <html> has a background image/gradient, a ::before/::after of the element or a see-through
//      ancestor paints a colour or image, a filter / blend mode / backdrop filter is on the path, or the page
//      bottom is not opaque; or, for ANY line box of ANY of its own text nodes (the element box for form fields),
//      when a visible non-ancestor ELEMENT that paints (a picture, a background colour/image) overlaps the line
//      box AT ALL (intersection width > 0 and height > 0, the same rule as boxesIntersect in color-contrast.mjs;
//      no tolerance), unless it lies outside the opaque cut and elementsFromPoint at the overlap centre shows it
//      painted under the cut; or when, at three points (left, middle, right) of every line box, the point is off
//      screen, the element is not hit there, or something painting is above it;
//   3. LM36d: for every item still measured after 1–2, its computed contrast is used ONLY when the screen agrees
//      with the computed background (captureUniformity). The item's own text is hidden — inline !important
//      colour, -webkit-text-fill-color, stroke, decoration and emphasis colour transparent, text-shadow none,
//      transition none on the element and its placeholder; descendants and the element's ::before/::after are
//      pinned to their computed colours, and the element's own non-text paints that may follow its colour
//      (border/outline/column-rule/accent colours, box-shadow, background — 검수 F1) are pinned to their computed
//      values and checked unchanged, so that only this element's text disappears (a value still naming
//      currentColor → no capture) — and each line box (the content box for form fields; a form field that it or an
//      ancestor scales, rotates, skews or zooms has no reliable content box → no capture, 검수 F2) is captured over every device pixel it touches (floor/ceil, nothing grown or
//      shrunk). Every captured pixel must be within CHANNEL_TOLERANCE (1 per channel, the 8-bit rounding of a
//      float background; see color-contrast.mjs and its unit test) of the computed background. One pixel that
//      differs → "background-not-uniform"; a capture that fails, cannot be decoded, a line box off screen, or
//      text that could not be hidden → "background-capture-failed". Neither is a pass. LM41f: every scroll the
//      sampler makes (hit test in sampleRegion and hidden-text capture) is instant (under the app's html
//      { scroll-behavior: smooth } a plain call animated, so geometry was read and clips were cut while the page
//      still moved). That this caused the PC/mobile split of the 2026-12-21 run is a hypothesis from the code; the
//      real per-item cause is unconfirmed (미확인) until a rerun. And
//      after each capture the line box and scroll position must equal those the clip was cut from, else
//      "background-capture-failed" (line box moved during capture). This compares before and after only: a page
//      that moves during the capture and comes back to the same place is not detected. The page is restored
//      (style attributes byte-for-byte as before, helper style sheet removed) after each item; a restore that
//      fails ends checkRegion with "capture-restore-failed" recorded, because later items would be measured on a
//      changed page.
// So anything that paints under or over the text inside its line boxes — a ::before/::after wherever its box
// ends up (size, min-size, rounding, scaled ancestor, its own zoom, float overflow, sub-pixel reach), another
// element's border or shadow, an overflowing box — makes the text unmeasurable as soon as it changes one pixel
// by more than 1 per channel, without computing where it is.
// Not covered (listed as limits in DEVELOPMENT_LOG): paint that differs from the computed background by at most 1
// per channel; something painted over the glyphs in exactly the background colour (the hidden-text capture cannot
// tell it from the background); deeper translucent stacks whose 8-bit rounding drifts past 1 are unmeasurable
// rather than measured; text drawn by ::first-letter / ::first-line rules with their own colour is not hidden
// (then unmeasurable).
//
// checkRegion keeps the 대표 확인 목록 safe: every judged entry is pushed into `sink` BEFORE any attachment capture is
// taken, a failed region or element attachment capture is written into the entry (status "failed" + error) instead of
// ending the function, and a sampling or restore failure is recorded in `sink` before it is rethrown.

export const ITEM = "data-lm36b-item";
const HIDE = "data-lm36d-hide";
const HIDE_STYLE_ID = "lm36d-hide-style";

/** The four LM36 regions (ROADMAP LM36): first load, below the home intro, the details bar, the boundary. */
export const REGIONS = {
  "first-loading": { label: "첫 로딩 화면", scope: "main.draft-lab-loading" },
  "home-below-intro": { label: "홈 소개 아래 영역(하단 안내·고지)", scope: "main.draft-lab footer.studio-preview-footer" },
  "details-nav": { label: "상세 분석 상단 버튼 막대", scope: "#studio-panel-details .draft-workspace-nav" },
  // The button beside '검증 경계' is rendered only when VITE_PROOF_ENABLED is on (LM30); when it is missing it
  // is listed as not measured instead of passing silently.
  "boundary": { label: "'검증 경계' 영역과 옆 버튼", scope: "#studio-panel-details .draft-lab-boundary", part: { selector: "a", label: "옆 버튼(링크)" } },
};

export const REASON_KO = {
  "text-over-background-image": "글자 아래에 그림·그라데이션 배경이 있음",
  "text-over-picture": "글자 아래에 그림(이미지·캔버스·SVG)이 있음",
  "pseudo-element-background": "글자 둘레 ::before/::after 장식이 색·그림을 칠함",
  "overlapping-background": "조상이 아닌 다른 요소의 배경이 글자 아래에 일부라도 겹침",
  "covered-by-other-element": "다른 요소가 글자 위를 덮음",
  "not-on-top-at-text-point": "글자 위치에서 그 요소를 찾지 못함",
  "text-point-off-screen": "글자 위치가 화면 밖",
  "filter-or-blend-mode": "필터·혼합 효과가 있어 실제 색이 계산값과 다를 수 있음",
  "page-background-not-opaque": "페이지 바탕색이 불투명하지 않음",
  "page-background-image": "페이지 바탕에 그림이 있음",
  "background-unreadable": "배경색 값을 읽을 수 없음",
  "foreground-unreadable": "글자색 값을 읽을 수 없음",
  "background-not-uniform": `글자를 숨기고 찍은 글자 줄 화면에 계산한 배경색과 다른 픽셀이 있음(채널당 ${CHANNEL_TOLERANCE} 넘게 차이)`,
  "background-capture-failed": "글자를 숨긴 글자 줄 화면을 찍거나 읽지 못함",
  "capture-restore-failed": "글자를 숨긴 뒤 화면을 되돌리지 못함",
  "invalid-sample": "측정 자료 형식 오류",
  "no-text-in-region": "영역 안에 측정할 글자가 없음",
  "region-not-found": "영역을 화면에서 찾지 못함",
  "sampling-failed": "브라우저에서 색을 수집하지 못함",
  "part-not-rendered": "이 빌드에서는 그 부분이 화면에 없음",
  "part-check-failed": "그 부분이 있는지 확인하지 못함",
};
export const reasonKo = (reason) => REASON_KO[reason] ?? `알 수 없는 이유(${reason})`;

const shortError = (error) => String(error?.message ?? error).split("\n")[0].slice(0, 200);

/** Computed colours and opacity chains of every visible text under `scope`; see guarantees 1–2 above. */
export async function sampleRegion(page, scope) {
  return page.evaluate(({ scope: selector, itemAttr }) => {
    for (const el of document.querySelectorAll(`[${itemAttr}]`)) el.removeAttribute(itemAttr);
    // An invalid selector throws here, before anything is changed on the page.
    const roots = [...document.querySelectorAll(selector)].filter((el) => el.checkVisibility());
    // elementsFromPoint skips pointer-events:none; let every element answer while sampling.
    const pointer = document.createElement("style");
    pointer.textContent = "* { pointer-events: auto !important; }";
    document.head.append(pointer);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1; canvas.height = 1;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      const SENTINEL = "#010203";
      const TRANSPARENT = "rgba(0, 0, 0, 0)";
      const parts = (value) => {
        const match = /^rgba?\(([^)]*)\)$/.exec(value);
        if (!match) return null;
        const tokens = match[1].split(/[\s,/]+/).filter(Boolean);
        if (tokens.length !== 3 && tokens.length !== 4) return null;
        const numbers = tokens.map((token, index) => (index === 3 && token.endsWith("%") ? Number.parseFloat(token) / 100 : Number(token)));
        return numbers.every(Number.isFinite) ? numbers : null;
      };
      /** Computed colour → "rgb(…)"/"rgba(…)"; non-sRGB syntax goes through a canvas pixel. Unreadable → null. */
      const toRgba = (value) => {
        if (typeof value !== "string" || !value.trim()) return null;
        const text = value.trim();
        if (text === "transparent") return TRANSPARENT;
        if (/^rgba?\(/.test(text)) return parts(text) ? text : null;
        ctx.fillStyle = SENTINEL;
        ctx.fillStyle = text;
        if (ctx.fillStyle === SENTINEL) return null; // the canvas did not accept the value
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        return `rgba(${r}, ${g}, ${b}, ${Math.round((a / 255) * 1000) / 1000})`;
      };
      const alphaOf = (rgba) => { const p = rgba === null ? null : parts(rgba); return p ? (p[3] ?? 1) : null; };
      const fade = (rgba, opacity) => {
        const p = parts(rgba);
        if (!p) return null;
        return `rgba(${p[0]}, ${p[1]}, ${p[2]}, ${Math.round((p[3] ?? 1) * opacity * 1000) / 1000})`;
      };
      const opacityOf = (style) => {
        const value = Number.parseFloat(style.opacity);
        return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
      };
      const hasEffects = (el) => {
        for (let node = el; node; node = node.parentElement) {
          const s = getComputedStyle(node);
          if (s.filter !== "none" || s.mixBlendMode !== "normal" || (s.backdropFilter && s.backdropFilter !== "none")) return true;
        }
        return false;
      };
      const PICTURES = new Set(["IMG", "CANVAS", "VIDEO", "PICTURE", "SVG", "IFRAME", "OBJECT", "EMBED"]);
      const isPicture = (node) => PICTURES.has(node.tagName.toUpperCase()) || Boolean(node.closest("svg"));
      /** Background of one style: "image", "color" (any alpha > 0, or unreadable) or null (nothing painted). */
      const backgroundPaint = (s) => {
        if (s.backgroundImage !== "none") return "image";
        const color = toRgba(s.backgroundColor);
        return color === null || alphaOf(color) > 0 ? "color" : null;
      };
      const PSEUDOS = ["::before", "::after"];
      const pseudoRendered = (s) => !(s.content === "none" || s.content === "normal" || s.display === "none");
      /** A rendered ::before/::after of `node` that paints a background (where it paints is checked on screen). */
      const pseudoPaints = (node) => PSEUDOS.some((which) => {
        const s = getComputedStyle(node, which);
        return pseudoRendered(s) && backgroundPaint(s) !== null;
      });
      const paints = (node) => backgroundPaint(getComputedStyle(node)) ?? (pseudoPaints(node) ? "pseudo" : null);
      /** Same rule as boxesIntersect (color-contrast.mjs): width > 0 and height > 0, no tolerance; unreadable → null. */
      const intersects = (a, b) => {
        const finite = (box) => Boolean(box) && [box.left, box.top, box.right, box.bottom].every((v) => typeof v === "number" && Number.isFinite(v));
        if (!finite(a) || !finite(b)) return null;
        return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0;
      };

      /**
       * The opacity chain from `el` up to <html>. While the content below the text is still see-through, every
       * background counts: an image there, or a painting pseudo-element, blocks the item. Once an opaque
       * background is passed the layers under it are hidden (pushed as transparent) until an opacity < 1 makes
       * the group see-through again. `cut` = the innermost opaque background with opacity 1 from there outward:
       * nothing beneath it can show. (LM36d: an ancestor's ::before/::after behind an opaque background is no
       * longer classified here; if it reaches the text it changes the hidden-text capture.)
       */
      const chainOf = (el) => {
        const chain = [];
        const owners = new Set();
        let blocked = null;
        let seeThrough = true;
        let cut = null;
        for (let node = el; node; node = node.parentElement) {
          const s = getComputedStyle(node);
          const opacity = opacityOf(s);
          const color = toRgba(s.backgroundColor);
          const opaque = color !== null && alphaOf(color) >= 1;
          owners.add(node);
          if (seeThrough) {
            if (s.backgroundImage !== "none") blocked ??= node === document.documentElement ? "page-background-image" : "text-over-background-image";
            if (pseudoPaints(node)) blocked ??= "pseudo-element-background";
            // An unreadable value goes in as is: judgeTextContrast reports it as background-unreadable.
            chain.push({ background: color ?? String(s.backgroundColor), opacity });
            if (opaque) seeThrough = false;
          } else {
            chain.push({ background: TRANSPARENT, opacity });
          }
          if (opaque && cut === null) cut = node;
          if (opacity < 1) { seeThrough = true; cut = null; }
        }
        if (seeThrough) blocked ??= "page-background-not-opaque";
        return { chain, owners, cut, blocked };
      };

      /** Line boxes of the element's own text nodes, or its box for form fields. */
      const rectsOf = (el, kind) => {
        if (kind !== "text") {
          const box = el.getBoundingClientRect();
          return box.width > 0 && box.height > 0 ? [box] : [];
        }
        const rects = [];
        for (const node of el.childNodes) {
          if (node.nodeType !== Node.TEXT_NODE || !node.textContent.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          rects.push(...[...range.getClientRects()].filter((box) => box.width > 0 && box.height > 0));
        }
        return rects;
      };
      const pointBlock = (el, x, y, owners, cut) => {
        if (!(x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight)) return "text-point-off-screen";
        const hits = document.elementsFromPoint(x, y);
        const at = hits.indexOf(el);
        if (at < 0) return "not-on-top-at-text-point";
        // Anything painting above the text — a descendant overlay included — covers it.
        for (const node of hits.slice(0, at)) {
          if (isPicture(node) || paints(node)) return "covered-by-other-element";
        }
        for (const node of hits.slice(at + 1)) {
          if (node === cut) break;
          if (owners.has(node)) continue;
          if (isPicture(node)) return "text-over-picture";
          const painted = paints(node);
          if (painted === "image") return "text-over-background-image";
          if (painted === "color") return "overlapping-background";
          if (painted === "pseudo") return "pseudo-element-background";
        }
        return null;
      };
      // Every visible element that paints itself (a picture or a background), collected once (geometry is read
      // per line, after scrolling). ::before/::after have no box to read; the hidden-text capture covers them.
      const candidates = [];
      for (const node of document.body.querySelectorAll("*")) {
        if (!node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
        const own = isPicture(node) ? "picture" : backgroundPaint(getComputedStyle(node));
        if (own) candidates.push({ node, own });
      }
      const KIND_REASON = { picture: "text-over-picture", image: "text-over-background-image", color: "overlapping-background" };
      /** Box overlap between one line box and every painting non-ancestor element; see guarantee 2 above. */
      const overlapBlock = (el, line, owners, cut) => {
        for (const { node, own } of candidates) {
          if (owners.has(node)) continue; // ancestors are in the chain (their pseudo-elements in chainOf)
          const reason = KIND_REASON[own];
          const rect = node.getBoundingClientRect();
          const overlapping = intersects(line, rect);
          if (overlapping === false) continue;
          if (overlapping === null) return reason; // geometry unreadable: cannot tell, never clear
          if (cut === null || el.contains(node) || cut.contains(node)) return reason;
          // Outside the opaque cut: hidden only when painted under the cut at the overlap.
          const left = Math.max(line.left, rect.left);
          const right = Math.min(line.right, rect.right);
          const top = Math.max(line.top, rect.top);
          const bottom = Math.min(line.bottom, rect.bottom);
          const x = (left + right) / 2;
          const y = (top + bottom) / 2;
          if (!(x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight)) return reason;
          const hits = document.elementsFromPoint(x, y);
          const at = hits.indexOf(node);
          const atCut = hits.indexOf(cut);
          if (at >= 0 && atCut >= 0 && at < atCut) return "covered-by-other-element";
          const hidden = at >= 0 && atCut >= 0 && at > atCut;
          if (!hidden) return reason;
        }
        return null;
      };
      /** Box overlap, then three points, on every line box; the first reason found wins. */
      const hitBlock = (el, kind, owners, cut) => {
        // LM41f: "instant" — under html { scroll-behavior: smooth } a plain call animates, the geometry below is read
        // before the target arrived, and an off-screen line came out text-point-off-screen.
        el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
        const count = rectsOf(el, kind).length;
        if (count === 0) return "not-on-top-at-text-point";
        for (let index = 0; index < count; index += 1) {
          let rect = rectsOf(el, kind)[index];
          if (!rect) return "not-on-top-at-text-point";
          const outY = rect.top < 0 || rect.bottom > window.innerHeight;
          const outX = rect.left < 0 || rect.right > window.innerWidth;
          if (outX || outY) {
            window.scrollBy({
              left: outX ? rect.left + rect.width / 2 - window.innerWidth / 2 : 0,
              top: outY ? rect.top + rect.height / 2 - window.innerHeight / 2 : 0,
              behavior: "instant",
            });
            rect = rectsOf(el, kind)[index];
            if (!rect) return "not-on-top-at-text-point";
          }
          const overlap = overlapBlock(el, rect, owners, cut);
          if (overlap) return overlap;
          const inset = Math.min(2, rect.width / 4);
          const y = rect.top + rect.height / 2;
          for (const x of [rect.left + inset, rect.left + rect.width / 2, rect.right - inset]) {
            const reason = pointBlock(el, x, y, owners, cut);
            if (reason) return reason;
          }
        }
        return null;
      };
      const describe = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${typeof el.className === "string" && el.className.trim() ? `.${el.className.trim().split(/\s+/).join(".")}` : ""}`;
      const skipTags = new Set(["SCRIPT", "STYLE", "BR", "OPTION", "TEMPLATE", "NOSCRIPT"]);
      const noTextInputs = new Set(["checkbox", "radio", "range", "color", "file", "hidden", "image"]);

      const items = [];
      const excluded = [];
      for (const base of roots) {
        for (const el of [base, ...base.querySelectorAll("*")]) {
          const tag = el.tagName.toUpperCase();
          if (skipTags.has(tag) || isPicture(el)) continue;
          if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
          const rect = el.getBoundingClientRect();
          if (rect.width <= 1 || rect.height <= 1) continue;
          const style = getComputedStyle(el);
          if (style.clipPath !== "none" || (style.clip && style.clip !== "auto")) continue;
          let kind = null;
          let text = "";
          let color = style.color;
          let placeholderOpacity = 1;
          if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
            if (tag === "INPUT" && noTextInputs.has(el.type)) continue;
            if (tag === "SELECT") { kind = "select"; text = el.selectedOptions[0]?.textContent?.trim() ?? ""; }
            else if (el.value) { kind = "value"; text = el.value; }
            else if (el.placeholder) {
              const placeholder = getComputedStyle(el, "::placeholder");
              kind = "placeholder"; text = el.placeholder; color = placeholder.color;
              placeholderOpacity = opacityOf(placeholder);
            }
          } else {
            text = [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent).join("").trim();
            kind = "text";
          }
          if (!kind || !text) continue;
          const where = describe(el);
          const shown = text.replace(/\s+/g, " ").slice(0, 60);
          // WCAG exempts inactive controls; they are listed, not counted.
          if (el.closest(":disabled, [aria-disabled='true']")) { excluded.push({ where, kind, text: shown, reason: "disabled" }); continue; }
          const rgba = toRgba(color);
          // Only the ::placeholder opacity is applied here; element/ancestor opacity is in the chain (whole groups).
          const fg = rgba === null ? String(color) : placeholderOpacity < 1 ? fade(rgba, placeholderOpacity) ?? String(color) : rgba;
          if (alphaOf(fg) === 0) { excluded.push({ where, kind, text: shown, reason: "transparent-text" }); continue; }
          const { chain, owners, cut, blocked: chainBlocked } = chainOf(el);
          const blocked = chainBlocked ?? (hasEffects(el) ? "filter-or-blend-mode" : null) ?? hitBlock(el, kind, owners, cut);
          const index = items.length;
          el.setAttribute(itemAttr, String(index));
          items.push({ index, where, kind, text: shown, fg, chain, blocked, fontSize: style.fontSize });
        }
      }
      const pageStyle = getComputedStyle(document.documentElement);
      return {
        found: roots.length, items, excluded,
        page: toRgba(pageStyle.backgroundColor) ?? String(pageStyle.backgroundColor),
        body: toRgba(getComputedStyle(document.body).backgroundColor),
      };
    } finally {
      pointer.remove();
    }
  }, { scope, itemAttr: ITEM });
}

// ---- LM36d: hidden-text capture (guarantee 3). Browser-side steps, each a separate page.evaluate. ----

/**
 * Hide only the item's own text; returns { lines } or { error }. The original style attribute of every node it
 * touches is saved on window first, so restoreText can put it back even if this step stops half-way. Also leaves
 * window.__lm36dLines (line boxes: own text nodes, or the content box inside border and padding of a form field;
 * null for a form field whose screen box is not its CSS box) for lineClip; defined here, not passed as a string,
 * so no eval is needed under a page CSP.
 */
async function hideItemText(page, index, kind) {
  return page.evaluate(({ itemAttr, hideAttr, styleId, index: at, kind: itemKind }) => {
    // 검수 F2: the content box of a form field is the screen box minus its CSS border and padding, which is only
    // right when the field and its ancestors are not scaled, rotated, skewed or zoomed (pure translation is fine).
    // Otherwise → null (the caller reports background-capture-failed, never a pass).
    const translationOnly = (value) => {
      if (value === "none") return true;
      const match = /^matrix\(([^)]*)\)$/.exec(value);
      if (!match) return false; // matrix3d or unreadable
      const [a, b, c, d] = match[1].split(",").map(Number);
      return a === 1 && b === 0 && c === 0 && d === 1;
    };
    const plainGeometry = (el) => {
      for (let node = el; node; node = node.parentElement) {
        const s = getComputedStyle(node);
        if (!translationOnly(s.transform)) return false;
        if ((s.rotate && s.rotate !== "none") || (s.scale && s.scale !== "none")) return false;
        if (s.zoom && s.zoom !== "1" && s.zoom !== "normal") return false;
      }
      const box = el.getBoundingClientRect();
      return Math.abs(box.width - el.offsetWidth) <= 1 && Math.abs(box.height - el.offsetHeight) <= 1;
    };
    const linesOf = (el, kind) => {
      if (kind !== "text") {
        if (!plainGeometry(el)) return null;
        const box = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        const n = (value) => { const v = Number.parseFloat(value); return Number.isFinite(v) ? v : 0; };
        const left = box.left + n(s.borderLeftWidth) + n(s.paddingLeft);
        const top = box.top + n(s.borderTopWidth) + n(s.paddingTop);
        const right = box.right - n(s.borderRightWidth) - n(s.paddingRight);
        const bottom = box.bottom - n(s.borderBottomWidth) - n(s.paddingBottom);
        return right > left && bottom > top ? [{ left, top, right, bottom }] : [];
      }
      const rects = [];
      for (const node of el.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE || !node.textContent.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        rects.push(...[...range.getClientRects()].filter((box) => box.width > 0 && box.height > 0));
      }
      return rects;
    };
    window.__lm36dLines = linesOf;
    const el = document.querySelector(`[${itemAttr}="${at}"]`);
    if (!el) return { error: "item element not found" };
    if (linesOf(el, itemKind) === null) return { error: "form field is scaled, rotated, skewed or zoomed" };
    // Inherited text-paint properties: pinned on descendants so that hiding the element's text does not hide theirs.
    const INHERITED = ["color", "-webkit-text-fill-color", "-webkit-text-stroke-color", "text-shadow", "text-emphasis-color", "caret-color"];
    // 검수 F1: the element's own paints that are not text but may follow its colour (currentColor borders,
    // outline, shadows, background, column rule, accent): pinned to their computed values so that only the text
    // disappears. A value that still names currentColor (it cannot be pinned) → no capture.
    const OWN_PAINTS = [
      "background-color", "background-image", "border-top-color", "border-right-color", "border-bottom-color",
      "border-left-color", "border-image-source", "outline-color", "box-shadow", "column-rule-color", "accent-color",
    ];
    const ownStyle = getComputedStyle(el);
    const ownPaints = OWN_PAINTS.map((name) => [name, ownStyle.getPropertyValue(name)]);
    if (ownPaints.some(([, value]) => /currentcolor/i.test(value))) return { error: "a non-text paint follows currentColor and cannot be kept" };
    const descendants = [...el.querySelectorAll("*")].map((node) => {
      const s = getComputedStyle(node);
      return { node, values: INHERITED.map((name) => [name, s.getPropertyValue(name)]) };
    });
    const pseudoRules = ["::before", "::after"].map((which) => {
      const s = getComputedStyle(el, which);
      const body = INHERITED.map((name) => `${name}: ${s.getPropertyValue(name)} !important;`).join(" ");
      return `[${hideAttr}]${which} { ${body} }`;
    });
    window.__lm36dSaved = [el, ...descendants.map(({ node }) => node)].map((node) => ({ node, style: node.getAttribute("style") }));
    const sheet = document.createElement("style");
    sheet.id = styleId;
    sheet.textContent = [
      `[${hideAttr}][${hideAttr}]::placeholder { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; }`,
      ...pseudoRules,
    ].join("\n");
    document.head.append(sheet);
    el.setAttribute(hideAttr, "");
    // transition first, so the colour change below is not animated.
    el.style.setProperty("transition", "none", "important");
    for (const { node } of descendants) node.style.setProperty("transition", "none", "important");
    for (const [name, value] of ownPaints) if (value) el.style.setProperty(name, value, "important");
    for (const [name, value] of [
      ["color", "transparent"], ["-webkit-text-fill-color", "transparent"], ["-webkit-text-stroke-color", "transparent"],
      ["text-decoration-color", "transparent"], ["text-emphasis-color", "transparent"], ["caret-color", "transparent"], ["text-shadow", "none"],
    ]) el.style.setProperty(name, value, "important");
    for (const { node, values } of descendants) {
      for (const [name, value] of values) if (value) node.style.setProperty(name, value, "important");
    }
    // Check that the text really is hidden and that no descendant's text changed.
    const clear = (value) => value === "rgba(0, 0, 0, 0)" || value === "transparent";
    const own = getComputedStyle(el, itemKind === "placeholder" ? "::placeholder" : null);
    if (!clear(own.color) || !clear(own.webkitTextFillColor) || own.textShadow !== "none") return { error: "text could not be hidden" };
    const after = getComputedStyle(el);
    if (ownPaints.some(([name, value]) => after.getPropertyValue(name) !== value)) return { error: "a non-text paint of the element changed" };
    for (const { node, values } of descendants) {
      const s = getComputedStyle(node);
      if (values.some(([name, value]) => s.getPropertyValue(name) !== value)) return { error: "a descendant's text colour changed" };
    }
    // LM41f: "instant" — the app sets html { scroll-behavior: smooth } (globals.css), so a plain scrollIntoView
    // animated and the clip below was cut from a line box that was still moving.
    el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    return { lines: linesOf(el, itemKind).length };
  }, { itemAttr: ITEM, hideAttr: HIDE, styleId: HIDE_STYLE_ID, index, kind });
}

/**
 * Scroll line `line` on screen (instantly, LM41f) and return { clip, placed } — the device-pixel-covering clip
 * { x, y, width, height } and the line box and scroll position it was cut from — or { error }.
 */
async function lineClip(page, index, kind, line) {
  return page.evaluate(({ itemAttr, index: at, kind: itemKind, line: which }) => {
    const linesOf = window.__lm36dLines;
    if (typeof linesOf !== "function") return { error: "text was not hidden first" };
    const el = document.querySelector(`[${itemAttr}="${at}"]`);
    if (!el) return { error: "item element not found" };
    const boxes = () => linesOf(el, itemKind) ?? [];
    let rect = boxes()[which];
    if (!rect) return { error: "line box not found" };
    const outY = rect.top < 0 || rect.bottom > window.innerHeight;
    const outX = rect.left < 0 || rect.right > window.innerWidth;
    if (outX || outY) {
      window.scrollBy({
        left: outX ? (rect.left + rect.right) / 2 - window.innerWidth / 2 : 0,
        top: outY ? (rect.top + rect.bottom) / 2 - window.innerHeight / 2 : 0,
        behavior: "instant",
      });
      rect = boxes()[which];
      if (!rect) return { error: "line box not found" };
    }
    if (rect.left < 0 || rect.top < 0 || rect.right > window.innerWidth || rect.bottom > window.innerHeight) return { error: "line box off screen" };
    // Every pixel the line box touches, partly covered edge pixels included (nothing grown, nothing dropped).
    const x = Math.floor(rect.left);
    const y = Math.floor(rect.top);
    const placed = { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, scrollX: window.scrollX, scrollY: window.scrollY };
    return { clip: { x, y, width: Math.ceil(rect.right) - x, height: Math.ceil(rect.bottom) - y }, placed };
  }, { itemAttr: ITEM, index, kind, line });
}

/**
 * LM41f: after the capture, the same line box and scroll position again, compared exactly with `placed` (from
 * lineClip). Returns null when nothing moved, otherwise the error text (the caller reports background-capture-failed:
 * the pixels may belong to another place on the page, so they never decide a pass or a not-uniform).
 */
async function lineMovedDuringCapture(page, index, kind, line, placed) {
  return page.evaluate(({ itemAttr, index: at, kind: itemKind, line: which, placed: before }) => {
    const linesOf = window.__lm36dLines;
    const el = document.querySelector(`[${itemAttr}="${at}"]`);
    const rect = typeof linesOf === "function" && el ? (linesOf(el, itemKind) ?? [])[which] : undefined;
    if (!rect) return "line box not found after capture";
    const now = { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, scrollX: window.scrollX, scrollY: window.scrollY };
    const moved = Object.keys(before).filter((name) => now[name] !== before[name]);
    return moved.length > 0 ? `line box moved during capture (${moved.join(", ")})` : null;
  }, { itemAttr: ITEM, index, kind, line, placed });
}

/**
 * Put back every style attribute byte-for-byte and remove the helper sheet; returns how many nodes were restored.
 * Every node is attempted even when one fails; then it throws "restore failed for N of M nodes" (checkRegion
 * records capture-restore-failed and stops: later items would be measured on a changed page).
 */
async function restoreText(page) {
  const result = await page.evaluate(({ hideAttr, styleId }) => {
    const saved = Array.isArray(window.__lm36dSaved) ? window.__lm36dSaved : [];
    const broken = new Set();
    const each = (step) => saved.forEach((entry, at) => { try { step(entry); } catch { broken.add(at); } });
    // Colours back first with transitions still off (so no colour transition starts), then the exact attributes.
    each(({ node, style }) => node.setAttribute("style", `${style ?? ""};transition:none !important`));
    for (const node of document.querySelectorAll(`[${hideAttr}]`)) node.removeAttribute(hideAttr);
    document.getElementById(styleId)?.remove();
    each(({ node }) => void getComputedStyle(node).color); // style flush
    each(({ node, style }) => {
      if (style === null) node.removeAttribute("style");
      else node.setAttribute("style", style);
    });
    const failed = broken.size;
    delete window.__lm36dSaved;
    delete window.__lm36dLines;
    return { restored: saved.length - failed, failed, total: saved.length };
  }, { hideAttr: HIDE, styleId: HIDE_STYLE_ID });
  if (result.failed > 0) throw new Error(`restore failed for ${result.failed} of ${result.total} nodes`);
  return result.restored;
}

/** Default screen capture for captureUniformity: the viewport clip, every device pixel, no caret or animation. */
export const screenClip = (page) => (clip) => page.screenshot({ clip, animations: "disabled", caret: "hide", scale: "device", timeout: 10_000 });

/**
 * LM36d guarantee 3 for one item: { uniform, lines, pixels, mismatched, maxDifference, firstMismatch, background,
 * error }. uniform true = every pixel of every line box within CHANNEL_TOLERANCE of `expected`; false = at least
 * one pixel differs; null = could not tell (error says why). Never throws for a capture or decode problem; a
 * failed restore throws (the page is no longer the one that was measured).
 */
export async function captureUniformity(page, { index, kind, expected, grab = screenClip(page) }) {
  const result = { uniform: null, lines: 0, pixels: 0, mismatched: 0, maxDifference: 0, firstMismatch: null, background: expected ?? null, error: null };
  try {
    const prepared = await hideItemText(page, index, kind);
    if (prepared.error) { result.error = prepared.error; return result; }
    if (!(prepared.lines > 0)) { result.error = "no line box"; return result; }
    for (let line = 0; line < prepared.lines; line += 1) {
      const at = await lineClip(page, index, kind, line);
      if (at.error) { result.error = at.error; return result; }
      const bytes = await grab(at.clip);
      const moved = await lineMovedDuringCapture(page, index, kind, line, at.placed);
      if (moved) { result.error = moved; return result; }
      const image = decodePng(bytes);
      const check = backgroundUniformity(image, expected);
      if (!check) { result.error = "capture or computed background not usable"; return result; }
      result.lines += 1;
      result.pixels += check.pixels;
      result.mismatched += check.mismatched;
      result.maxDifference = Math.max(result.maxDifference, check.maxDifference);
      if (check.firstMismatch && !result.firstMismatch) {
        const scale = image.width / at.clip.width;
        result.firstMismatch = { line, x: at.clip.x + check.firstMismatch.x / scale, y: at.clip.y + check.firstMismatch.y / scale, rgba: check.firstMismatch.rgba };
      }
      // One differing pixel decides it; the remaining lines need not be captured.
      if (!check.uniform) { result.uniform = false; return result; }
    }
    result.uniform = true;
    return result;
  } catch (error) {
    result.uniform = null;
    result.error = shortError(error);
    return result;
  } finally {
    await restoreText(page);
  }
}

/** Default capture for checkRegion: element screenshot attached to the test, returns the file name. */
export const attachCapture = (testInfo) => async (locator, name) => {
  const path = testInfo.outputPath(`${name}.png`);
  await locator.screenshot({ path, animations: "disabled", timeout: 10_000 });
  await testInfo.attach(name, { path, contentType: "image/png" });
  return basename(path);
};

/**
 * Judge one region in one view. `sink` = { regions: {}, unmeasurable: [] }: the region report and every
 * unmeasurable entry go in before any attachment capture; `capture(locator, name)` returns a file name or throws.
 * `grab(clip)` returns PNG bytes of a viewport clip (default screenClip) for the hidden-text check.
 * Capture status per entry: "pending" (stopped before capture), "ok", "failed" (with the error) or "skipped"
 * (no region to capture). A sampling or restore failure is recorded and rethrown.
 */
export async function checkRegion(page, { view, id, region = REGIONS[id], sink, capture, grab = screenClip(page) }) {
  if (!region) throw new Error(`unknown region ${id}`);
  const entry = (fields) => ({
    view: view.name, region: id, regionLabel: region.label, where: "", kind: "", text: "", fg: null, chain: [], error: null,
    capture: null, captureStatus: "pending", captureError: null,
    regionCapture: null, regionCaptureStatus: "pending", regionCaptureError: null,
    ...fields, reasonKo: reasonKo(fields.reason),
  });
  const regionReport = (fields) => ({
    verdict: VERDICT.UNMEASURABLE, found: null, pass: 0, fail: 0, unmeasurable: 0, excluded: [], partRendered: null,
    samplingError: null, regionCapture: null, regionCaptureError: null, items: [], ...fields,
  });
  const clearItems = () => page.evaluate((attr) => { for (const el of document.querySelectorAll(`[${attr}]`)) el.removeAttribute(attr); }, ITEM).catch(() => {});
  const stop = async (reason, error) => {
    const failed = entry({ where: region.scope, kind: "region", reason, error: shortError(error), captureStatus: "skipped", regionCaptureStatus: "skipped" });
    sink.unmeasurable.push(failed);
    sink.regions[id] = regionReport({ unmeasurable: 1, samplingError: failed.error });
    await clearItems();
    throw error;
  };

  let sample;
  try {
    sample = await sampleRegion(page, region.scope);
  } catch (error) {
    return stop("sampling-failed", error);
  }

  const seen = new Map();
  const items = [];
  try {
    for (const item of sample.items) {
      let judged = judgeTextContrast({ fg: item.fg, chain: item.chain, blocked: item.blocked });
      let background = null;
      let uniformity = null;
      if (judged.verdict !== VERDICT.UNMEASURABLE) {
        // The background the verdict was computed on; the screen must agree with it (guarantee 3).
        background = paintTextOnChain(item.fg, item.chain)?.background ?? null;
        uniformity = await captureUniformity(page, { index: item.index, kind: item.kind, expected: background, grab });
        judged = applyBackgroundCheck(judged, uniformity);
      }
      const base = `${item.where}|${item.kind}|${item.text}`;
      const occurrence = seen.get(base) ?? 0;
      seen.set(base, occurrence + 1);
      items.push({ ...item, ...judged, background, uniformity, key: `${base}#${occurrence}` });
    }
  } catch (error) {
    return stop("capture-restore-failed", error);
  }
  const summary = regionContrastSummary(items) ?? { verdict: VERDICT.UNMEASURABLE, pass: 0, fail: 0, unmeasurable: items.length };

  const itemEntries = items.filter(({ verdict }) => verdict === VERDICT.UNMEASURABLE).map((item) => ({
    index: item.index,
    entry: entry({
      where: item.where, kind: item.kind, text: item.text, reason: item.reason, fg: item.fg, chain: item.chain,
      error: item.uniformity?.error ?? null, background: item.background, uniformity: item.uniformity,
    }),
  }));
  // Region-level entries are shown by the region capture itself.
  const regionEntries = [];
  const regionLevel = (where, kind, reason, error = null) => regionEntries.push(entry({ where, kind, reason, error }));
  if (sample.found === 0) regionLevel(region.scope, "region", "region-not-found");
  else if (items.length === 0) regionLevel(region.scope, "region", "no-text-in-region");
  let partRendered = null;
  if (region.part && sample.found > 0) {
    const where = `${region.scope} ${region.part.selector} (${region.part.label})`;
    try {
      partRendered = (await page.locator(`${region.scope} ${region.part.selector}`).count()) > 0;
      if (!partRendered) regionLevel(where, "part", "part-not-rendered");
    } catch (error) {
      regionLevel(where, "part", "part-check-failed", shortError(error));
    }
  }
  const report = regionReport({
    // A region whose named part is missing (or could not be checked) is not a pass either.
    verdict: summary.verdict === VERDICT.PASS && partRendered !== true && region.part ? VERDICT.UNMEASURABLE
      : sample.found === 0 ? VERDICT.UNMEASURABLE : summary.verdict,
    found: sample.found, pass: summary.pass, fail: summary.fail, unmeasurable: summary.unmeasurable,
    excluded: sample.excluded, partRendered,
    items: items.map(({ key, kind, text, fg, chain, verdict, ratio, reason, fontSize, background, uniformity }) => (
      { key, kind, text, fg, chain, verdict, ratio, reason, fontSize, background, uniformity })),
  });
  const entries = [...itemEntries.map(({ entry: e }) => e), ...regionEntries];
  // Recorded before any attachment capture: a capture that fails or never happens cannot drop them.
  sink.regions[id] = report;
  sink.unmeasurable.push(...entries);

  try {
    if (sample.found === 0) {
      for (const e of entries) Object.assign(e, { captureStatus: "skipped", regionCaptureStatus: "skipped" });
    } else {
      let regionResult;
      try {
        const name = await capture(page.locator(region.scope).first(), `${view.name}-${id}`);
        regionResult = { regionCapture: name, regionCaptureStatus: "ok", regionCaptureError: null };
        report.regionCapture = name;
      } catch (error) {
        regionResult = { regionCapture: null, regionCaptureStatus: "failed", regionCaptureError: shortError(error) };
        report.regionCaptureError = regionResult.regionCaptureError;
      }
      for (const e of entries) Object.assign(e, regionResult);
      for (const e of regionEntries) {
        Object.assign(e, { capture: regionResult.regionCapture, captureStatus: regionResult.regionCaptureStatus, captureError: regionResult.regionCaptureError });
      }
      for (const { index, entry: e } of itemEntries) {
        try {
          e.capture = await capture(page.locator(`[${ITEM}="${index}"]`), `${view.name}-${id}-unmeasurable-${index}`);
          e.captureStatus = "ok";
        } catch (error) {
          Object.assign(e, { capture: null, captureStatus: "failed", captureError: shortError(error) });
        }
      }
    }
  } finally {
    await clearItems();
  }
  return { report, shell: { page: sample.page, body: sample.body }, entries };
}

const cell = (value) => String(value ?? "").replace(/[|`\n\r]/g, " ");
const captureCell = (status, name, error) => (status === "ok" ? cell(name)
  : status === "failed" ? `캡처 실패: ${cell(error)}`
    : status === "skipped" ? "캡처 안 함(영역 없음·수집 실패)"
      : "캡처 전에 중단됨");

/** 대표 확인 목록 (Korean markdown). A missing capture is shown as missing, never as a file. */
export const markdownList = (entries) => [
  "# LM36b 측정 불가 목록(대표 확인용)",
  "",
  `기준: 글자·배경 ${AA_BODY_TEXT}:1. 아래 항목은 배경색을 계산할 수 없어 통과로 세지 않았습니다. 캡처를 눈으로 확인해 주세요.`,
  "그림·다른 요소 배경이 글자 줄과 일부라도(1px 이하 포함) 겹치면 측정 불가입니다.",
  `대비를 계산한 글자도 그 글자만 숨기고 글자 줄을 화면으로 찍어, 한 픽셀이라도 계산한 배경색과 채널당 ${CHANNEL_TOLERANCE} 넘게 다르면 측정 불가입니다(장식·겹침의 위치는 계산하지 않음).`,
  "캡처 칸이 '캡처 실패'·'캡처 안 함'·'캡처 전에 중단됨'이면 그 캡처 파일은 없습니다.",
  "",
  `항목 수: ${entries.length}`,
  "",
  ...(entries.length ? [
    "| 화면 | 영역 | 요소 | 글자 | 이유 | 캡처 | 영역 캡처 |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...entries.map((e) => `| ${cell(e.view)} | ${cell(e.regionLabel)} | \`${cell(e.where)}\` | ${cell(e.text)} | ${cell(e.reasonKo)}${e.error ? ` (${cell(e.error)})` : ""} | ${captureCell(e.captureStatus, e.capture, e.captureError)} | ${captureCell(e.regionCaptureStatus, e.regionCapture, e.regionCaptureError)} |`),
  ] : ["측정 불가 항목이 없습니다."]),
  "",
].join("\n");

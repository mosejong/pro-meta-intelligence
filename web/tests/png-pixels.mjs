import { inflateSync } from "node:zlib";

// LM36d: decode the PNG that Playwright's page.screenshot returns into RGBA bytes, for backgroundUniformity in
// color-contrast.mjs. Node only (node:zlib); no new dependency. Contract, asserted in dark-contrast.test.mjs:
//   decodePng(bytes)  bytes = a Buffer / Uint8Array holding one PNG: 8-bit truecolour (colour type 2) or
//                     truecolour with alpha (6), not interlaced, every chunk CRC correct, IHDR first, at least one
//                     IDAT, an IEND, at most MAX_PNG_PIXELS pixels. → { width, height, data } with data a new
//                     Uint8Array of width·height·4 RGBA bytes (alpha 255 for colour type 2). Filters 0–4 (none,
//                     sub, up, average, Paeth) are undone. Anything else throws (TypeError for a non-byte input,
//                     Error naming the problem otherwise); it never returns a partial image. Colour-space chunks
//                     (sRGB, gAMA, iCCP, …) are ignored: the bytes are taken as they are stored.
//   crc32(bytes)      the PNG / zlib CRC-32 of a Uint8Array, as an unsigned 32-bit number.

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
/** 4096 × 4096: far above any line-box capture; guards the allocation and the inflate size. */
export const MAX_PNG_PIXELS = 4096 * 4096;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const fail = (message) => { throw new Error(`decodePng: ${message}`); };

/** PNG bytes → { width, height, data: RGBA Uint8Array }; see the contract above. */
export function decodePng(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError("decodePng: input must be a Buffer or Uint8Array");
  if (bytes.length < SIGNATURE.length || SIGNATURE.some((value, index) => bytes[index] !== value)) fail("not a PNG (bad signature)");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = SIGNATURE.length;
  let header = null;
  const idat = [];
  let ended = false;
  while (offset < bytes.length) {
    if (offset + 12 > bytes.length) fail("truncated chunk header");
    const length = view.getUint32(offset);
    const end = offset + 12 + length;
    if (end > bytes.length) fail("truncated chunk");
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (crc32(bytes.subarray(offset + 4, offset + 8 + length)) !== view.getUint32(offset + 8 + length)) fail(`bad CRC in ${type}`);
    if (header === null && type !== "IHDR") fail("IHDR is not the first chunk");
    if (type === "IHDR") {
      if (header !== null) fail("second IHDR");
      if (length !== 13) fail("IHDR length");
      const chunk = new DataView(data.buffer, data.byteOffset, data.byteLength);
      header = {
        width: chunk.getUint32(0), height: chunk.getUint32(4), bitDepth: data[8], colorType: data[9],
        compression: data[10], filter: data[11], interlace: data[12],
      };
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      ended = true;
      break;
    }
    offset = end;
  }
  if (!ended) fail("missing IEND");
  if (idat.length === 0) fail("missing IDAT");
  const { width, height, bitDepth, colorType, compression, filter, interlace } = header;
  if (width < 1 || height < 1) fail("empty image");
  if (width * height > MAX_PNG_PIXELS) fail("image too large");
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) fail(`unsupported format (bit depth ${bitDepth}, colour type ${colorType})`);
  if (compression !== 0 || filter !== 0 || interlace !== 0) fail("unsupported compression, filter method or interlace");
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const expected = height * (stride + 1);
  let raw;
  try {
    raw = inflateSync(Buffer.concat(idat), { maxOutputLength: expected + 1 });
  } catch (error) {
    fail(`bad image data (${String(error?.message ?? error).split("\n")[0]})`);
  }
  if (raw.length !== expected) fail("image data size does not match IHDR");
  const out = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  let current = new Uint8Array(stride);
  for (let y = 0; y < height; y += 1) {
    const start = y * (stride + 1);
    const type = raw[start];
    if (type > 4) fail(`unknown filter ${type} in row ${y}`);
    for (let i = 0; i < stride; i += 1) {
      const x = raw[start + 1 + i];
      const left = i >= bpp ? current[i - bpp] : 0;
      const up = previous[i];
      const upLeft = i >= bpp ? previous[i - bpp] : 0;
      let predictor = 0;
      if (type === 1) predictor = left;
      else if (type === 2) predictor = up;
      else if (type === 3) predictor = (left + up) >> 1;
      else if (type === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        predictor = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      }
      current[i] = (x + predictor) & 0xff;
    }
    for (let px = 0; px < width; px += 1) {
      const o = (y * width + px) * 4;
      const s = px * bpp;
      out[o] = current[s];
      out[o + 1] = current[s + 1];
      out[o + 2] = current[s + 2];
      out[o + 3] = bpp === 4 ? current[s + 3] : 255;
    }
    [previous, current] = [current, previous];
  }
  return { width, height, data: out };
}

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("../", import.meta.url);
const brandRoot = new URL("../docs/brand/banpix_v2/", root);
const pages = ["static-site/index.html", ...readdirSync(new URL("static-site/", root), { withFileTypes: true })
  .filter((d) => d.isDirectory()).map((d) => `static-site/${d.name}/index.html`)]
  .filter((p) => existsSync(new URL(p, root)));

// LM25: favicons are the approved Banpix copies (docs/brand/banpix_v2/), published by prepare-public.ts.
const brandAssets = { "favicon.ico": "favicon.ico", "icon-192.png": "favicon_192.png", "icon-512.png": "favicon_512.png", "apple-touch-icon.png": "favicon_180.png" };

test("every page links the favicon, touch icon, manifest and theme color", () => {
  assert.ok(pages.length >= 7);
  for (const page of pages) {
    const html = readFileSync(new URL(page, root), "utf8");
    for (const tag of ['rel="icon" href="/favicon.ico"', 'rel="apple-touch-icon" href="/apple-touch-icon.png"', 'rel="manifest" href="/manifest.webmanifest"', 'name="theme-color" content="#111214"']) {
      assert.ok(html.includes(tag), `${page} has ${tag}`);
    }
    assert.ok(!html.includes("icon.svg"), `${page} no longer links the temporary SVG icon`);
  }
});

test("the manifest is valid and its icons are published from the approved brand copies", () => {
  const manifest = JSON.parse(readFileSync(new URL("public/manifest.webmanifest", root), "utf8"));
  assert.equal(manifest.start_url, "/pro-meta-intelligence/");
  assert.equal(manifest.display, "standalone");
  assert.ok(manifest.icons.length >= 2);
  const published = readFileSync(new URL("prepare-public.ts", root), "utf8");
  assert.ok(published.includes('"manifest.webmanifest"'), "manifest is in the publish allowlist");
  assert.ok(!published.includes('"icon.svg"'), "the temporary SVG icon is not published");
  assert.ok(!published.includes('"og.png"'), "the old share card with the retired name is not published");
  assert.ok(existsSync(new URL("public/og.png", root)), "the repository copy of og.png is kept (not deleted)");
  for (const file of ["apple-touch-icon.png", "favicon.ico", ...manifest.icons.map((i) => i.src)]) {
    const source = brandAssets[file];
    assert.ok(source, `${file} comes from the approved brand copies`);
    assert.ok(existsSync(new URL(source, brandRoot)), `docs/brand/banpix_v2/${source} exists`);
    assert.ok(published.includes(`"${file}": "${source}"`), `${file} is mapped to ${source} in prepare-public.ts`);
  }
  // The approved 512px file keeps a 6% margin, short of the maskable safe zone, so it is not declared maskable.
  assert.ok(manifest.icons.every((icon) => icon.purpose !== "maskable"));
});

test("approved brand files are real PNG/ICO images", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const [published, source] of Object.entries(brandAssets)) {
    const bytes = readFileSync(new URL(source, brandRoot));
    if (published.endsWith(".ico")) assert.deepEqual([...bytes.subarray(0, 4)], [0, 0, 1, 0], source);
    else {
      assert.deepEqual(bytes.subarray(0, 8), png, source);
      const size = Number(published.match(/(\d+)/)?.[1] ?? 180);
      assert.equal(bytes.readUInt32BE(16), size, `${source} width`);
      assert.equal(bytes.readUInt32BE(20), size, `${source} height`);
    }
  }
});

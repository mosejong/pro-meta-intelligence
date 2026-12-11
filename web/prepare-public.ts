import { copyFileSync, existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = dirname(fileURLToPath(import.meta.url));
const sourceRoot = resolve(webRoot, "public");
const stagingRoot = resolve(webRoot, ".site-public");
const publishedFiles = [
  "meta-radar-hero-v2.png",
  // LM25: og.png (old share card with the retired name, not referenced by any page) is no longer published.
  "manifest.webmanifest",
  "briefs/worlds-strategy-brief.pdf",
  "feed/current.json",
  "feed/collection-status.json",
  "feed/history-status.json",
  "feed/decision-outcomes.json",
  "feed/ai-validation.json",
  "feed/schedule.json",
  "feed/schedule-changes.json",
  "feed/current-creator.json",
  "feed/index.json",
  // Derived per-player season aggregate only (no raw rows); loaded on demand by the draft studio.
  "history/player-season-2026.json",
  "history/season-player-cards.json",
  // Reviewed immutable aggregate retained for saved-practice restoration (never raw archives).
  "history/catalogs/b0f5e81bc19120632147dec7913ffd2c772aa17e63590e8b5570392a4e04c304.json",
  "history/catalogs/f2c8e725b267ad9fb0ff1ca5770888008c07b341c8cb2a17e53703d3ee5a8621.json",
];

// LM25: approved Banpix slot mark and favicons. The approved copies in docs/brand/banpix_v2/ are the only
// source (no redrawn or regenerated artwork); each build publishes them under the names the pages and the
// manifest link to. A missing source stops the build instead of shipping a site without its icons.
export const brandAssetRoot = resolve(webRoot, "..", "docs", "brand", "banpix_v2");
export const brandAssets: Readonly<Record<string, string>> = {
  "favicon.ico": "favicon.ico", // 16·32·48
  "icon-192.png": "favicon_192.png", // manifest icon and the header mark (BRAND_MARK_FILE)
  "icon-512.png": "favicon_512.png",
  "apple-touch-icon.png": "favicon_180.png",
};

export function preparePublishedAssets() {
  // Never reuse the staging directory itself: old packaging bundles or other files there
  // are not publication inputs. Each build receives only this explicit allowlist.
  mkdirSync(stagingRoot, { recursive: true });
  const targetRoot = mkdtempSync(resolve(stagingRoot, "build-"));
  for (const relativePath of publishedFiles) {
    const source = resolve(sourceRoot, relativePath);
    if (!existsSync(source)) continue;
    const target = resolve(targetRoot, relativePath);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(source, target);
  }
  for (const [publishedName, sourceName] of Object.entries(brandAssets)) {
    const source = resolve(brandAssetRoot, sourceName);
    if (!existsSync(source)) throw new Error(`LM25 brand asset is missing: docs/brand/banpix_v2/${sourceName}`);
    copyFileSync(source, resolve(targetRoot, publishedName));
  }
  return targetRoot;
}

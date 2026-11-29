import { getAssetUrlsByImport } from "@tldraw/assets/imports";

/**
 * Every tldraw asset (fonts, icons, translations, embed icons) as a bundled data URL (esbuild plugin in
 * esbuild.config.mjs), passed to <Tldraw assetUrls>, so nothing is fetched from tldraw's CDN (C-15).
 */
export const TLDRAW_ASSET_URLS = getAssetUrlsByImport();

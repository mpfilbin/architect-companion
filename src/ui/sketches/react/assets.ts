import { getAssetUrlsByImport } from "@tldraw/assets/imports";
import { splitSpriteIcons } from "./sprite-icons";

/**
 * Every tldraw asset (fonts, icons, translations, embed icons) as a bundled data URL (esbuild plugin in
 * esbuild.config.mjs), passed to <Tldraw assetUrls>, so nothing is fetched from tldraw's CDN (C-15).
 * Icons are split out of tldraw's sprite so each works in an unquoted CSS url() (see sprite-icons.ts).
 */
const urls = getAssetUrlsByImport();
export const TLDRAW_ASSET_URLS = { ...urls, icons: splitSpriteIcons(urls.icons) };

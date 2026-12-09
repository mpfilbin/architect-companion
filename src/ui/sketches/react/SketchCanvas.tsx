import {
  AssetRecordType,
  EmbedShapeUtil,
  Tldraw,
  atom,
  defaultHandleExternalTldrawContent,
  getHashForString,
  getSnapshot,
  inlineBase64AssetStore,
  loadSnapshot,
  toRichText,
  type Editor,
  type TLAssetStore,
  type TLComponents,
  type TLBookmarkAsset,
  type TLEditorSnapshot,
  type TLUiOverrides,
  type TLUser,
  type TLUserStore,
} from "tldraw";
import { sanitizeSketchRecord } from "../../../domain/sketches";
import { applySnapshot as applyToStore, resolveInlineAsset } from "../apply-snapshot";
import { TLDRAW_ASSET_URLS } from "./assets";
import { LayersPanel, LayersProvider, SketchContextMenu } from "./Layers";
import { controllerFor, layerVisibility } from "./layer-controller";
import { SketchMainMenu, SketchMenuProvider, type SketchMenuActions } from "./SketchMenu";
import { StencilsPanel, StencilsProvider, StencilsToolbar, type MountStencilPanel } from "./Stencils";

export type ColorScheme = "light" | "dark";

export interface SketchCanvasProps {
  snapshot: unknown | null;
  /**
   * Applied to tldraw's user preferences, which are one global, persisted setting shared by every open
   * editor. Left out for the hidden PDF export so it cannot switch the user's open sketches.
   */
  colorScheme?: ColorScheme;
  /** The user's tldraw license key. Empty or missing leaves tldraw to its own default. */
  licenseKey?: string;
  onReady(editor: Editor): void;
  onChange(snapshot: TLEditorSnapshot): void;
  onLoadError(): void;
  /** Called when the selection becomes empty or non-empty. */
  onSelectionChange?(hasSelection: boolean): void;
  /** Given, the editor has a Stencils button that opens a panel filled by this. Read when the editor mounts. */
  mountStencilPanel?: MountStencilPanel;
  /** Given, tldraw's menu has Export and Delete entries that call these. Read when the editor mounts. */
  menu?: SketchMenuActions;
  /** The editor you draw in: it has the Layers button and panel, and keeps shapes in their layers' order. Read when the editor mounts. */
  layers?: boolean;
}

/**
 * Network lockdown (C-15). No embed definitions: an embed shape then renders as a link-only bookmark card,
 * never an iframe (tldraw EmbedShapeUtil.component). This is the non-deprecated form of `embeds={[]}`.
 */
const SHAPE_UTILS = [EmbedShapeUtil.configure({ embedDefinitions: [] })];

/** Assets are stored inline, as tldraw's default store does, and only data: URLs are ever resolved. */
const INLINE_ASSETS: TLAssetStore = {
  upload: inlineBase64AssetStore.upload,
  resolve: (asset) => resolveInlineAsset(asset),
};

/**
 * No attribution: with a current user, tldraw writes a `user` record into the document as soon as the editor
 * mounts, so merely opening a sketch would rewrite (and upgrade) its file.
 */
const NO_USERS: TLUserStore = { currentUser: atom<TLUser | null>("ac-no-user", null) };

/**
 * A link on a shape opens at once only for these protocols; anything else valid (obsidian:, vscode:, claude:, …)
 * goes through tldraw's confirmation. tldraw's own default trusts a long list of app links, which a crafted
 * file could use to launch one on a single click.
 */
export const TRUSTED_LINK_PROTOCOLS: readonly string[] = ["http:", "https:", "mailto:"];
const TLDRAW_OPTIONS = { trustedLinkProtocols: TRUSTED_LINK_PROTOCOLS };

/** No "Insert embed…" (cmd+i / ctrl+i, main menu): embeds are off. */
const OVERRIDES: TLUiOverrides = {
  actions(_editor, actions) {
    const { "insert-embed": _embed, ...rest } = actions;
    return rest;
  },
};

/** One object for each combination, so tldraw is handed the same components on every render. */
const COMPONENTS = new Map<string, TLComponents | undefined>();

/** The parts of tldraw's UI this editor replaces, none when it is the hidden export. */
export function componentsFor(props: Pick<SketchCanvasProps, "mountStencilPanel" | "layers" | "menu">): TLComponents | undefined {
  const toolbar = Boolean(props.mountStencilPanel || props.layers);
  const key = `${toolbar}-${Boolean(props.menu)}-${Boolean(props.layers)}`;
  if (!COMPONENTS.has(key)) {
    const components: TLComponents = {
      ...(toolbar ? { Toolbar: StencilsToolbar } : {}),
      ...(props.menu ? { MainMenu: SketchMainMenu } : {}),
      ...(props.layers ? { ContextMenu: SketchContextMenu } : {}),
    };
    COMPONENTS.set(key, Object.keys(components).length > 0 ? components : undefined);
  }
  return COMPONENTS.get(key);
}

/**
 * Replaces the canvas content (or clears it for null) without it counting as a user edit. Undo history is
 * cleared too: undoing an edit made before the reload would replay it over the file's new content.
 */
export function applySnapshot(editor: Editor, snapshot: unknown | null): boolean {
  const applied = applyToStore(editor.store, snapshot, (sanitized) => loadSnapshot(editor.store, sanitized as TLEditorSnapshot));
  if (applied) editor.clearHistory();
  return applied;
}

export function SketchCanvas(props: SketchCanvasProps) {
  const tldraw = (
    <Tldraw
      components={componentsFor(props)}
      getShapeVisibility={layerVisibility}
      licenseKey={props.licenseKey || undefined}
      options={TLDRAW_OPTIONS}
      assetUrls={TLDRAW_ASSET_URLS}
      shapeUtils={SHAPE_UTILS}
      assets={INLINE_ASSETS}
      users={NO_USERS}
      overrides={OVERRIDES}
      onMount={(editor) => {
        props.onReady(editor);
        if (!applySnapshot(editor, props.snapshot)) props.onLoadError();
        if (props.colorScheme) editor.user.updateUserPreferences({ colorScheme: props.colorScheme });
        // No bookmark unfurling (it fetches the page): a pasted URL becomes plain text (spec §5.3).
        editor.registerExternalContentHandler("url", async ({ url, point }) => {
          const at = point ?? editor.getViewportPageBounds().center;
          editor.createShape({ type: "text", x: at.x, y: at.y, props: { richText: toRichText(url) } });
        });
        // A bookmark whose URL is edited gets a bare asset instead of tldraw's fetched preview.
        editor.registerExternalAssetHandler("url", async ({ url }): Promise<TLBookmarkAsset> => ({
          id: AssetRecordType.createId(getHashForString(url)),
          typeName: "asset",
          type: "bookmark",
          props: { src: url, title: "", description: "", image: "", favicon: "" },
          meta: {},
        }));
        // Pasted tldraw content (e.g. from another tldraw app) is sanitised like a loaded file.
        editor.registerExternalContentHandler("tldraw", ({ content, point }) =>
          defaultHandleExternalTldrawContent(editor, {
            point,
            content: { ...content, assets: content.assets.map(sanitizeSketchRecord), shapes: content.shapes.map(sanitizeSketchRecord) },
          }),
        );
        const stopLayers = props.layers ? controllerFor(editor).install() : () => {};
        let hadSelection = false;
        const stopSelection = editor.store.listen(
          () => {
            const has = editor.getSelectedShapeIds().length > 0;
            if (has === hadSelection) return;
            hadSelection = has;
            props.onSelectionChange?.(has);
          },
          { scope: "session" },
        );
        const stopDocument = editor.store.listen(() => props.onChange(getSnapshot(editor.store)), { source: "user", scope: "document" });
        return () => {
          stopDocument();
          stopSelection();
          stopLayers();
        };
      }}
    >
      {props.mountStencilPanel ? <StencilsPanel /> : null}
      {props.layers ? <LayersPanel /> : null}
    </Tldraw>
  );
  return (
    <StencilsProvider mountPanel={props.mountStencilPanel}>
      <SketchMenuProvider actions={props.menu}>
        <LayersProvider enabled={props.layers}>{tldraw}</LayersProvider>
      </SketchMenuProvider>
    </StencilsProvider>
  );
}

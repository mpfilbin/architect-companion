import type { App, TFile } from "obsidian";

/**
 * The only module that touches the Excalidraw community plugin (threat model C-16). It calls a few
 * ExcalidrawAutomate functions, checking each exists first, and uses a fresh getAPI() instance per call so the
 * plugin's shared scripting state is never disturbed.
 */
export const EXCALIDRAW_PLUGIN_ID = "obsidian-excalidraw-plugin";

interface ExportSettings {
  withBackground: boolean;
  withTheme: boolean;
}

interface Automate {
  getAPI?(): Automate;
  destroy?(): void;
  create?(params: { filename: string; foldername: string; onNewPane: boolean }): Promise<string>;
  createSVG?(templatePath: string, embedFont: boolean, exportSettings: ExportSettings): Promise<SVGSVGElement>;
  createPNG?(templatePath: string, scale: number, exportSettings: ExportSettings): Promise<{ arrayBuffer(): Promise<ArrayBuffer> }>;
  openFileInNewOrAdjacentLeaf?(file: TFile): unknown;
}

export interface ExcalidrawApi {
  canCreate: boolean;
  canExport: boolean;
  /** Creates <folder>/<baseName>.excalidraw.md and opens it in a new tab; resolves to the new file's vault path. */
  create(folder: string, baseName: string): Promise<string>;
  open(file: TFile): Promise<void>;
  exportSvg(file: TFile): Promise<string>;
  exportPng(file: TFile, transparent: boolean): Promise<ArrayBuffer>;
}

const isFunction = (value: unknown): value is (...args: never[]) => unknown => typeof value === "function";

function plugin(app: App): { ea?: Automate } | null {
  const plugins = (app as unknown as { plugins?: { getPlugin?(id: string): unknown } }).plugins;
  const found = plugins?.getPlugin?.(EXCALIDRAW_PLUGIN_ID);
  return found && typeof found === "object" ? (found as { ea?: Automate }) : null;
}

/** The Excalidraw adapter, or null when the plugin is not installed and enabled. */
export function excalidrawApi(app: App): ExcalidrawApi | null {
  const found = plugin(app);
  if (!found) return null;
  const base: Automate = found.ea ?? {};
  const canCreate = isFunction(base.create);
  const canExport = isFunction(base.createSVG) && isFunction(base.createPNG);

  /** Runs with a fresh instance (destroyed afterwards, never the base), or the base instance when getAPI is missing. */
  async function withInstance<T>(run: (ea: Automate) => Promise<T>): Promise<T> {
    const made = isFunction(base.getAPI) ? base.getAPI() : null;
    const fresh = made && typeof made === "object" && made !== base ? made : null;
    try {
      return await run(fresh ?? base);
    } finally {
      if (fresh && isFunction(fresh.destroy)) fresh.destroy();
    }
  }

  const noCreate = () => new Error("Excalidraw can't create drawings in this version.");
  const noExport = () => new Error("Excalidraw can't export drawings in this version.");

  return {
    canCreate,
    canExport,
    create(folder, baseName) {
      if (!canCreate) return Promise.reject(noCreate());
      return withInstance(async (ea) => {
        if (!isFunction(ea.create)) throw noCreate();
        return ea.create({ filename: baseName, foldername: folder, onNewPane: true });
      });
    },
    async open(file) {
      // Excalidraw returns null when its base instance has no target view (the normal case), so fall back to a tab.
      if (isFunction(base.openFileInNewOrAdjacentLeaf) && base.openFileInNewOrAdjacentLeaf(file)) return;
      await app.workspace.getLeaf("tab").openFile(file);
    },
    exportSvg(file) {
      if (!canExport) return Promise.reject(noExport());
      return withInstance(async (ea) => {
        if (!isFunction(ea.createSVG)) throw noExport();
        const svg = await ea.createSVG(file.path, true, { withBackground: true, withTheme: false });
        return new XMLSerializer().serializeToString(svg);
      });
    },
    exportPng(file, transparent) {
      if (!canExport) return Promise.reject(noExport());
      return withInstance(async (ea) => {
        if (!isFunction(ea.createPNG)) throw noExport();
        const png = await ea.createPNG(file.path, 2, { withBackground: !transparent, withTheme: false });
        return png.arrayBuffer();
      });
    },
  };
}

/**
 * Saves one file anywhere on the computer, at a path the user picks in the system Save dialog (C-19). This file and
 * pdf.ts are the only places the plugin touches Electron, and this is the only place it touches Node's `fs`.
 * Nothing here builds a path: the only one written is the one the operating system's dialog returned.
 */

export interface SaveFilter {
  name: string;
  extensions: string[];
}

export interface SaveRequest {
  /** Offered as the file name. Only its last segment is used. */
  defaultName: string;
  filters?: SaveFilter[];
  data: ArrayBuffer | string;
}

export type SaveResult = { status: "saved"; path: string } | { status: "cancelled" };
export type SaveOutside = (request: SaveRequest) => Promise<SaveResult>;

interface SaveDialog {
  showSaveDialog(options: Record<string, unknown>): Promise<{ canceled: boolean; filePath?: string }>;
}
interface FileSystem {
  promises: { writeFile(path: string, data: string | Uint8Array): Promise<void> };
}

/** The last path segment, with what no file name may hold replaced, so a folder or odd name cannot reach the dialog. */
export function suggestedName(name: string): string {
  const last = name.split(/[\\/]/).pop() ?? "";
  // eslint-disable-next-line no-control-regex
  const clean = last.replace(/[<>:"|?*\u0000-\u001f]/g, "_").replace(/^\.+/, "").trim();
  return clean || "export";
}

function defaultLoad(id: string): unknown {
  const req = (window as unknown as { require?: (id: string) => unknown }).require;
  return req ? req(id) : undefined;
}

function resolveDialog(load: (id: string) => unknown): SaveDialog | null {
  const candidates: [string, (module: any) => unknown][] = [
    ["electron", (module) => module?.remote?.dialog],
    ["@electron/remote", (module) => module?.dialog],
  ];
  for (const [id, pick] of candidates) {
    try {
      const dialog = pick(load(id)) as SaveDialog | undefined;
      if (dialog && typeof dialog.showSaveDialog === "function") return dialog;
    } catch {
      // Not available in this build; try the next.
    }
  }
  return null;
}

function resolveFileSystem(load: (id: string) => unknown): FileSystem | null {
  try {
    const fs = load("fs") as FileSystem | undefined;
    return fs && typeof fs.promises?.writeFile === "function" ? fs : null;
  } catch {
    return null;
  }
}

/** The way to save outside the vault, or null where it cannot work (mobile, or a build without the Electron dialog). */
export function resolveSaveOutside(load: (id: string) => unknown = defaultLoad): SaveOutside | null {
  const dialog = resolveDialog(load);
  const fs = resolveFileSystem(load);
  if (!dialog || !fs) return null;
  return async ({ defaultName, filters, data }) => {
    const chosen = await dialog.showSaveDialog({
      defaultPath: suggestedName(defaultName),
      filters: filters ?? [],
      properties: ["showOverwriteConfirmation", "createDirectory"],
    });
    if (chosen.canceled || typeof chosen.filePath !== "string" || chosen.filePath === "") return { status: "cancelled" };
    try {
      await fs.promises.writeFile(chosen.filePath, typeof data === "string" ? data : new Uint8Array(data));
    } catch (error) {
      throw new Error(`Could not save the file: ${error instanceof Error ? error.message : String(error)}`);
    }
    return { status: "saved", path: chosen.filePath };
  };
}

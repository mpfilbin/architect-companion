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

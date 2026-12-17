import type { StencilGroup, StencilItem, StencilView } from "../../domain/stencils";

/** `pair` links the picture and the shapes item that are two versions of one library item. */
export type NewStencil = { name: string; pair?: string } & (
  | { kind: "picture"; svg: string; width: number; height: number }
  | { kind: "shapes"; content: unknown; thumbnail: string; width: number; height: number }
);

/** The vault-wide stencil library: groups of pictures and shapes the sketch editor draws from. */
export interface Stencils {
  groups(): Promise<StencilGroup[]>;
  hasGroup(name: string): Promise<boolean>;
  importGroup(name: string, items: NewStencil[], options?: { view?: StencilView }): Promise<StencilGroup>;
  /** Chooses which version of paired stencils the group shows. */
  setView(groupName: string, view: StencilView): Promise<void>;
  addItems(groupName: string, items: NewStencil[]): Promise<StencilItem[]>;
  renameItem(groupName: string, id: string, name: string): Promise<void>;
  deleteItem(groupName: string, id: string): Promise<void>;
  renameGroup(name: string, newName: string): Promise<void>;
  deleteGroup(name: string): Promise<void>;
  /** Calls `listener` when the library changes on disk. Returns the function that stops listening. */
  onChange(listener: () => void): () => void;
}

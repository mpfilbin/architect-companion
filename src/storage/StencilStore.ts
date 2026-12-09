import { normalizePath, type App, type TFile } from "obsidian";
import {
  MAX_SHAPES_STENCIL_BYTES,
  MAX_SVG_BYTES,
  cleanName,
  groupFileName,
  isValidStencilFolder,
  parseGroup,
  serializeGroup,
  sortGroups,
  uniqueName,
  GROUP_FILE_SUFFIX,
  counterpartOf,
  isValidPairId,
  isValidStencilContent,
  validStencilSize,
  unreadableItemCount,
  type StencilGroup,
  type StencilItem,
  type StencilView,
} from "../domain/stencils";
import { pathTaken } from "./path-taken";
import { trashOrThrow } from "./trash";
import { overBytes } from "../domain/encoding";

/** `pair` links the picture and the shapes item that are two versions of one library item. */
export type NewStencil = { name: string; pair?: string } & (
  | { kind: "picture"; svg: string; width: number; height: number }
  | { kind: "shapes"; content: unknown; thumbnail: string; width: number; height: number }
);

const NAME_MESSAGE = "Enter a name of 80 characters or fewer";
const TOO_LARGE = "That stencil is too large to save";
const UNREADABLE_ENTRIES = "That stencil file has entries this version cannot read; fix or remove it before changing it";
const THUMBNAIL = /^data:image\/(?:png|svg\+xml);base64,[A-Za-z0-9+/=]*$/;

function taken(name: string): Error {
  return new Error(`A stencil or group named “${name}” already exists`);
}

/** The JSON text of `value`, or null when it cannot be serialized (a cycle, a BigInt, undefined). */
function serialized(value: unknown): string | null {
  try {
    return JSON.stringify(value) ?? null;
  } catch {
    return null;
  }
}

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

async function ensureFolder(app: App, path: string): Promise<void> {
  if (app.vault.getFolderByPath(path)) return;
  try {
    await app.vault.createFolder(path);
  } catch (error) {
    if (!app.vault.getFolderByPath(path)) throw error;
  }
}

/**
 * The vault-wide stencil library: one `<slug>.stencils.json` file per group, in the folder the settings name.
 * The only writer of that folder. Files that are not valid stencil files are ignored and never overwritten.
 */
export class StencilStore {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly app: App,
    private readonly folder: () => string,
  ) {}

  /** The validated folder path; throws, so nothing is ever written outside it. */
  private root(): string {
    const folder = this.folder();
    if (!isValidStencilFolder(folder)) throw new Error("Stencil folder is not valid");
    return normalizePath(folder);
  }

  private serialize<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** The valid group files directly inside the folder; where two share a group name, the first by path wins. */
  private async load(root: string): Promise<{ file: TFile; group: StencilGroup }[]> {
    const files = this.app.vault
      .getFiles()
      .filter((file) => file.path.startsWith(`${root}/`) && !file.path.slice(root.length + 1).includes("/") && file.path.endsWith(GROUP_FILE_SUFFIX))
      .sort((a, b) => a.path.localeCompare(b.path));
    const found: { file: TFile; group: StencilGroup }[] = [];
    for (const file of files) {
      const group = parseGroup(await this.app.vault.cachedRead(file));
      if (group && !found.some((entry) => entry.group.name === group.name)) found.push({ file, group });
    }
    return found;
  }

  async groups(): Promise<StencilGroup[]> {
    return sortGroups((await this.load(this.root())).map((entry) => entry.group));
  }

  async hasGroup(name: string): Promise<boolean> {
    return (await this.load(this.root())).some((entry) => entry.group.name === name);
  }

  private build(items: NewStencil[], existing: StencilItem[]): StencilItem[] {
    const added: StencilItem[] = [];
    const used = (name: string) => existing.some((item) => item.name === name) || added.some((item) => item.name === name);
    // The two versions of a pair share one name, numbered once.
    const pairNames = new Map<string, string>();
    for (const item of items) {
      const clean = cleanName(item.name);
      if (clean === null) throw new Error(NAME_MESSAGE);
      // Nothing is written that would not be read back: parseGroup drops items with these problems.
      const unreadable = new Error("That stencil could not be saved");
      if (item.pair !== undefined && !isValidPairId(item.pair)) throw unreadable;
      const name = (item.pair !== undefined ? pairNames.get(item.pair) : undefined) ?? uniqueName(clean, used);
      if (item.pair !== undefined) pairNames.set(item.pair, name);
      const id = newId();
      const link = item.pair !== undefined ? { pair: item.pair } : {};
      if (!validStencilSize(item.width) || !validStencilSize(item.height)) throw unreadable;
      if (item.kind === "picture") {
        if (overBytes(item.svg, MAX_SVG_BYTES)) throw new Error(TOO_LARGE);
        added.push({ id, name, kind: "picture", svg: item.svg, width: item.width, height: item.height, ...link });
      } else {
        const json = serialized(item.content);
        if (json === null) throw unreadable;
        if (overBytes(json, MAX_SHAPES_STENCIL_BYTES)) throw new Error(TOO_LARGE);
        if (!isValidStencilContent(item.content) || !THUMBNAIL.test(item.thumbnail)) throw unreadable;
        added.push({ id, name, kind: "shapes", content: item.content, thumbnail: item.thumbnail, width: item.width, height: item.height, ...link });
      }
    }
    return added;
  }

  /**
   * Changes one group, as one serialized step that re-reads the file first: `change` gets the group as it is on
   * disk now (null when there is none) and returns the group to store (null deletes it).
   */
  private mutate(groupName: string, change: (current: StencilGroup | null) => StencilGroup | null): Promise<void> {
    return this.serialize(async () => {
      const root = this.root();
      const existing = (await this.load(root)).find((entry) => entry.group.name === groupName);
      if (!existing) {
        const created = change(null);
        if (!created) return;
        await ensureFolder(this.app, root);
        const fileName = groupFileName(created.name, (name) => pathTaken(this.app.vault, `${root}/${name}`));
        await this.app.vault.create(`${root}/${fileName}`, serializeGroup(created));
        return;
      }
      const next = change(existing.group);
      if (!next) {
        await trashOrThrow(this.app, existing.file);
        return;
      }
      await this.app.vault.process(existing.file, (text) => {
        const live = parseGroup(text);
        if (!live) throw new Error("That stencil file changed; try again");
        if (unreadableItemCount(text) > 0) throw new Error(UNREADABLE_ENTRIES);
        // Re-run on the live content, so an edit made since the read is not lost.
        return serializeGroup(change(live) ?? live);
      });
    });
  }

  private requireName(name: string): string {
    const clean = cleanName(name);
    if (clean === null) throw new Error(NAME_MESSAGE);
    return clean;
  }

  async importGroup(name: string, items: NewStencil[], options: { view?: StencilView } = {}): Promise<StencilGroup> {
    const groupName = this.requireName(name);
    let stored: StencilGroup = { name: groupName, items: [] };
    await this.mutate(groupName, () => {
      stored = { name: groupName, items: this.build(items, []), ...(options.view !== undefined ? { view: options.view } : {}) };
      return stored;
    });
    return stored;
  }

  /** Chooses which version of paired stencils the group shows. */
  async setView(groupName: string, view: StencilView): Promise<void> {
    await this.mutate(groupName, (current) => {
      if (!current) throw new Error("Group not found");
      return { ...current, view };
    });
  }

  async addItems(groupName: string, items: NewStencil[]): Promise<StencilItem[]> {
    const name = this.requireName(groupName);
    let added: StencilItem[] = [];
    await this.mutate(name, (current) => {
      const existing = current?.items ?? [];
      added = this.build(items, existing);
      // Keep the group's other fields (its view) as they are on disk.
      return { ...(current ?? {}), name, items: [...existing, ...added] };
    });
    return added;
  }

  async renameItem(groupName: string, id: string, name: string): Promise<void> {
    const clean = this.requireName(name);
    await this.mutate(groupName, (current) => {
      if (!current) throw new Error("Group not found");
      const item = current.items.find((entry) => entry.id === id);
      if (!item) throw new Error("Stencil not found");
      if (item.name === clean) return current;
      // A paired stencil is renamed in both versions, and its own pair's name is not a clash.
      const counterpart = counterpartOf(current.items, item);
      const ids = new Set(counterpart ? [item.id, counterpart.id] : [item.id]);
      if (current.items.some((entry) => !ids.has(entry.id) && entry.name === clean)) throw taken(clean);
      return { ...current, items: current.items.map((entry) => (ids.has(entry.id) ? { ...entry, name: clean } : entry)) };
    });
  }

  async deleteItem(groupName: string, id: string): Promise<void> {
    await this.mutate(groupName, (current) => {
      if (!current) throw new Error("Group not found");
      const item = current.items.find((entry) => entry.id === id);
      if (!item) throw new Error("Stencil not found");
      // A paired stencil goes in both versions.
      const counterpart = counterpartOf(current.items, item);
      return { ...current, items: current.items.filter((entry) => entry.id !== id && entry.id !== counterpart?.id) };
    });
  }

  async renameGroup(name: string, newName: string): Promise<void> {
    const clean = this.requireName(newName);
    await this.serialize(async () => {
      const entries = await this.load(this.root());
      const entry = entries.find((candidate) => candidate.group.name === name);
      if (!entry) throw new Error("Group not found");
      if (clean === name) return;
      if (entries.some((candidate) => candidate.group.name === clean)) throw taken(clean);
      await this.app.vault.process(entry.file, (text) => {
        const live = parseGroup(text);
        if (!live) throw new Error("That stencil file changed; try again");
        if (unreadableItemCount(text) > 0) throw new Error(UNREADABLE_ENTRIES);
        return serializeGroup({ ...live, name: clean });
      });
    });
  }

  async deleteGroup(name: string): Promise<void> {
    await this.mutate(name, (current) => {
      if (!current) throw new Error("Group not found");
      return null;
    });
  }

  /** Calls `listener` when a file inside the stencil folder is created, changed, renamed or deleted. */
  onChange(listener: () => void): () => void {
    const inside = (path: unknown): boolean => {
      try {
        return typeof path === "string" && path.startsWith(`${this.root()}/`);
      } catch {
        return false;
      }
    };
    const refs = (["create", "modify", "delete", "rename"] as const).map((event) =>
      this.app.vault.on(event as "create", (file: { path: string }, oldPath?: string) => {
        if (inside(file.path) || inside(oldPath)) listener();
      }),
    );
    return () => refs.forEach((ref) => this.app.vault.offref(ref));
  }
}

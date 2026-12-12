import { moveById, removeById, replaceById } from "../domain/collections";
import type { ProjectCore } from "./ProjectCore";

/** What differs between the lists a project keeps in JSON files: where one is, what saving it checks, how it is numbered. */
export interface CollectionSpec<Doc, Item extends { id: string }> {
  /** The document's file, relative to the project root. */
  file: string;
  normalize(value: unknown): Doc;
  list(doc: Doc): Item[];
  withList(doc: Doc, items: Item[]): Doc;
  /** Throws when the item may not be saved. */
  validate?(item: Item): void;
  /** What is stored for the item as the user gave it: trimmed text and the like. */
  prepare?(item: Item): Item;
  /** The id a new item would get next, from the ids in use. Without it, ids are never renumbered. */
  nextId?(item: Item, items: Item[]): string;
  /** Applied once a new item has its final id. */
  finish?(item: Item): Item;
  /** Whether deleting an item retires its id, so a later item is not given the same number. */
  retiresIds: boolean;
  /** What deleting an item does to the rest of the document; by default it only removes the item. */
  remove?(doc: Doc, id: string): Doc;
}

/**
 * `id` if no item in `items` has it and no deleted item had it, otherwise the same prefix with the next free number
 * (blankRequirement/blankRisk rule, skipping deleted ones).
 */
export function freeId<T extends { id: string }>(id: string, items: T[], next: (items: T[]) => string, retired: ReadonlySet<string>): string {
  const taken = (candidate: string) => retired.has(candidate) || items.some((existing) => existing.id === candidate);
  if (!taken(id)) return id;
  const prefix = id.split("-")[0];
  const digits = next(items).split("-")[1];
  let number = Number.parseInt(digits, 10);
  while (taken(`${prefix}-${String(number).padStart(digits.length, "0")}`)) number += 1;
  return `${prefix}-${String(number).padStart(digits.length, "0")}`;
}

/** Saves and deletes the items of one list in a project's JSON documents, one at a time through the core's queue. */
export class CollectionRepository<Doc, Item extends { id: string }> {
  constructor(
    private readonly core: ProjectCore,
    private readonly spec: CollectionSpec<Doc, Item>,
  ) {}

  /**
   * Saves an item by id. With `isNew`, an id already taken on disk (another tab or a sync got there first) is
   * renumbered instead of overwriting that item; the result carries the id actually stored.
   */
  upsert(item: Item, options: { isNew?: boolean } = {}): Promise<Item> {
    const { spec } = this;
    return this.core.serialize(async () => {
      spec.validate?.(item);
      let saved = spec.prepare ? spec.prepare(item) : item;
      const retired = await this.core.retiredIds();
      const doc = await this.core.updateDoc<Doc>(spec.file, spec.normalize, (d) => {
        if (options.isNew && spec.nextId) {
          const next = spec.nextId;
          const numbered = saved;
          saved = { ...numbered, id: freeId(numbered.id, spec.list(d), (items) => next(numbered, items), retired) };
        }
        if (spec.finish) saved = spec.finish(saved);
        return spec.withList(d, replaceById(spec.list(d), saved));
      });
      const stored = saved;
      return spec.list(doc).find((existing) => existing.id === stored.id) ?? stored;
    });
  }

  delete(id: string): Promise<void> {
    const { spec } = this;
    return this.core.serialize(async () => {
      await this.core.updateDoc<Doc>(spec.file, spec.normalize, (d) => (spec.remove ? spec.remove(d, id) : spec.withList(d, removeById(spec.list(d), id))));
      if (spec.retiresIds) await this.core.retire(id);
    });
  }

  /** Puts an item at `toIndex`. The order of the list is the order the app shows, so this is the only write. */
  move(id: string, toIndex: number): Promise<void> {
    const { spec } = this;
    return this.core.serialize(async () => {
      await this.core.updateDoc<Doc>(spec.file, spec.normalize, (d) => spec.withList(d, moveById(spec.list(d), id, toIndex)));
    });
  }
}

/**
 * Carries over what a newer version of the plugin (or the standalone app) stored and this one does not know about.
 * The normalizers build documents out of known fields only, so without this a save would delete the rest.
 *
 * `next` is the document about to be written, `onDisk` the parsed file it replaces. Known fields come from `next`;
 * object keys only `onDisk` has are kept. Entries of a list are matched by `id`, so one removed from `next` stays
 * removed. In a `links` list an entry is identified by its `kind` and `id` together, as two links of different
 * kinds may name the same id. This cannot protect a new value in a known field; such a change needs a higher SCHEMA_VERSION.
 */
export function keepUnknownFields(onDisk: unknown, next: unknown): unknown {
  return merge(onDisk, next, false);
}

/** The key of the lists whose entries are `{ kind, id }` links. Elsewhere `kind` is an ordinary, editable field. */
const LINKS_KEY = "links";

function merge(onDisk: unknown, next: unknown, links: boolean): unknown {
  if (Array.isArray(next)) {
    if (!Array.isArray(onDisk)) return next;
    const byId = new Map<string, unknown[]>();
    for (const entry of onDisk) {
      const id = idOf(entry, links);
      if (id !== null) byId.set(id, [...(byId.get(id) ?? []), entry]);
    }
    return next.map((entry) => {
      const id = idOf(entry, links);
      return id === null ? entry : merge(byId.get(id)?.shift(), entry, false);
    });
  }
  if (!isObject(next) || !isObject(onDisk)) return next;
  const known = Object.entries(next).map(([key, value]) => [key, merge(own(onDisk, key), value, key === LINKS_KEY)]);
  const unknown = Object.entries(onDisk).filter(([key]) => !Object.prototype.hasOwnProperty.call(next, key));
  // fromEntries defines own properties, so a "__proto__" key in a file stays data.
  return Object.fromEntries([...known, ...unknown]);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function own(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}

function idOf(value: unknown, link: boolean): string | null {
  if (!isObject(value) || typeof value.id !== "string") return null;
  return link && typeof value.kind === "string" ? `${value.kind}\u0000${value.id}` : value.id;
}

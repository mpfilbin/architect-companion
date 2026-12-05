/**
 * Carries over what a newer version of the plugin (or the standalone app) stored and this one does not know about.
 * The normalizers build documents out of known fields only, so without this a save would delete the rest.
 *
 * `next` is the document about to be written, `onDisk` the parsed file it replaces. Known fields come from `next`;
 * object keys only `onDisk` has are kept. Entries of a list are matched by `id` (with `kind`, for links), so one
 * removed from `next` stays removed. This cannot protect a new value in a known field; such a change needs a higher SCHEMA_VERSION.
 */
export function keepUnknownFields(onDisk: unknown, next: unknown): unknown {
  if (Array.isArray(next)) {
    if (!Array.isArray(onDisk)) return next;
    const byId = new Map<string, unknown[]>();
    for (const entry of onDisk) {
      const id = idOf(entry);
      if (id !== null) byId.set(id, [...(byId.get(id) ?? []), entry]);
    }
    return next.map((entry) => {
      const id = idOf(entry);
      return id === null ? entry : keepUnknownFields(byId.get(id)?.shift(), entry);
    });
  }
  if (!isObject(next) || !isObject(onDisk)) return next;
  const known = Object.entries(next).map(([key, value]) => [key, keepUnknownFields(own(onDisk, key), value)]);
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

function idOf(value: unknown): string | null {
  if (!isObject(value) || typeof value.id !== "string") return null;
  return typeof value.kind === "string" ? `${value.kind}\u0000${value.id}` : value.id;
}

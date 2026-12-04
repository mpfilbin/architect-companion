import { b64Vecs, createBindingId, createShapeId, getIndices, toRichText, type Editor, type TLContent, type TLShape } from "tldraw";
import type { ShapesSpec } from "../../../domain/excalidraw-shapes";

const KNOWN_TYPES = new Set(["geo", "text", "arrow", "line", "draw", "group"]);

/** The props tldraw wants for a shape, from a description: label text as rich text, points in tldraw's forms. */
function toProps(editor: Editor, type: string, described: Record<string, unknown>): Record<string, unknown> {
  const { text, points, ...rest } = described;
  const props: Record<string, unknown> = { ...(editor.getShapeUtil(type as TLShape["type"]).getDefaultProps() as unknown as Record<string, unknown>), ...rest };
  if (typeof text === "string") props.richText = toRichText(text);
  if (Array.isArray(points)) {
    if (type === "line") {
      const indices = getIndices(points.length);
      props.points = Object.fromEntries(points.map((point, i) => [indices[i], { id: indices[i], index: indices[i], x: point.x, y: point.y }]));
    } else if (type === "draw") {
      props.segments = [{ type: "free", path: b64Vecs.encodePoints(points.map((point) => ({ x: point.x, y: point.y, z: 0.5 }))) }];
      props.isComplete = true;
    }
  }
  return props;
}

/**
 * Completes shape descriptions with tldraw's defaults into saved-shapes content (what getContentFromCurrentPage
 * gives), without touching the canvas. Null when a shape type is unknown; throws when a description cannot be built
 * or a record fails tldraw's schema (the caller treats both as "cannot build").
 */
export function buildStencilContent(editor: Editor, spec: ShapesSpec): TLContent | null {
  if (spec.shapes.some((shape) => !KNOWN_TYPES.has(shape.type))) return null;
  const pageId = editor.getCurrentPageId();
  const ids = new Map(spec.shapes.map((shape) => [shape.key, createShapeId()]));
  const indices = getIndices(spec.shapes.length);
  const shapes = spec.shapes.map((shape, i) => {
    const parent = shape.parentKey === null ? undefined : ids.get(shape.parentKey);
    if (shape.parentKey !== null && parent === undefined) throw new Error("A shape's group is missing");
    return {
      id: ids.get(shape.key)!,
      typeName: "shape",
      type: shape.type,
      x: shape.x,
      y: shape.y,
      rotation: shape.rotation,
      isLocked: false,
      opacity: shape.opacity,
      parentId: parent ?? pageId,
      index: indices[i],
      meta: {},
      props: toProps(editor, shape.type, shape.props),
    };
  });
  const bindings = spec.bindings.flatMap((binding) => {
    const [fromId, toId] = [ids.get(binding.arrowKey), ids.get(binding.targetKey)];
    if (!fromId || !toId) return [];
    return [
      {
        id: createBindingId(),
        typeName: "binding",
        type: "arrow",
        fromId,
        toId,
        props: { terminal: binding.terminal, snap: "none", normalizedAnchor: { x: 0.5, y: 0.5 }, isPrecise: false, isExact: false },
        meta: {},
      },
    ];
  });
  // Every record must be one tldraw will accept (e.g. a geo shape needs a non-zero width); otherwise the whole item is refused.
  for (const record of [...shapes, ...bindings]) editor.store.schema.validateRecord(editor.store, record as never, "createRecord", null);
  const rootShapeIds = shapes.filter((shape) => shape.parentId === pageId).map((shape) => shape.id);
  return { shapes, bindings, rootShapeIds, assets: [], schema: editor.store.schema.serialize() } as unknown as TLContent;
}

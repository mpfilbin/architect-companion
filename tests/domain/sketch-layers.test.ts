import { describe, expect, it } from "vitest";
import {
  BASE_LAYER_ID, BASE_LAYER_NAME, addLayer, defaultLayerName, isLayerHidden, isStacked, layerCounts, layerIdOf, moveLayer, readLayers,
  removeLayer, renameLayer, stackedOrder, toggleLayerHidden, withLayers, type SketchLayer,
} from "../../src/domain/sketch-layers";

const base: SketchLayer = { id: BASE_LAYER_ID, name: BASE_LAYER_NAME, hidden: false };
const layer = (id: string, overrides: Partial<SketchLayer> = {}): SketchLayer => ({ id, name: id.toUpperCase(), hidden: false, ...overrides });
const ids = (layers: SketchLayer[]) => layers.map((l) => l.id);

describe("readLayers", () => {
  it("is just the Base layer for a page that has none, whatever its meta is", () => {
    for (const meta of [undefined, null, {}, { layers: "x" }, { layers: [] }, 42, []]) expect(readLayers(meta), String(meta)).toEqual([base]);
  });

  it("reads layers bottom to top, with the Base layer where it was put", () => {
    const meta = { layers: [layer("a"), base, layer("b", { hidden: true })] };
    expect(readLayers(meta)).toEqual([layer("a"), base, layer("b", { hidden: true })]);
  });

  it("adds the Base layer at the bottom when it is missing", () => {
    expect(ids(readLayers({ layers: [layer("a")] }))).toEqual([BASE_LAYER_ID, "a"]);
  });

  it("leaves out entries that are not layers and repeated ids, and defaults what is missing", () => {
    const meta = { layers: [null, "x", { name: "no id" }, { id: "" }, { id: 4 }, { id: "a", name: "  ", hidden: "yes" }, { id: "a", name: "again" }, { id: "b", name: "Named", hidden: true }] };
    expect(readLayers(meta)).toEqual([base, { id: "a", name: "Layer", hidden: false }, { id: "b", name: "Named", hidden: true }]);
  });

  it("names a Base layer that has no name", () => {
    expect(readLayers({ layers: [{ id: BASE_LAYER_ID }] })).toEqual([base]);
  });
});

describe("withLayers", () => {
  it("replaces the layers and keeps the rest of the meta, and copes with no meta", () => {
    expect(withLayers({ other: 1, layers: [] }, [base, layer("a")])).toEqual({ other: 1, layers: [base, layer("a")] });
    expect(withLayers(undefined, [base])).toEqual({ layers: [base] });
  });

  it("writes only a layer's own fields", () => {
    expect(withLayers({}, [{ ...base, extra: 1 } as SketchLayer]).layers).toEqual([base]);
  });
});

describe("which layer a shape is on", () => {
  const layers = [base, layer("a")];
  it("is the one it names, or the Base layer when there is none or it is gone", () => {
    expect([layerIdOf(layers, "a"), layerIdOf(layers, "gone"), layerIdOf(layers, undefined), layerIdOf(layers, 4)]).toEqual(["a", BASE_LAYER_ID, BASE_LAYER_ID, BASE_LAYER_ID]);
  });

  it("is hidden when that layer is", () => {
    const hidden = [base, layer("a", { hidden: true })];
    expect([isLayerHidden(hidden, "a"), isLayerHidden(hidden, undefined), isLayerHidden(hidden, "gone")]).toEqual([true, false, false]);
    expect(isLayerHidden([{ ...base, hidden: true }], "gone")).toBe(true);
  });
});

describe("editing the list", () => {
  const layers = [base, layer("a"), layer("b")];

  it("names a new layer after the next number no layer's name uses", () => {
    expect(defaultLayerName([base])).toBe("Layer 2");
    expect(defaultLayerName(layers)).toBe("Layer 4");
    expect(defaultLayerName([base, layer("a", { name: "Layer 2" })])).toBe("Layer 3");
  });

  it("adds a layer just above another, or on top when that is unknown", () => {
    expect(ids(addLayer(layers, "a", layer("n")))).toEqual(["base", "a", "n", "b"]);
    expect(ids(addLayer(layers, "b", layer("n")))).toEqual(["base", "a", "b", "n"]);
    expect(ids(addLayer(layers, "zz", layer("n")))).toEqual(["base", "a", "b", "n"]);
  });

  it("renames with a trimmed name, allows a repeated name, and refuses a blank one or an unknown layer", () => {
    expect(renameLayer(layers, "a", "  Walls ").find((l) => l.id === "a")?.name).toBe("Walls");
    expect(renameLayer(layers, "a", "B").find((l) => l.id === "a")?.name).toBe("B");
    expect(renameLayer(layers, "a", "   ")).toBe(layers);
    expect(renameLayer(layers, "zz", "X")).toBe(layers);
    expect(renameLayer(layers, BASE_LAYER_ID, "Floor").find((l) => l.id === BASE_LAYER_ID)?.name).toBe("Floor");
  });

  it("shows and hides", () => {
    const hidden = toggleLayerHidden(layers, "a");
    expect(hidden.map((l) => l.hidden)).toEqual([false, true, false]);
    expect(toggleLayerHidden(hidden, "a").map((l) => l.hidden)).toEqual([false, false, false]);
    expect(toggleLayerHidden(layers, BASE_LAYER_ID)[0].hidden).toBe(true);
  });

  it("removes a layer, but never the Base layer, and ignores an unknown one", () => {
    expect(ids(removeLayer(layers, "a"))).toEqual(["base", "b"]);
    expect(removeLayer(layers, BASE_LAYER_ID)).toBe(layers);
    expect(removeLayer(layers, "zz")).toBe(layers);
  });

  it("moves a layer a place up or down, and stays put at the ends", () => {
    expect(ids(moveLayer(layers, "a", 1))).toEqual(["base", "b", "a"]);
    expect(ids(moveLayer(layers, "b", -1))).toEqual(["base", "b", "a"]);
    expect(moveLayer(layers, "b", 1)).toBe(layers);
    expect(moveLayer(layers, BASE_LAYER_ID, -1)).toBe(layers);
    expect(moveLayer(layers, "zz", 1)).toBe(layers);
    expect(ids(moveLayer(layers, BASE_LAYER_ID, 1))).toEqual(["a", "base", "b"]);
  });

  it("does not change the list it is given", () => {
    const before = JSON.stringify(layers);
    addLayer(layers, "a", layer("n"));
    renameLayer(layers, "a", "X");
    toggleLayerHidden(layers, "a");
    removeLayer(layers, "a");
    moveLayer(layers, "a", 1);
    expect(JSON.stringify(layers)).toBe(before);
  });
});

describe("layerCounts", () => {
  it("counts shapes on each layer, with unknown and missing ones on the Base layer, and zero for an empty layer", () => {
    const layers = [base, layer("a"), layer("b")];
    expect(layerCounts(layers, ["a", "a", undefined, "gone", BASE_LAYER_ID, "b"])).toEqual({ base: 3, a: 2, b: 1 });
    expect(layerCounts(layers, [])).toEqual({ base: 0, a: 0, b: 0 });
  });
});

describe("stacking", () => {
  const layers = [base, layer("a"), layer("b")];
  const shape = (id: string, layerId?: string) => ({ id, layerId });

  it("puts higher layers above lower ones and keeps the order within a layer", () => {
    const shapes = [shape("s1", "b"), shape("s2"), shape("s3", "a"), shape("s4", "b"), shape("s5", "a"), shape("s6", "gone")];
    expect(stackedOrder(shapes, layers)).toEqual(["s2", "s6", "s3", "s5", "s1", "s4"]);
  });

  it("is stacked when the order already follows the layers, and not when it does not", () => {
    expect(isStacked([shape("s1"), shape("s2", "a"), shape("s3", "b")], layers)).toBe(true);
    expect(isStacked([shape("s1", "a"), shape("s2")], layers)).toBe(false);
    expect(isStacked([], layers)).toBe(true);
  });

  it("follows a layer that was moved", () => {
    const moved = moveLayer(layers, "b", -1);
    expect(stackedOrder([shape("x", "a"), shape("y", "b")], moved)).toEqual(["y", "x"]);
  });
});

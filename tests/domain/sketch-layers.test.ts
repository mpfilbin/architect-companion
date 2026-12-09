import { describe, expect, it } from "vitest";
import {
  BASE_LAYER_ID, BASE_LAYER_NAME, addLayer, defaultLayerName, isLayerHidden, isStacked, layerCounts, layerIdOf, moveLayer, readLayers,
  removeLayer, renameLayer, stackedOrder, toggleLayerHidden, withLayers, type SketchLayer,
} from "../../src/domain/sketch-layers";

const base: SketchLayer = { id: BASE_LAYER_ID, name: BASE_LAYER_NAME, hidden: false };
const layer = (id: string, overrides: Partial<SketchLayer> = {}): SketchLayer => ({ id, name: id.toUpperCase(), hidden: false, ...overrides });
const ids = (layers: SketchLayer[]) => layers.map((l) => l.id);
const stack = () => [base, layer("a"), layer("b")];

describe("Reading a page's layers", () => {
  describe("when the page has no layers, whatever its meta is", () => {
    it.each([undefined, null, {}, { layers: "x" }, { layers: [] }, 42, []])("is just the Base layer for %j", (meta) => {
      expect(readLayers(meta)).toEqual([base]);
    });
  });

  describe("when the page has layers", () => {
    it("reads them bottom to top, with the Base layer where it was put", () => {
      const meta = { layers: [layer("a"), base, layer("b", { hidden: true })] };
      expect(readLayers(meta)).toEqual([layer("a"), base, layer("b", { hidden: true })]);
    });
  });

  describe("when the Base layer is missing", () => {
    it("adds it at the bottom", () => {
      expect(ids(readLayers({ layers: [layer("a")] }))).toEqual([BASE_LAYER_ID, "a"]);
    });
  });

  describe("when entries are not layers, repeat an id or lack fields", () => {
    const layers = () => readLayers({ layers: [null, "x", { name: "no id" }, { id: "" }, { id: 4 }, { id: "a", name: "  ", hidden: "yes" }, { id: "a", name: "again" }, { id: "b", name: "Named", hidden: true }] });

    it("leaves out the entries that are not layers and the repeated ids", () => {
      expect(ids(layers())).toEqual([BASE_LAYER_ID, "a", "b"]);
    });

    it("defaults a blank name to Layer and a hidden flag that is not true to false", () => {
      expect(layers()[1]).toEqual({ id: "a", name: "Layer", hidden: false });
    });

    it("keeps a layer that is fully given", () => {
      expect(layers()[2]).toEqual({ id: "b", name: "Named", hidden: true });
    });
  });

  describe("when the Base layer has no name", () => {
    it("names it", () => {
      expect(readLayers({ layers: [{ id: BASE_LAYER_ID }] })).toEqual([base]);
    });
  });
});

describe("Writing layers into a page's meta", () => {
  it("replaces the layers and keeps the rest of the meta", () => {
    expect(withLayers({ other: 1, layers: [] }, [base, layer("a")])).toEqual({ other: 1, layers: [base, layer("a")] });
  });

  it("copes with no meta", () => {
    expect(withLayers(undefined, [base])).toEqual({ layers: [base] });
  });

  it("writes only a layer's own fields", () => {
    expect(withLayers({}, [{ ...base, extra: 1 } as SketchLayer]).layers).toEqual([base]);
  });
});

describe("Finding the layer a shape is on", () => {
  const layers = [base, layer("a")];

  it("is the one it names", () => {
    expect(layerIdOf(layers, "a")).toBe("a");
  });

  it("is the Base layer when the named layer is gone", () => {
    expect(layerIdOf(layers, "gone")).toBe(BASE_LAYER_ID);
  });

  it("is the Base layer when it names none", () => {
    expect(layerIdOf(layers, undefined)).toBe(BASE_LAYER_ID);
  });

  it("is the Base layer when the name is not text", () => {
    expect(layerIdOf(layers, 4)).toBe(BASE_LAYER_ID);
  });
});

describe("Checking whether a shape's layer is hidden", () => {
  const hidden = [base, layer("a", { hidden: true })];

  it("is hidden when its layer is", () => {
    expect(isLayerHidden(hidden, "a")).toBe(true);
  });

  it("is shown when it is on the Base layer, which is shown", () => {
    expect(isLayerHidden(hidden, undefined)).toBe(false);
  });

  it("is shown when its layer is gone and the Base layer is shown", () => {
    expect(isLayerHidden(hidden, "gone")).toBe(false);
  });

  it("is hidden when its layer is gone and the Base layer is hidden", () => {
    expect(isLayerHidden([{ ...base, hidden: true }], "gone")).toBe(true);
  });
});

describe("Naming a new layer", () => {
  it("is Layer 2 when only the Base layer exists", () => {
    expect(defaultLayerName([base])).toBe("Layer 2");
  });

  it("uses the next number after the layers there are", () => {
    expect(defaultLayerName(stack())).toBe("Layer 4");
  });

  it("uses the next number no layer's name uses", () => {
    expect(defaultLayerName([base, layer("a", { name: "Layer 2" })])).toBe("Layer 3");
  });
});

describe("Adding a layer", () => {
  it("puts it just above the layer given", () => {
    expect(ids(addLayer(stack(), "a", layer("n")))).toEqual(["base", "a", "n", "b"]);
  });

  it("puts it on top when it goes above the top layer", () => {
    expect(ids(addLayer(stack(), "b", layer("n")))).toEqual(["base", "a", "b", "n"]);
  });

  it("puts it on top when the layer given is unknown", () => {
    expect(ids(addLayer(stack(), "zz", layer("n")))).toEqual(["base", "a", "b", "n"]);
  });
});

describe("Renaming a layer", () => {
  const nameOf = (layers: SketchLayer[], id: string) => layers.find((l) => l.id === id)?.name;

  it("trims the new name", () => {
    expect(nameOf(renameLayer(stack(), "a", "  Walls "), "a")).toBe("Walls");
  });

  it("allows a name another layer has", () => {
    expect(nameOf(renameLayer(stack(), "a", "B"), "a")).toBe("B");
  });

  it("renames the Base layer", () => {
    expect(nameOf(renameLayer(stack(), BASE_LAYER_ID, "Floor"), BASE_LAYER_ID)).toBe("Floor");
  });

  it("refuses a blank name", () => {
    const layers = stack();
    expect(renameLayer(layers, "a", "   ")).toBe(layers);
  });

  it("refuses an unknown layer", () => {
    const layers = stack();
    expect(renameLayer(layers, "zz", "X")).toBe(layers);
  });
});

describe("Showing and hiding a layer", () => {
  it("hides a shown layer", () => {
    expect(toggleLayerHidden(stack(), "a").map((l) => l.hidden)).toEqual([false, true, false]);
  });

  it("shows a hidden layer", () => {
    expect(toggleLayerHidden(toggleLayerHidden(stack(), "a"), "a").map((l) => l.hidden)).toEqual([false, false, false]);
  });

  it("hides the Base layer too", () => {
    expect(toggleLayerHidden(stack(), BASE_LAYER_ID)[0].hidden).toBe(true);
  });
});

describe("Removing a layer", () => {
  it("removes it", () => {
    expect(ids(removeLayer(stack(), "a"))).toEqual(["base", "b"]);
  });

  it("never removes the Base layer", () => {
    const layers = stack();
    expect(removeLayer(layers, BASE_LAYER_ID)).toBe(layers);
  });

  it("ignores an unknown layer", () => {
    const layers = stack();
    expect(removeLayer(layers, "zz")).toBe(layers);
  });
});

describe("Moving a layer", () => {
  it("moves it up a place", () => {
    expect(ids(moveLayer(stack(), "a", 1))).toEqual(["base", "b", "a"]);
  });

  it("moves it down a place", () => {
    expect(ids(moveLayer(stack(), "b", -1))).toEqual(["base", "b", "a"]);
  });

  it("moves the Base layer up like any other", () => {
    expect(ids(moveLayer(stack(), BASE_LAYER_ID, 1))).toEqual(["a", "base", "b"]);
  });

  it("stays put at the top", () => {
    const layers = stack();
    expect(moveLayer(layers, "b", 1)).toBe(layers);
  });

  it("stays put at the bottom", () => {
    const layers = stack();
    expect(moveLayer(layers, BASE_LAYER_ID, -1)).toBe(layers);
  });

  it("ignores an unknown layer", () => {
    const layers = stack();
    expect(moveLayer(layers, "zz", 1)).toBe(layers);
  });
});

describe("Editing the list of layers", () => {
  it.each([
    ["adding", (layers: SketchLayer[]) => addLayer(layers, "a", layer("n"))],
    ["renaming", (layers: SketchLayer[]) => renameLayer(layers, "a", "X")],
    ["toggling", (layers: SketchLayer[]) => toggleLayerHidden(layers, "a")],
    ["removing", (layers: SketchLayer[]) => removeLayer(layers, "a")],
    ["moving", (layers: SketchLayer[]) => moveLayer(layers, "a", 1)],
  ])("does not change the list when %s", (_edit, run) => {
    const layers = stack();
    const before = JSON.stringify(layers);
    run(layers);
    expect(JSON.stringify(layers)).toBe(before);
  });
});

describe("Counting the shapes on each layer", () => {
  it("counts the shapes on each, putting unknown and missing layers on the Base layer", () => {
    expect(layerCounts(stack(), ["a", "a", undefined, "gone", BASE_LAYER_ID, "b"])).toEqual({ base: 3, a: 2, b: 1 });
  });

  it("counts zero for an empty layer", () => {
    expect(layerCounts(stack(), [])).toEqual({ base: 0, a: 0, b: 0 });
  });
});

describe("Stacking shapes by layer", () => {
  const shape = (id: string, layerId?: string) => ({ id, layerId });

  it("puts higher layers above lower ones and keeps the order within a layer", () => {
    const shapes = [shape("s1", "b"), shape("s2"), shape("s3", "a"), shape("s4", "b"), shape("s5", "a"), shape("s6", "gone")];
    expect(stackedOrder(shapes, stack())).toEqual(["s2", "s6", "s3", "s5", "s1", "s4"]);
  });

  it("follows a layer that was moved", () => {
    expect(stackedOrder([shape("x", "a"), shape("y", "b")], moveLayer(stack(), "b", -1))).toEqual(["y", "x"]);
  });

  describe("when checking whether shapes are stacked", () => {
    it("is stacked when the order already follows the layers", () => {
      expect(isStacked([shape("s1"), shape("s2", "a"), shape("s3", "b")], stack())).toBe(true);
    });

    it("is not stacked when the order does not follow the layers", () => {
      expect(isStacked([shape("s1", "a"), shape("s2")], stack())).toBe(false);
    });

    it("is stacked when there are no shapes", () => {
      expect(isStacked([], stack())).toBe(true);
    });
  });
});

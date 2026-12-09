import { beforeEach, describe, expect, it } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/diagrams/flow.mmd", "graph TD\nA-->B\n");
  await env.vault.seed("P/diagrams/Pay/context.puml", "@startuml\n@enduml\n");
  await env.vault.seed("P/diagrams/Pay/Deep/model.mmd", "erDiagram\n");
  await env.vault.seed("P/sketches/board.tldr", "{}\n");
  await env.vault.seed("P/sketches/Pay/map.tldr", "{}\n");
  const store = await ProjectStore.open(env.app, "P");
  const names = async () => ({
    diagrams: (await store.reportDiagrams()).map((d) => d.fileName).sort(),
    sketches: (await store.reportSketches()).map((s) => s.fileName).sort(),
  });
  const saved = () => JSON.parse(env.vault.text("P/architect.json")!);
  return { ...env, store, names, saved };
}

describe("ProjectStore: diagrams and sketches in the report", () => {
  it("has every diagram and sketch in the report until a choice is made", async () => {
    const { names, saved } = await setup();
    expect(await names()).toEqual({ diagrams: ["Pay/Deep/model.mmd", "Pay/context.puml", "flow.mmd"], sketches: ["Pay/map.tldr", "board.tldr"] });
    expect(saved().report).toBeUndefined();
  });

  it("takes one out and leaves the rest in, saving the list in architect.json", async () => {
    const { store, names, saved } = await setup();
    await store.setReportIncluded("diagram", "flow.mmd", false);
    expect((await names()).diagrams).toEqual(["Pay/Deep/model.mmd", "Pay/context.puml"]);
    expect((await names()).sketches).toEqual(["Pay/map.tldr", "board.tldr"]);
    expect([...saved().report.diagrams].sort()).toEqual(["Pay/Deep/model.mmd", "Pay/context.puml"]);
    expect(saved().report.sketches).toBeUndefined();
  });

  it("puts one back, and a new item is not in the report once a choice has been made", async () => {
    const { store, vault, names } = await setup();
    await store.setReportIncluded("sketch", "board.tldr", false);
    expect((await names()).sketches).toEqual(["Pay/map.tldr"]);
    await store.setReportIncluded("sketch", "board.tldr", true);
    expect((await names()).sketches).toEqual(["Pay/map.tldr", "board.tldr"]);
    await vault.seed("P/sketches/fresh.tldr", "{}\n");
    expect((await names()).sketches).toEqual(["Pay/map.tldr", "board.tldr"]);
    await store.setReportIncluded("sketch", "fresh.tldr", true);
    expect((await names()).sketches).toEqual(["Pay/map.tldr", "board.tldr", "fresh.tldr"]);
  });

  it("refuses an item that is not there", async () => {
    const { store } = await setup();
    await expect(store.setReportIncluded("diagram", "nope.mmd", true)).rejects.toThrow();
    await expect(store.setReportIncluded("sketch", "../x.tldr", true)).rejects.toThrow();
  });

  it("reports a choice that could not be saved, instead of ignoring it", async () => {
    const { store, vault } = await setup();
    await vault.modify(vault.getFileByPath("P/architect.json")!, "{ not json");
    await expect(store.setReportIncluded("diagram", "flow.mmd", false)).rejects.toThrow(/architect\.json/);
  });

  it("keeps fields architect.json has that this version does not know", async () => {
    const { store, vault, saved } = await setup();
    const meta = saved();
    await vault.modify(vault.getFileByPath("P/architect.json")!, JSON.stringify({ ...meta, future: { kept: true } }));
    await store.setReportIncluded("diagram", "flow.mmd", false);
    expect(saved().future).toEqual({ kept: true });
  });

  it("follows a diagram or sketch that is renamed or moved", async () => {
    const { store, names } = await setup();
    await store.setReportIncluded("diagram", "flow.mmd", true);
    await store.setReportIncluded("diagram", "Pay/context.puml", false);
    await store.setReportIncluded("sketch", "board.tldr", false);
    const renamed = await store.renameDiagram("flow.mmd", "Checkout flow");
    const moved = await store.moveDiagram(renamed, "Pay");
    expect(moved).toBe("Pay/checkout-flow.mmd");
    expect((await names()).diagrams).toEqual(["Pay/Deep/model.mmd", "Pay/checkout-flow.mmd"]);
    await store.moveSketch("Pay/map.tldr", "");
    expect((await names()).sketches).toEqual(["map.tldr"]);
  });

  it("follows a folder that is renamed, and drops what is in a folder that is deleted or an item that is deleted", async () => {
    const { store, names, saved } = await setup();
    await store.setReportIncluded("diagram", "Pay/context.puml", false);
    await store.renameFolder("diagrams", "Pay", "Cards");
    expect((await names()).diagrams).toEqual(["Cards/Deep/model.mmd", "flow.mmd"]);
    expect(saved().report.diagrams.sort()).toEqual(["Cards/Deep/model.mmd", "flow.mmd"]);
    await store.deleteFolder("diagrams", "Cards/Deep");
    expect(saved().report.diagrams).toEqual(["flow.mmd"]);
    await store.deleteDiagram("flow.mmd");
    expect(saved().report.diagrams).toEqual([]);
    await store.setReportIncluded("sketch", "board.tldr", false);
    await store.deleteSketch("Pay/map.tldr");
    expect(saved().report.sketches).toEqual([]);
  });

  it("leaves architect.json without a list when nothing was ever chosen and items are renamed, moved or deleted", async () => {
    const { store, saved } = await setup();
    await store.renameDiagram("flow.mmd", "Renamed");
    await store.moveSketch("board.tldr", "Pay");
    await store.deleteDiagram("Pay/context.puml");
    expect(saved().report).toBeUndefined();
  });
});

// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { NavigationGuard } from "../../../src/ui/navigation-guard";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

vi.mock("../../../src/ui/sketches/react/mountSketch", () => ({
  mountSketch: () => ({ update: vi.fn(), exportSvg: vi.fn(), exportPng: vi.fn(), unmount: vi.fn() }),
}));
const { default: SketchesModule } = await import("../../../src/ui/sketches/SketchesModule.svelte");

beforeEach(() => resetObsidianStandIn());

async function setup(item: string | null, seed = true) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  if (seed) {
    await env.vault.seed("P/sketches/old.tldr", "{}\n");
    await env.vault.seed("P/sketches/new-board.tldr", "{}\n");
  }
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard(), confirmLeave: async () => true };
  const onroute = vi.fn();
  return { env, onroute, target: render(SketchesModule, { host, project, item, onroute }) };
}

describe("SketchesModule", () => {
  it("lists sketches newest first with the app's empty state", async () => {
    const { target, onroute } = await setup(null);
    const rows = [...target.querySelectorAll<HTMLButtonElement>(".ac-sketch-row")];
    expect(rows.map((r) => r.textContent?.trim())).toEqual(["New Board", "Old"]);
    expect(target.textContent).toContain("No sketch open");
    expect(target.textContent).toContain("Freeform diagrams are saved as .tldr files in the project folder.");
    click(rows[1]);
    expect(onroute).toHaveBeenCalledWith("old.tldr");
  });

  it("says No sketches when there are none", async () => {
    const { target } = await setup(null, false);
    expect(target.textContent).toContain("No sketches");
  });

  it("creates a sketch and opens it", async () => {
    const { env, target, onroute } = await setup(null);
    click(target.querySelector<HTMLButtonElement>(".ac-new-sketch")!);
    settingNamed("Name").texts[0].change("Context sketch");
    await settingNamed("Create").buttons[0].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("context-sketch.tldr"));
    expect(env.vault.text("P/sketches/context-sketch.tldr")).toBe("{}\n");
  });

  it("opens an item, reports a missing one, and handles the New sketch route", async () => {
    const open = await setup("old.tldr");
    await vi.waitFor(() => expect(open.target.querySelector(".ac-sketch-host")).not.toBeNull());
    const missing = await setup("gone.tldr");
    await vi.waitFor(() => expect(missing.target.querySelector(".ac-warning")?.textContent).toBe("That sketch no longer exists"));
    const fresh = await setup("");
    await vi.waitFor(() => expect(modals.at(-1)?.titleEl.textContent).toBe("New sketch"));
    expect(fresh.onroute).toHaveBeenCalledWith(null);
  });
});

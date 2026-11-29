// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { styleById } from "../../../src/domain/catalog";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import ArchitectureModule from "../../../src/ui/architecture/ArchitectureModule.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup(tab: string | null, primary = "") {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(
    "P/architecture/system.json",
    `${JSON.stringify({ primaryStyleId: primary, rationale: "", integrationPattern: "", blocks: [] }, null, 2)}\n`,
  );
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  const onroute = vi.fn();
  const target = render(ArchitectureModule, { host, project, tab, onroute, onopenadr: vi.fn() });
  return { env, target, onroute };
}

describe("ArchitectureModule", () => {
  it("shows the subtitle and starts on the first style without a primary", async () => {
    const { target } = await setup(null);
    expect(target.querySelector(".ac-module-header .ac-muted")?.textContent).toBe("No primary style");
    expect(target.querySelector(".ac-style-row.is-active")?.textContent).toContain("Layered / N-tier");
  });

  it("starts on the primary style and names it in the subtitle", async () => {
    const { target } = await setup(null, "microservices");
    expect(target.querySelector(".ac-module-header .ac-muted")?.textContent).toBe("Microservices");
    expect(target.querySelector(".ac-style-row.is-active")?.textContent).toContain("Microservices");
  });

  it("selects another style and switches tabs through onroute", async () => {
    const { target, onroute } = await setup(null);
    const event = [...target.querySelectorAll<HTMLButtonElement>(".ac-style-row")].find((r) => r.textContent?.includes("Event-driven"))!;
    click(event);
    expect(target.querySelector(".ac-style-row.is-active strong")?.textContent).toBe("Event-driven");
    expect(target.querySelector(".ac-style-detail")?.textContent).toContain(styleById("event-driven")!.summary);
    const tabButton = [...target.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Compare")!;
    click(tabButton);
    expect(onroute).toHaveBeenCalledWith(null, "compare");
  });

  it("renders the Building blocks and Compare tabs", async () => {
    const blocks = await setup("blocks");
    expect(blocks.target.textContent).toContain("No building blocks yet");
    const compare = await setup("compare");
    expect(compare.target.querySelector(".ac-table")).not.toBeNull();
  });
});

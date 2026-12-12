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
    `${JSON.stringify({ primaryStyleId: primary, integrationPattern: "", blocks: [] }, null, 2)}\n`,
  );
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  const onroute = vi.fn();
  const target = render(ArchitectureModule, { host, project, tab, onroute, onopenadr: vi.fn() });
  return { env, target, onroute };
}

const subtitle = (target: HTMLElement) => target.querySelector(".ac-module-header .ac-muted")?.textContent;
const activeStyle = (target: HTMLElement) => target.querySelector(".ac-style-row.is-active")?.textContent;

describe("The Architecture module", () => {
  describe("when there is no primary style", () => {
    it("says so in the subtitle", async () => {
      expect(subtitle((await setup(null)).target)).toBe("No primary style");
    });

    it("starts on the first style", async () => {
      expect(activeStyle((await setup(null)).target)).toContain("Layered / N-tier");
    });
  });

  describe("when there is a primary style", () => {
    it("names it in the subtitle", async () => {
      expect(subtitle((await setup(null, "microservices")).target)).toBe("Microservices");
    });

    it("starts on it", async () => {
      expect(activeStyle((await setup(null, "microservices")).target)).toContain("Microservices");
    });
  });

  describe("when another style is selected", () => {
    const selected = async () => {
      const loaded = await setup(null);
      const row = [...loaded.target.querySelectorAll<HTMLButtonElement>(".ac-style-row")].find((r) => r.textContent?.includes("Event-driven"))!;
      click(row);
      return loaded;
    };

    it("makes it the active style", async () => {
      expect((await selected()).target.querySelector(".ac-style-row.is-active strong")?.textContent).toBe("Event-driven");
    });

    it("shows its details", async () => {
      expect((await selected()).target.querySelector(".ac-style-detail")?.textContent).toContain(styleById("event-driven")!.summary);
    });
  });

  describe("when the Compare tab is clicked", () => {
    it("switches tabs through onroute", async () => {
      const { target, onroute } = await setup(null);
      click([...target.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Compare")!);
      expect(onroute).toHaveBeenCalledWith(null, "compare");
    });
  });

  describe("when the Building blocks tab is shown", () => {
    it("says there are no building blocks yet", async () => {
      expect((await setup("blocks")).target.textContent).toContain("No building blocks yet");
    });
  });

  describe("when the Compare tab is shown", () => {
    it("renders the comparison table", async () => {
      expect((await setup("compare")).target.querySelector(".ac-table")).not.toBeNull();
    });
  });
});

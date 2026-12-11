// @vitest-environment jsdom
import { flushSync, tick } from "svelte";
import { get } from "svelte/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { styleById } from "../../../src/domain/catalog";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import ArchitectureModule from "../../../src/ui/architecture/ArchitectureModule.svelte";
import StyleDetail from "../../../src/ui/architecture/StyleDetail.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render, unmountAll } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";
import { expectFieldsHelped } from "../../support/field-help";

beforeEach(() => resetObsidianStandIn());

const FILE = "P/architecture/system.json";

async function setup(styleId: string) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.createFolder("P/architecture");
  await env.vault.seed(FILE, `${JSON.stringify({ primaryStyleId: "", integrationPattern: "", blocks: [] }, null, 2)}\n`);
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const onopenadr = vi.fn();
  const doc = get(project.current)!.snapshot.architecture;
  const target = render(StyleDetail, { project, style: styleById(styleId)!, doc, onopenadr });
  return { env, project, target, onopenadr, read: () => JSON.parse(env.vault.text(FILE)!) };
}

const pattern = (target: HTMLElement) => target.querySelector<HTMLSelectElement>("select[name=integrationPattern]")!;
function choosePattern(target: HTMLElement, value: string) {
  const select = pattern(target);
  select.value = value;
  select.dispatchEvent(new Event("change", { bubbles: true }));
  flushSync();
}
const schematic = (target: HTMLElement) => target.querySelector(".ac-topology svg")!;

describe("The style detail", () => {
  describe("when it shows a style", () => {
    const shown = async () => (await setup("layered")).target;

    it.each(["When to use it", "Watch for", "Fit profile", "Monolithic", "Technical partitioning", "Cost $"])("shows %s", async (phrase) => {
      expect((await shown()).textContent).toContain(phrase);
    });

    it("does not show the worksheet's name", async () => {
      expect((await shown()).textContent).not.toContain("Architecture Styles Worksheet");
    });

    it("lists the style's pitfalls", async () => {
      expect([...(await shown()).querySelectorAll(".ac-pitfalls > li")].map((li) => li.textContent)).toEqual(styleById("layered")!.pitfalls);
    });

    it("rates the fit profile with dots", async () => {
      expect((await shown()).querySelectorAll(".ac-dots").length).toBeGreaterThan(0);
    });

    it("has no text area", async () => {
      expect((await shown()).querySelector("textarea")).toBeNull();
    });

    it("has no Why this style", async () => {
      expect((await shown()).textContent).not.toContain("Why this style");
    });

    it("has no integration pattern", async () => {
      expect(pattern(await shown())).toBeNull();
    });

    it("lists the fit profile as one run of rows, so every other row can be shaded", async () => {
      const target = await shown();
      expect(target.querySelectorAll(".ac-fit-profile > .ac-rating-row")).toHaveLength(target.querySelectorAll(".ac-rating-row").length);
    });

    it("gives every row a label and dots", async () => {
      const rows = [...(await shown()).querySelectorAll(".ac-fit-profile > .ac-rating-row")];
      expect(rows.filter((row) => !(row.querySelector(".ac-muted") && row.querySelector(".ac-dots")))).toEqual([]);
    });

    it("has more than one row", async () => {
      expect((await shown()).querySelectorAll(".ac-fit-profile > .ac-rating-row").length).toBeGreaterThan(1);
    });

    it("has no fields to label", async () => {
      expectFieldsHelped(await shown(), 0);
    });
  });

  describe("when the style is Microservices", () => {
    it("labels the integration pattern with a help icon", async () => {
      expectFieldsHelped((await setup("microservices")).target, 1);
    });

    it("offers the integration patterns", async () => {
      const { target } = await setup("microservices");
      expect([...pattern(target).options].map((o) => o.textContent)).toEqual(["Not chosen", "Orchestration", "Choreography"]);
    });

    it("draws the default schematic", async () => {
      expect(schematic((await setup("microservices")).target).getAttribute("aria-label")).toMatch(/API gateway in front of many small services/);
    });

    describe("and a pattern is chosen", () => {
      beforeEach(() => vi.useFakeTimers());
      afterEach(() => vi.useRealTimers());

      it("redraws the schematic for orchestration", async () => {
        const { target } = await setup("microservices");
        choosePattern(target, "orchestration");
        expect(schematic(target).getAttribute("aria-label")).toMatch(/central orchestrator/);
      });

      it("redraws it for choreography", async () => {
        const { target } = await setup("microservices");
        choosePattern(target, "choreography");
        expect(schematic(target).getAttribute("aria-label")).toMatch(/event broker/);
      });

      it("explains choreography", async () => {
        const { target } = await setup("microservices");
        choosePattern(target, "choreography");
        expect(target.textContent).toContain("Services react to each other's events.");
      });

      it("says the fit profile reflects the choice", async () => {
        const { target } = await setup("microservices");
        choosePattern(target, "choreography");
        expect(target.textContent).toContain("Fit profile scores below reflect this choice.");
      });

      it("saves it after a pause", async () => {
        const { target, read } = await setup("microservices");
        choosePattern(target, "choreography");
        await vi.advanceTimersByTimeAsync(600);
        await vi.waitFor(() => expect(read().integrationPattern).toBe("choreography"));
      });

      it("has not saved it before the pause", async () => {
        const { target, read } = await setup("microservices");
        choosePattern(target, "orchestration");
        await vi.advanceTimersByTimeAsync(300);
        expect(read().integrationPattern).toBe("");
      });

      it("flushes a pending one when the detail closes", async () => {
        const { target, read } = await setup("microservices");
        choosePattern(target, "orchestration");
        await vi.advanceTimersByTimeAsync(300);
        unmountAll();
        await vi.waitFor(() => expect(read().integrationPattern).toBe("orchestration"));
      });
    });

    describe("and a reload lands while a save is still writing", () => {
      beforeEach(() => vi.useFakeTimers());
      afterEach(() => vi.useRealTimers());

      const racing = async () => {
        const { env, project } = await setup("microservices");
        unmountAll();
        env.vault.poke(FILE, `${JSON.stringify({ primaryStyleId: "microservices", integrationPattern: "", blocks: [] }, null, 2)}\n`);
        await project.reload();
        const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
        const target = render(ArchitectureModule, { host, project, tab: null, onroute: vi.fn(), onopenadr: vi.fn() });
        const original = project.store.setIntegrationPattern.bind(project.store);
        let release = () => {};
        const gate = new Promise<void>((resolve) => (release = resolve));
        vi.spyOn(project.store, "setIntegrationPattern").mockImplementation(async (value) => {
          await gate;
          return original(value);
        });
        choosePattern(target, "choreography");
        await vi.advanceTimersByTimeAsync(600);
        return { env, project, target, release };
      };

      it("does not revert the choice while writing", async () => {
        const { project, target } = await racing();
        await project.reload();
        await tick();
        expect(pattern(target).value).toBe("choreography");
      });

      it("does not revert it once written", async () => {
        const { env, project, target, release } = await racing();
        await project.reload();
        release();
        await vi.waitFor(() => expect(JSON.parse(env.vault.text(FILE)!).integrationPattern).toBe("choreography"));
        await tick();
        expect(pattern(target).value).toBe("choreography");
      });
    });
  });

  describe("when Use this style is clicked", () => {
    it("is labelled so", async () => {
      expect((await setup("layered")).target.querySelector(".ac-use-style")!.textContent).toBe("Use this style");
    });

    it("makes the style primary", async () => {
      const { target, read } = await setup("layered");
      click(target.querySelector<HTMLButtonElement>(".ac-use-style")!);
      await vi.waitFor(() => expect(read().primaryStyleId).toBe("layered"));
    });
  });

  describe("when the style is recorded as a decision", () => {
    const recorded = async () => {
      const loaded = await setup("layered");
      const record = loaded.target.querySelector<HTMLButtonElement>(".ac-record")!;
      click(record);
      return { ...loaded, record };
    };

    it("disables the button", async () => {
      expect((await recorded()).record.disabled).toBe(true);
    });

    it("opens the new decision", async () => {
      const { onopenadr } = await recorded();
      await vi.waitFor(() => expect(onopenadr).toHaveBeenCalledWith("0001-adopt-layered-n-tier.md"));
    });

    describe("and the decision exists", () => {
      const written = async () => {
        const loaded = await recorded();
        await vi.waitFor(() => expect(loaded.onopenadr).toHaveBeenCalled());
        return loaded.env.vault.text("P/decisions/0001-adopt-layered-n-tier.md")!;
      };

      it("is titled for the style", async () => {
        expect(await written()).toContain('title: "Adopt Layered / N-tier"');
      });

      it("is tagged style", async () => {
        expect(await written()).toContain('tags: ["style"]');
      });

      it("says the style is primary", async () => {
        expect(await written()).toContain("Use Layered / N-tier as the primary architectural style.");
      });
    });

    describe("and the style already has a decision", () => {
      const again = async () => {
        const loaded = await recorded();
        await vi.waitFor(() => expect(loaded.onopenadr).toHaveBeenCalledTimes(1));
        await vi.waitFor(() => expect(loaded.target.querySelector(".ac-open-decision")).not.toBeNull());
        return loaded;
      };

      it("offers to open it instead of recording another", async () => {
        expect((await again()).target.querySelector(".ac-record:not(.ac-open-decision)")).toBeNull();
      });

      it("opens it", async () => {
        const { target, onopenadr } = await again();
        click(target.querySelector<HTMLButtonElement>(".ac-open-decision")!);
        expect(onopenadr).toHaveBeenLastCalledWith("0001-adopt-layered-n-tier.md");
      });

      it("keeps to one decision", async () => {
        const { env } = await again();
        expect(env.vault.getFiles().filter((f) => f.path.startsWith("P/decisions/"))).toHaveLength(1);
      });
    });
  });

  describe("the topology schematic", () => {
    const microkernel = async () => schematic((await setup("microkernel")).target);

    it("is an image for screen readers", async () => {
      expect((await microkernel()).getAttribute("role")).toBe("img");
    });

    it("names the style's topology", async () => {
      expect((await microkernel()).getAttribute("aria-label")).toMatch(/^Topology of Microkernel \/ plugin: a core system with plug-in/);
    });

    it("labels the core system", async () => {
      expect([...(await microkernel()).querySelectorAll("text")].map((t) => t.textContent)).toContain("Core system");
    });

    it("accents the core system", async () => {
      expect((await microkernel()).querySelector(".is-accent text")?.textContent).toBe("Core system");
    });

    it("draws four edges", async () => {
      expect((await microkernel()).querySelectorAll("line")).toHaveLength(4);
    });
  });
});

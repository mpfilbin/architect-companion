// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { uiPortsContext } from "../../src/ui/ports";
import { RecordingReportExporter } from "../support/doubles/RecordingReportExporter";
import { RecordingFileOpener } from "../support/doubles/RecordingFileOpener";
import { RecordingNotifier } from "../support/doubles/RecordingNotifier";
import { StubDialogs } from "../support/doubles/StubDialogs";
import { NavigationGuard } from "../../src/ui/navigation-guard";
import ProjectShell from "../../src/ui/ProjectShell.svelte";
import { ProjectState } from "../../src/ui/state";
import { click, render } from "../support/svelte";
import { makeApp, seedProject } from "../support/vault";

vi.mock("../../src/infrastructure/tldraw/mountSketch", () => ({ mountSketch: vi.fn(), unmountAllSketches: vi.fn() }));

beforeEach(() => resetObsidianStandIn());

type Route = { module: string; item: string | null; tab: string | null };

/** A project seeded with `files`, shown in the shell at `route`. */
async function open(route: Route, files: Record<string, string> = {}, options: { proceed?: boolean; plugin?: object } = {}) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  for (const [path, text] of Object.entries(files)) await env.vault.seed(path, text);
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const host = {
    app: env.app, plugin: options.plugin ?? {}, setProject: vi.fn(), persist: vi.fn(),
    guard: new NavigationGuard(), confirmLeave: vi.fn(async () => options.proceed ?? true),
  };
  return { host, project, target: render(ProjectShell, { host, project, initialRoute: route }, uiPortsContext({ notifier: new RecordingNotifier(), dialogs: new StubDialogs(), files: new RecordingFileOpener(), reports: new RecordingReportExporter(), settings: (options.plugin ?? { rememberProject: async () => {} }) as never })) };
}
const overview = (files?: Record<string, string>, options?: Parameters<typeof open>[2]) => open({ module: "overview", item: null, tab: null }, files, options);

const navButton = (target: HTMLElement, title: string) =>
  [...target.querySelectorAll<HTMLButtonElement>(".ac-nav-item")].find((b) => b.textContent?.includes(title))!;
const link = (target: HTMLElement, text: string) =>
  [...target.querySelectorAll<HTMLButtonElement>(".ac-link")].find((b) => b.textContent?.includes(text))!;

describe("Navigating the project shell", () => {
  describe("when the guard allows it", () => {
    it("moves to the module clicked", async () => {
      const { host, target } = await overview();
      click(navButton(target, "Risks"));
      await vi.waitFor(() => expect(host.persist).toHaveBeenCalledWith({ module: "risks", item: null, tab: null }));
    });

    it("marks the module now current for assistive technology", async () => {
      const { target } = await overview();
      click(navButton(target, "Risks"));
      await vi.waitFor(() => expect(navButton(target, "Risks").getAttribute("aria-current")).toBe("page"));
    });

    it("stops marking the module left", async () => {
      const { target } = await overview();
      click(navButton(target, "Risks"));
      await vi.waitFor(() => expect(navButton(target, "Risks").getAttribute("aria-current")).toBe("page"));
      expect(navButton(target, "Overview").hasAttribute("aria-current")).toBe(false);
    });
  });

  describe("when the user keeps editing", () => {
    const stayed = async () => {
      const loaded = await overview(undefined, { proceed: false });
      click(navButton(loaded.target, "Risks"));
      await vi.waitFor(() => expect(loaded.host.confirmLeave).toHaveBeenCalled());
      return loaded;
    };

    it("does not navigate", async () => {
      expect((await stayed()).host.persist).not.toHaveBeenCalled();
    });

    it("stays on the current module", async () => {
      expect(navButton((await stayed()).target, "Overview").classList.contains("is-active")).toBe(true);
    });
  });

  describe("when it opens", () => {
    it("marks the current module for assistive technology", async () => {
      expect(navButton((await overview()).target, "Overview").getAttribute("aria-current")).toBe("page");
    });

    it("marks no other module", async () => {
      expect(navButton((await overview()).target, "Risks").hasAttribute("aria-current")).toBe(false);
    });

    it("puts the ADM module after Overview", async () => {
      const { target } = await overview();
      expect([...target.querySelectorAll(".ac-nav-item")].slice(0, 3).map((b) => b.textContent?.trim())).toEqual(["Overview", "ADM", "Vision"]);
    });
  });

  describe("on the ADM module", () => {
    it("opens a phase's module from its row", async () => {
      const { host, target } = await overview();
      click(navButton(target, "ADM"));
      await vi.waitFor(() => expect(target.querySelector(".ac-adm-row")).not.toBeNull());
      click(target.querySelector<HTMLButtonElement>('.ac-adm-row[data-phase="E"] .ac-adm-open')!);
      await vi.waitFor(() => expect(host.persist).toHaveBeenCalledWith({ module: "roadmap", item: null, tab: "packages" }));
    });
  });

  describe("when a risk links a decision", () => {
    const files = {
      "P/decisions/0001-use-kafka.md": '---\nid: "0001"\ntitle: "Use Kafka"\nstatus: accepted\n---\n',
      "P/risks/risks.json": JSON.stringify({ items: [{ id: "R-1", name: "Lag", adrIds: ["0001"] }] }),
    };
    const followed = async () => {
      const loaded = await open({ module: "risks", item: "R-1", tab: null }, files);
      await vi.waitFor(() => expect(loaded.target.querySelector(".ac-adr-link button.ac-link")).not.toBeNull());
      click(loaded.target.querySelector<HTMLButtonElement>(".ac-adr-link button.ac-link")!);
      await vi.waitFor(() => expect(loaded.host.persist).toHaveBeenCalled());
      return loaded;
    };

    it("follows the link to the decision", async () => {
      expect((await followed()).host.persist).toHaveBeenCalledWith({ module: "decisions", item: "0001-use-kafka.md", tab: null });
    });

    it("goes through the guarded navigation", async () => {
      expect((await followed()).host.confirmLeave).toHaveBeenCalled();
    });
  });

  describe("when an Overview issue names a tab", () => {
    it("opens that tab, not the module's first", async () => {
      const { host, target } = await overview(
        { "P/stakeholders/stakeholders.json": JSON.stringify({ items: [{ id: "STK-001", name: "CFO", influence: "high", interest: "low" }] }) },
        { plugin: { rememberProject: vi.fn(async () => {}) } },
      );
      click(link(target, "no concerns recorded"));
      await vi.waitFor(() => expect(host.persist).toHaveBeenCalledWith({ module: "vision", item: null, tab: "stakeholders" }));
    });
  });

  describe("when a data file could not be read", () => {
    const files = { "P/risks/risks.json": "{ <<<<<<< conflict" };

    it("says so on the module's screen, instead of looking empty", async () => {
      const { target } = await open({ module: "risks", item: null, tab: null }, files);
      expect(target.querySelector(".ac-problem")?.textContent).toContain("risks/risks.json could not be read");
    });

    it("says the data is untouched", async () => {
      const { target } = await open({ module: "risks", item: null, tab: null }, files);
      expect(target.querySelector(".ac-problem")?.textContent).toContain("Your data is untouched");
    });

    it("leaves the banner off the Overview, which lists it among its issues", async () => {
      const { target } = await overview(files);
      expect(target.querySelector(".ac-problem")).toBeNull();
    });

    it("lists it on the Overview", async () => {
      const { target } = await overview(files);
      expect(target.textContent).toContain("risks/risks.json could not be read");
    });
  });
});

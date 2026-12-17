// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import Welcome from "../../src/ui/Welcome.svelte";
import { click, render } from "../support/svelte";
import { realUiPorts } from "../support/real-ui-ports";
import { uiPortsContext } from "../../src/ui/ports";
import { workspaceContext } from "../../src/ui/workspace";
import { NavigationGuard } from "../../src/ui/navigation-guard";
import { StubDialogs } from "../support/doubles/StubDialogs";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

describe("The Welcome screen", () => {
  describe("when there are recent projects and projects in the vault", () => {
    const shown = async () => {
      const env = makeApp();
      await seedProject(env.vault, "P", "Payments");
      const setProject = vi.fn();
      const plugin = {
        settings: { recentProjects: [{ path: "Gone", name: "Old", openedAt: "x" }, { path: "P", name: "Payments", openedAt: "x" }] },
        findProjects: async () => [{ path: "P", name: "Payments" }],
        projectExists: (path: string) => path === "P",
      };
      const target = render(Welcome, {}, workspaceContext({ guard: new NavigationGuard(), confirmLeave: async () => true, setProject, persist: vi.fn() }, realUiPorts(env, plugin as never, plugin)));
      await vi.waitFor(() => expect(target.textContent).toContain("Projects in this vault"));
      await vi.waitFor(() => expect(target.querySelectorAll(".ac-project-row")).toHaveLength(3));
      const buttons = [...target.querySelectorAll<HTMLButtonElement>(".ac-project-row > button:first-child")];
      return { target, buttons, setProject };
    };

    it("lists the recent and vault projects", async () => {
      const { target } = await shown();
      expect(target.querySelectorAll(".ac-project-row")).toHaveLength(3);
    });

    it("marks a missing folder", async () => {
      const { target } = await shown();
      expect(target.textContent).toContain("Folder not found");
    });

    it("disables the row for a missing folder", async () => {
      const { buttons } = await shown();
      expect(buttons[0].disabled).toBe(true);
    });

    it("opens a project when its row is clicked", async () => {
      const { buttons, setProject } = await shown();
      click(buttons[1]);
      expect(setProject).toHaveBeenCalledWith("P");
    });
  });

  describe("when the user starts a project", () => {
    const shown = () => {
      const env = makeApp();
      const dialogs = new StubDialogs();
      const setProject = vi.fn();
      const plugin = {
        settings: { recentProjects: [] },
        findProjects: async () => [],
        projectExists: () => true,
        createProject: vi.fn(async () => "Work/ledger"),
        initializeProject: vi.fn(async () => "Work"),
      };
      const target = render(Welcome, {}, workspaceContext({ guard: new NavigationGuard(), confirmLeave: async () => true, setProject, persist: vi.fn() }, uiPortsContext({ notifier: env.notifier, dialogs, settings: plugin as never, projects: plugin })));
      const button = (text: string) => [...target.querySelectorAll("button")].find((b) => b.textContent === text)!;
      return { dialogs, plugin, setProject, button };
    };

    it("asks the dialogs for a new project", () => {
      const { dialogs, button } = shown();
      click(button("New project…"));
      expect(dialogs.newProjectForms).toHaveLength(1);
    });

    it("makes the project where the dialog says, then opens it", async () => {
      const { dialogs, plugin, setProject, button } = shown();
      click(button("New project…"));
      const form = dialogs.newProjectForms[0];
      form.onCreated(await form.create("Work", "Ledger", "Books"));
      expect([plugin.createProject.mock.calls, setProject.mock.calls]).toEqual([[["Work", "Ledger", "Books"]], [["Work/ledger"]]]);
    });

    it("asks the dialogs to initialize a folder", () => {
      const { dialogs, button } = shown();
      click(button("Initialize a folder…"));
      expect(dialogs.initProjectForms).toHaveLength(1);
    });

    it("initializes the folder the dialog says, then opens it", async () => {
      const { dialogs, plugin, setProject, button } = shown();
      click(button("Initialize a folder…"));
      const form = dialogs.initProjectForms[0];
      form.onCreated(await form.initialize("Work", "Work", ""));
      expect([plugin.initializeProject.mock.calls, setProject.mock.calls]).toEqual([[["Work", "Work", ""]], [["Work"]]]);
    });
  });
});

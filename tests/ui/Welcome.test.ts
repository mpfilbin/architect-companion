// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import Welcome from "../../src/ui/Welcome.svelte";
import { click, render } from "../support/svelte";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

describe("The Welcome screen", () => {
  describe("when there are recent projects and projects in the vault", () => {
    const shown = async () => {
      const env = makeApp();
      await seedProject(env.vault, "P", "Payments");
      const setProject = vi.fn();
      const host = {
        app: env.app,
        plugin: {
          settings: { recentProjects: [{ path: "Gone", name: "Old", openedAt: "x" }, { path: "P", name: "Payments", openedAt: "x" }] },
          findProjects: async () => [{ path: "P", name: "Payments" }],
        },
        setProject,
        persist: vi.fn(),
      };
      const target = render(Welcome, { host });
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
});

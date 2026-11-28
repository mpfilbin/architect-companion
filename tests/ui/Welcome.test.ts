// tests/ui/Welcome.test.ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import Welcome from "../../src/ui/Welcome.svelte";
import { click, render } from "../support/svelte";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

describe("Welcome", () => {
  it("lists recent and vault projects and marks missing folders", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P", "Payments");
    const setProject = vi.fn();
    const host = {
      app: env.app,
      plugin: { settings: { recentProjects: [{ path: "Gone", name: "Old", openedAt: "x" }, { path: "P", name: "Payments", openedAt: "x" }] } },
      setProject,
      persist: vi.fn(),
    };
    const target = render(Welcome, { host });
    await vi.waitFor(() => expect(target.textContent).toContain("Projects in this vault"));
    await vi.waitFor(() => expect(target.querySelectorAll(".ac-project-row")).toHaveLength(3));
    expect(target.textContent).toContain("Folder not found");
    const buttons = [...target.querySelectorAll<HTMLButtonElement>(".ac-project-row > button:first-child")];
    expect(buttons[0].disabled).toBe(true);
    click(buttons[1]);
    expect(setProject).toHaveBeenCalledWith("P");
  });
});

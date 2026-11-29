// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { NavigationGuard } from "../../src/ui/navigation-guard";
import ProjectShell from "../../src/ui/ProjectShell.svelte";
import { ProjectState } from "../../src/ui/state";
import { click, render } from "../support/svelte";
import { makeApp, seedProject } from "../support/vault";

vi.mock("../../src/ui/sketches/react/mountSketch", () => ({ mountSketch: vi.fn(), unmountAllSketches: vi.fn() }));

beforeEach(() => resetObsidianStandIn());

async function setup(proceed: boolean) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const host = {
    app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn(),
    guard: new NavigationGuard(), confirmLeave: vi.fn(async () => proceed),
  };
  const target = render(ProjectShell, { host, project, initialRoute: { module: "overview", item: null, tab: null } });
  return { host, target };
}

const navButton = (target: HTMLElement, title: string) =>
  [...target.querySelectorAll<HTMLButtonElement>(".ac-nav-item")].find((b) => b.textContent?.includes(title))!;

describe("ProjectShell navigation", () => {
  it("navigates when the guard allows it", async () => {
    const { host, target } = await setup(true);
    click(navButton(target, "Risks"));
    await vi.waitFor(() => expect(host.persist).toHaveBeenCalledWith({ module: "risks", item: null, tab: null }));
  });

  it("stays put when the user keeps editing", async () => {
    const { host, target } = await setup(false);
    click(navButton(target, "Risks"));
    await vi.waitFor(() => expect(host.confirmLeave).toHaveBeenCalled());
    expect(host.persist).not.toHaveBeenCalled();
    expect(navButton(target, "Overview").classList.contains("is-active")).toBe(true);
  });
});

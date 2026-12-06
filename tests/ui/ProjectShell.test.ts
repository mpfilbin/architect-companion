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

  it("has the ADM module after Overview, and opens a phase's module from it", async () => {
    const { host, target } = await setup(true);
    expect([...target.querySelectorAll(".ac-nav-item")].slice(0, 3).map((b) => b.textContent?.trim())).toEqual(["Overview", "ADM", "Vision"]);
    click(navButton(target, "ADM"));
    await vi.waitFor(() => expect(host.persist).toHaveBeenCalledWith({ module: "adm", item: null, tab: null }));
    await vi.waitFor(() => expect(target.querySelector(".ac-adm-row")).not.toBeNull());
    click(target.querySelector<HTMLButtonElement>('.ac-adm-row[data-phase="E"] .ac-adm-open')!);
    await vi.waitFor(() => expect(host.persist).toHaveBeenCalledWith({ module: "roadmap", item: null, tab: "packages" }));
  });

  it("stays put when the user keeps editing", async () => {
    const { host, target } = await setup(false);
    click(navButton(target, "Risks"));
    await vi.waitFor(() => expect(host.confirmLeave).toHaveBeenCalled());
    expect(host.persist).not.toHaveBeenCalled();
    expect(navButton(target, "Overview").classList.contains("is-active")).toBe(true);
  });

  it("tells assistive technology which module is current", async () => {
    const { target } = await setup(true);
    expect(navButton(target, "Overview").getAttribute("aria-current")).toBe("page");
    expect(navButton(target, "Risks").hasAttribute("aria-current")).toBe(false);
    click(navButton(target, "Risks"));
    await vi.waitFor(() => expect(navButton(target, "Risks").getAttribute("aria-current")).toBe("page"));
    expect(navButton(target, "Overview").hasAttribute("aria-current")).toBe(false);
  });

  it("follows a linked decision from a risk to the decision, through the guarded navigation", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    await env.vault.seed("P/decisions/0001-use-kafka.md", '---\nid: "0001"\ntitle: "Use Kafka"\nstatus: accepted\n---\n');
    await env.vault.seed("P/risks/risks.json", JSON.stringify({ items: [{ id: "R-1", name: "Lag", adrIds: ["0001"] }] }));
    const project = new ProjectState(await ProjectStore.open(env.app, "P"));
    await project.reload();
    const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard(), confirmLeave: vi.fn(async () => true) };
    const target = render(ProjectShell, { host, project, initialRoute: { module: "risks", item: "R-1", tab: null } });
    await vi.waitFor(() => expect(target.querySelector(".ac-adr-link button.ac-link")).not.toBeNull());
    click(target.querySelector<HTMLButtonElement>(".ac-adr-link button.ac-link")!);
    await vi.waitFor(() => expect(host.persist).toHaveBeenCalledWith({ module: "decisions", item: "0001-use-kafka.md", tab: null }));
    expect(host.confirmLeave).toHaveBeenCalled();
  });

  it("opens the tab an Overview issue names, not the module's first tab", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    await env.vault.seed("P/stakeholders/stakeholders.json", JSON.stringify({ items: [{ id: "STK-001", name: "CFO", influence: "high", interest: "low" }] }));
    const project = new ProjectState(await ProjectStore.open(env.app, "P"));
    await project.reload();
    const host = { app: env.app, plugin: { rememberProject: vi.fn(async () => {}) }, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard(), confirmLeave: vi.fn(async () => true) };
    const target = render(ProjectShell, { host, project, initialRoute: { module: "overview", item: null, tab: null } });
    const issue = [...target.querySelectorAll<HTMLButtonElement>(".ac-link")].find((b) => b.textContent?.includes("no concerns recorded"))!;
    click(issue);
    await vi.waitFor(() => expect(host.persist).toHaveBeenCalledWith({ module: "vision", item: null, tab: "stakeholders" }));
  });

  it("says so on a module screen when a data file could not be read, instead of looking empty", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    await env.vault.seed("P/risks/risks.json", "{ <<<<<<< conflict");
    const project = new ProjectState(await ProjectStore.open(env.app, "P"));
    await project.reload();
    const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard(), confirmLeave: vi.fn(async () => true) };
    const risks = render(ProjectShell, { host, project, initialRoute: { module: "risks", item: null, tab: null } });
    expect(risks.querySelector(".ac-problem")?.textContent).toContain("risks/risks.json could not be read");
    expect(risks.querySelector(".ac-problem")?.textContent).toContain("Your data is untouched");
    const overview = render(ProjectShell, { host, project, initialRoute: { module: "overview", item: null, tab: null } });
    expect(overview.querySelector(".ac-problem")).toBeNull();
    expect(overview.textContent).toContain("risks/risks.json could not be read");
  });
});


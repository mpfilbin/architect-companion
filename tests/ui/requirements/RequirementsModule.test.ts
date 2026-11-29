// tests/ui/requirements/RequirementsModule.test.ts
// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import RequirementsModule from "../../../src/ui/requirements/RequirementsModule.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const items = [
  { id: "REQ-001", statement: "The search must be fast", type: "functional", priority: "must", source: "", status: "captured",
    acceptanceCriteria: "", linkedCharacteristics: [], adrIds: [], notes: "" },
  { id: "REQ-002", statement: "Export invoices as CSV within 2 seconds", type: "functional", priority: "should", source: "Finance",
    status: "qualified", acceptanceCriteria: "Given…", linkedCharacteristics: [], adrIds: [], notes: "" },
];

async function setup(tab: string | null = null, seed = items) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/requirements/requirements.json", `${JSON.stringify({ items: seed }, null, 2)}\n`);
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const onroute = vi.fn();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  const target = render(RequirementsModule, { host, project, item: null, tab, onroute });
  return { env, target, onroute };
}

describe("RequirementsModule", () => {
  it("shows the register with the app's columns and subtitle", async () => {
    const { target, onroute } = await setup();
    expect(target.querySelector("h2")?.textContent).toBe("Requirements");
    expect(target.textContent).toContain("1 need qualification");
    expect([...target.querySelectorAll("th")].map((th) => th.textContent)).toEqual(["ID", "Statement", "Type", "Priority", "Status"]);
    expect(target.querySelectorAll("tbody tr")).toHaveLength(2);
    click(target.querySelectorAll<HTMLTableRowElement>("tbody tr")[1]);
    expect(onroute).toHaveBeenCalledWith("REQ-002", "register");
  });

  it("shows the empty state and opens a new draft", async () => {
    const { target, onroute } = await setup(null, []);
    expect(target.textContent).toContain("No requirements yet");
    expect(target.textContent).toContain("0 captured");
    click(target.querySelector<HTMLButtonElement>(".ac-add")!);
    expect(onroute).toHaveBeenCalledWith("", "register");
  });

  it("lists flagged requirements on the Qualify tab", async () => {
    const { target } = await setup("qualify");
    expect(target.textContent).toContain("REQ-001 The search must be fast");
    expect(target.textContent).toContain("Wording is vague.");
    expect(target.textContent).not.toContain("REQ-002 Export");
  });

  it("captures an elicitation question as a new draft", async () => {
    const { target, onroute } = await setup("elicit");
    const capture = target.querySelector<HTMLButtonElement>(".ac-capture")!;
    click(capture);
    flushSync();
    expect(onroute).toHaveBeenCalledWith("", "elicit");
  });
});

// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import AdmModule from "../../../src/ui/adm/AdmModule.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const block = (id: string, domain: string, state = "retained") => ({ id, name: id, kind: "Service", responsibility: "", technology: "", dependsOn: [], state, domain, change: "" });
const risk = (id: string, admPhase: string, status = "identified") => ({ id, name: id, admPhase, status, category: "technical", description: "", owner: "", initialEffect: "marginal", initialFrequency: "likely", mitigation: "", residualEffect: "marginal", residualFrequency: "likely", adrIds: [], notes: "" });

async function setup(files: { blocks?: object[]; risks?: object[] } = {}) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/architecture/system.json", JSON.stringify({ primaryStyleId: "", integrationPattern: "", blocks: files.blocks ?? [] }));
  if (files.risks) await env.vault.seed("P/risks/risks.json", JSON.stringify({ items: files.risks }));
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const onnavigate = vi.fn();
  const target = render(AdmModule, { project, onnavigate });
  const row = (id: string) => target.querySelector<HTMLElement>(`.ac-adm-row[data-phase="${id}"]`)!;
  return { target, onnavigate, row };
}

describe("AdmModule", () => {
  it("shows the cycle and a row for each phase, in order", async () => {
    const { target } = await setup();
    expect(target.querySelector("h2")?.textContent).toBe("ADM");
    expect(target.querySelector(".ac-adm-cycle svg")).not.toBeNull();
    expect([...target.querySelectorAll(".ac-adm-row")].map((r) => r.getAttribute("data-phase"))).toEqual(["preliminary", "A", "B", "C", "D", "E", "F", "G", "H", "requirements"]);
  });

  it("says what each row holds, and what it is for", async () => {
    const { row } = await setup({ blocks: [block("a", "application", "new")] });
    expect(row("C").querySelector(".ac-adm-line")?.textContent).toBe("1 application and data block · 1 gap");
    expect(row("C").textContent).toContain("Describe the data and the applications");
    expect(row("preliminary").querySelector(".ac-adm-line")?.textContent).toBe("No principles yet");
  });

  it("opens the module for a phase the plugin models, on the right tab", async () => {
    const { row, onnavigate } = await setup();
    const open = (id: string) => click(row(id).querySelector<HTMLButtonElement>(".ac-adm-open")!);
    open("preliminary");
    open("A");
    open("C");
    open("E");
    open("F");
    open("requirements");
    expect(onnavigate.mock.calls).toEqual([
      ["principles", null, null],
      ["vision", null, null],
      ["architecture", null, "blocks"],
      ["roadmap", null, "packages"],
      ["roadmap", null, "roadmap"],
      ["requirements", null, null],
    ]);
  });

  it("offers nothing to open for a phase that is not covered yet, and says so plainly", async () => {
    const { row } = await setup();
    for (const id of ["B", "G", "H"]) {
      expect(row(id).querySelector(".ac-adm-open")).toBeNull();
      expect(row(id).querySelector(".ac-adm-line")?.textContent).toBe("Not covered yet");
      expect(row(id).classList.contains("is-uncovered")).toBe(true);
    }
  });

  it("shows open risks on their phase, opening the Risks module, but not closed ones", async () => {
    const { row, onnavigate } = await setup({ risks: [risk("RSK-001", "D"), risk("RSK-002", "D", "mitigating"), risk("RSK-003", "D", "closed"), risk("RSK-004", "G")] });
    expect(row("D").querySelector(".ac-adm-risks")?.textContent?.trim()).toBe("2 open risks");
    expect(row("G").querySelector(".ac-adm-risks")?.textContent?.trim()).toBe("1 open risk");
    expect(row("C").querySelector(".ac-adm-risks")).toBeNull();
    click(row("G").querySelector<HTMLButtonElement>(".ac-adm-risks")!);
    expect(onnavigate).toHaveBeenCalledWith("risks", null, null);
  });

  it("notes building blocks that have no domain, since they are in neither C nor D", async () => {
    const none = await setup({ blocks: [block("a", "data")] });
    expect(none.target.querySelector(".ac-adm-note")).toBeNull();
    resetObsidianStandIn();
    const some = await setup({ blocks: [block("a", ""), block("b", ""), block("c", "data")] });
    expect(some.target.querySelector(".ac-adm-note")?.textContent).toContain("2 building blocks have no domain");
    resetObsidianStandIn();
    const one = await setup({ blocks: [block("a", "")] });
    expect(one.target.querySelector(".ac-adm-note")?.textContent).toContain("1 building block has no domain, so it is in neither C nor D");
  });
});

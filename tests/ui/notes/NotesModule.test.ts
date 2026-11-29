// tests/ui/notes/NotesModule.test.ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import NotesModule from "../../../src/ui/notes/NotesModule.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const INDEX = '---\nlinked:\n  - "[[Weekly]]"\n  - "[[Gone]]"\nreport:\n  - "[[Kickoff]]"\n---\n';

async function setup(item: string | null = null, tab: string | null = null, index = INDEX) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/notes/Kickoff.md", "# Kickoff\n");
  await env.vault.seed("P/notes/meetings/Sync.md", "# Sync\n");
  await env.vault.seed("Team/Weekly.md", "# Weekly\n");
  await env.vault.seed("P/notes/_index.md", index);
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const onroute = vi.fn();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn(), confirmLeave: async () => true };
  const target = render(NotesModule, { host, project, item, tab, onroute });
  await vi.waitFor(() => expect(target.querySelector(".ac-note-row")).not.toBeNull());
  return { ...env, project, target, onroute };
}

describe("NotesModule", () => {
  it("lists project notes and linked notes in two groups, with badges and missing entries", async () => {
    const { target } = await setup();
    const groups = [...target.querySelectorAll(".ac-notes-group")];
    expect(groups.map((g) => g.querySelector("h4")?.textContent)).toEqual(["In this project", "Linked from the vault"]);
    const rows = (i: number) => [...groups[i].querySelectorAll(".ac-note-row")].map((r) => r.querySelector("strong")?.textContent);
    expect(rows(0).sort()).toEqual(["Kickoff", "Sync"]);
    expect(rows(1)).toEqual(["Weekly", "Gone"]);
    expect(groups[0].textContent).toContain("meetings");
    expect(groups[0].textContent).toContain("In report");
    expect(groups[1].textContent).toContain("Missing");
  });

  it("lists a report entry whose note was deleted as Missing, and removes it from the report", async () => {
    const index = '---\nlinked: []\nreport:\n  - "[[Kickoff]]"\n  - "[[Deleted]]"\n---\n';
    const { target, vault, onroute } = await setup("[[Deleted]]", null, index);
    const row = [...target.querySelectorAll(".ac-note-row")].find((r) => r.textContent?.includes("Deleted"))!;
    expect(row.textContent).toContain("Missing");
    await vi.waitFor(() => expect(target.querySelector(".ac-note-remove-missing")).not.toBeNull());
    click(target.querySelector<HTMLButtonElement>(".ac-note-remove-missing")!);
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith(null, null));
    expect(vault.text("P/notes/_index.md")).not.toContain("Deleted");
    expect(vault.text("P/notes/_index.md")).toContain("[[Kickoff]]");
  });

  it("filters by title", async () => {
    const { target } = await setup();
    const search = target.querySelector<HTMLInputElement>(".ac-notes-search")!;
    search.value = "kick";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(target.querySelectorAll(".ac-note-row")).toHaveLength(1));
  });

  it("routes to a note on click", async () => {
    const { target, onroute } = await setup();
    const row = [...target.querySelectorAll<HTMLButtonElement>(".ac-note-row")].find((r) => r.textContent?.includes("Weekly"))!;
    click(row);
    expect(onroute).toHaveBeenCalledWith("Team/Weekly.md", null);
  });

  it("creates a note from the New note dialog and opens it", async () => {
    const { target, onroute, vault } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-new-note")!);
    settingNamed("Name").texts[0].change("Platform sync");
    settingNamed("Template").dropdowns[0].change("meeting");
    await settingNamed("Create").buttons[0].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("P/notes/Platform sync.md", null));
    expect(vault.text("P/notes/Platform sync.md")).toContain("## Agenda");
  });

  it("opens the New note dialog when routed with item \"\", and the link picker with tab \"link\"", async () => {
    const fresh = await setup("");
    await vi.waitFor(() => expect(modals.at(-1)?.titleEl.textContent).toBe("New note"));
    expect(fresh.onroute).toHaveBeenCalledWith(null, null);
    resetObsidianStandIn();
    const link = await setup(null, "link");
    await vi.waitFor(() => expect(modals.at(-1)).toBeDefined());
    const picker = modals.at(-1) as unknown as { getItems(): { path: string }[]; choose(text: string): void };
    expect(picker.getItems().map((f) => f.path)).toEqual([]);
    expect(link.onroute).toHaveBeenCalledWith(null, null);
  });
});

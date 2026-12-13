// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import DecisionEditor from "../../../src/ui/decisions/DecisionEditor.svelte";
import { NavigationGuard } from "../../../src/ui/navigation-guard";
import { uiPortsContext } from "../../../src/ui/ports";
import { ProjectState } from "../../../src/ui/state";
import { RecordingFileOpener } from "../../support/doubles/RecordingFileOpener";
import { RecordingNotifier } from "../../support/doubles/RecordingNotifier";
import { StubDialogs } from "../../support/doubles/StubDialogs";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";
import { expectFieldsHelped } from "../../support/field-help";
import { navigationContext } from "../../../src/ui/navigation";

beforeEach(() => resetObsidianStandIn());

const KAFKA = "P/decisions/0001-use-kafka.md";
const ADR = '---\nid: "0001"\ntitle: "Use Kafka"\nstatus: proposed\ndate: 2026-01-01\nsupersedes: ""\nsupersededBy: ""\ntags: []\n---\n\n## Context\n\nOld context\n';

type Seed = Record<string, string>;
async function setup(fileName: string, extra: Seed = {}, propsExtra: object = {}, context?: Map<unknown, unknown>) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(KAFKA, ADR);
  for (const [path, text] of Object.entries(extra)) await env.vault.seed(path, text);
  const notifier = new RecordingNotifier();
  const dialogs = new StubDialogs();
  const files = new RecordingFileOpener();
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), notifier);
  await project.reload();
  const props = { host: { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard() }, project, fileName, onclose: vi.fn(), onsaved: vi.fn(), ...propsExtra };
  const target = render(DecisionEditor, props, uiPortsContext({ notifier, dialogs, files }, context));
  return { env, project, props, target, notifier, dialogs, files };
}

function type(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  el.value = value;
  el.dispatchEvent(new Event("input"));
  flushSync();
}
const field = {
  title: (t: HTMLElement) => t.querySelector<HTMLInputElement>("input[name=title]")!,
  tags: (t: HTMLElement) => t.querySelector<HTMLInputElement>("input[name=tags]")!,
  context: (t: HTMLElement) => t.querySelector<HTMLTextAreaElement>("textarea[name=context]")!,
  decision: (t: HTMLElement) => t.querySelector<HTMLTextAreaElement>("textarea[name=decision]")!,
  save: (t: HTMLElement) => t.querySelector<HTMLButtonElement>(".ac-save")!,
};
const decisionFiles = (env: ReturnType<typeof makeApp>) => env.vault.getFiles().filter((f) => f.path.startsWith("P/decisions/"));

describe("The decision editor", () => {
  describe("when creating a decision", () => {
    const created = async () => {
      const loaded = await setup("");
      type(field.title(loaded.target), "Use Postgres");
      type(field.tags(loaded.target), "data, storage");
      type(field.decision(loaded.target), "Postgres 16");
      click(field.save(loaded.target));
      await vi.waitFor(() => expect(loaded.props.onsaved).toHaveBeenCalled());
      return loaded;
    };

    it("reports its file name", async () => {
      expect((await created()).props.onsaved).toHaveBeenCalledWith("0002-use-postgres.md");
    });

    it("writes the tags", async () => {
      expect((await created()).env.vault.text("P/decisions/0002-use-postgres.md")).toContain('tags: ["data", "storage"]');
    });

    it("writes the decision", async () => {
      expect((await created()).env.vault.text("P/decisions/0002-use-postgres.md")).toContain("## Decision\n\nPostgres 16\n");
    });

    it("says it was saved", async () => {
      expect((await created()).notifier.messages).toContain("Decision saved");
    });

    it("has no unsaved changes untouched", async () => {
      expect((await setup("")).props.host.guard.hasUnsavedChanges()).toBe(false);
    });

    describe("without a title", () => {
      it("does not offer Save", async () => {
        expect(field.save((await setup("")).target).disabled).toBe(true);
      });

      it("offers Save once there is a title", async () => {
        const { target } = await setup("");
        type(field.title(target), "Use Kafka");
        expect(field.save(target).disabled).toBe(false);
      });

      it("withdraws Save for a blank title", async () => {
        const { target } = await setup("");
        type(field.title(target), "Use Kafka");
        type(field.title(target), "   ");
        expect(field.save(target).disabled).toBe(true);
      });
    });

    describe("and Save is clicked twice", () => {
      const twice = async () => {
        const loaded = await setup("");
        type(field.title(loaded.target), "Use Postgres");
        click(field.save(loaded.target));
        click(field.save(loaded.target));
        await vi.waitFor(() => expect(loaded.props.onsaved).toHaveBeenCalled());
        return loaded;
      };

      it("saves only once", async () => {
        expect(decisionFiles((await twice()).env)).toHaveLength(2);
      });

      it("says so once", async () => {
        expect((await twice()).notifier.messages).toEqual(["Decision saved"]);
      });
    });
  });

  describe("when editing an existing decision", () => {
    it("shows its title", async () => {
      expect(field.title((await setup("0001-use-kafka.md")).target).value).toBe("Use Kafka");
    });

    it("edits it in place", async () => {
      const { env, target } = await setup("0001-use-kafka.md");
      type(field.context(target), "New context");
      click(field.save(target));
      await vi.waitFor(() => expect(env.vault.text(KAFKA)).toContain("## Context\n\nNew context\n"));
    });

    it("labels every field in bold with a help icon", async () => {
      expectFieldsHelped((await setup("0001-use-kafka.md")).target, 11);
    });

    it("opens the note in a new tab", async () => {
      const { files, target } = await setup("0001-use-kafka.md");
      click(target.querySelector<HTMLButtonElement>(".ac-open-note")!);
      await vi.waitFor(() => expect(files.opened).toEqual([KAFKA]));
    });

    it("reveals the note in the file explorer", async () => {
      const { files, target } = await setup("0001-use-kafka.md");
      click(target.querySelector<HTMLButtonElement>(".ac-reveal")!);
      expect(files.revealed).toEqual([KAFKA]);
    });

    it("says so when the file explorer is not available", async () => {
      const { files, notifier, target } = await setup("0001-use-kafka.md");
      files.explorerAvailable = false;
      click(target.querySelector<HTMLButtonElement>(".ac-reveal")!);
      expect(notifier.messages).toContain("The file explorer is not available");
    });
  });

  describe("the unsaved-changes guard", () => {
    it("has none before an edit", async () => {
      expect((await setup("0001-use-kafka.md")).props.host.guard.hasUnsavedChanges()).toBe(false);
    });

    it("registers an edit", async () => {
      const { props, target } = await setup("0001-use-kafka.md");
      type(field.tags(target), "data");
      expect(props.host.guard.hasUnsavedChanges()).toBe(true);
    });

    describe("when the back button closes", () => {
      const closed = async () => {
        const loaded = await setup("0001-use-kafka.md");
        type(field.tags(loaded.target), "data");
        click(loaded.target.querySelector<HTMLButtonElement>("[aria-label='All decisions']")!);
        return loaded;
      };

      it("closes the editor", async () => {
        expect((await closed()).props.onclose).toHaveBeenCalledTimes(1);
      });

      it("keeps the edits, leaving the question to the guard", async () => {
        expect((await closed()).props.host.guard.hasUnsavedChanges()).toBe(true);
      });
    });

    describe("when the same tags are spaced differently", () => {
      const saved = async () => {
        const loaded = await setup("0001-use-kafka.md");
        type(field.tags(loaded.target), "a, b");
        click(field.save(loaded.target));
        await vi.waitFor(() => expect(loaded.notifier.messages).toContain("Decision saved"));
        return loaded;
      };

      it("is clean after saving", async () => {
        expect((await saved()).props.host.guard.hasUnsavedChanges()).toBe(false);
      });

      it("does not count as a change", async () => {
        const { props, target } = await saved();
        type(field.tags(target), "a,b,");
        expect(props.host.guard.hasUnsavedChanges()).toBe(false);
      });

      it("counts different tags as a change", async () => {
        const { props, target } = await saved();
        type(field.tags(target), "a, c");
        expect(props.host.guard.hasUnsavedChanges()).toBe(true);
      });
    });

    describe("when more is typed while the save runs", () => {
      const saving = async () => {
        const loaded = await setup("0001-use-kafka.md");
        const context = field.context(loaded.target);
        type(context, "Saved context");
        let release: () => void = () => {};
        const gate = new Promise<void>((resolve) => (release = resolve));
        const real = loaded.env.app.vault.process.bind(loaded.env.app.vault);
        loaded.env.app.vault.process = (async (file: { path: string }, fn: (data: string) => string) => {
          await gate;
          return real(file as never, fn);
        }) as never;
        click(field.save(loaded.target));
        type(context, "Saved context, and more typed during the save");
        release();
        await vi.waitFor(() => expect(loaded.notifier.messages).toContain("Decision saved"));
        return { ...loaded, context };
      };

      it("writes what was sent", async () => {
        expect((await saving()).env.vault.text(KAFKA)).toContain("Saved context\n");
      });

      it("keeps what was typed", async () => {
        expect((await saving()).context.value).toBe("Saved context, and more typed during the save");
      });

      it("counts it as unsaved", async () => {
        expect((await saving()).props.host.guard.hasUnsavedChanges()).toBe(true);
      });
    });
  });

  describe("when the file changes on disk", () => {
    const external = (loaded: Awaited<ReturnType<typeof setup>>, text: string) => async () => {
      await loaded.env.vault.seed(KAFKA, ADR.replace("Old context", text));
      await loaded.project.reload();
      flushSync();
    };

    describe("and the form is clean", () => {
      it("reloads silently", async () => {
        const loaded = await setup("0001-use-kafka.md");
        await external(loaded, "External 1")();
        expect(field.context(loaded.target).value).toBe("External 1");
      });

      it("shows no banner", async () => {
        const loaded = await setup("0001-use-kafka.md");
        await external(loaded, "External 1")();
        expect(loaded.target.querySelector(".ac-banner")).toBeNull();
      });
    });

    describe("and the form is dirty", () => {
      const dirty = async () => {
        const loaded = await setup("0001-use-kafka.md");
        type(field.context(loaded.target), "Mine");
        await external(loaded, "External 2")();
        return loaded;
      };

      it("shows a banner", async () => {
        expect((await dirty()).target.querySelector(".ac-banner")).not.toBeNull();
      });

      it("hides the banner on keep", async () => {
        const { target } = await dirty();
        click(target.querySelector<HTMLButtonElement>(".ac-keep")!);
        expect(target.querySelector(".ac-banner")).toBeNull();
      });

      it("keeps the user's text on keep", async () => {
        const { target } = await dirty();
        click(target.querySelector<HTMLButtonElement>(".ac-keep")!);
        expect(field.context(target).value).toBe("Mine");
      });

      it("takes the disk text on reload", async () => {
        const { target } = await dirty();
        click(target.querySelector<HTMLButtonElement>(".ac-reload")!);
        expect(field.context(target).value).toBe("External 2");
      });
    });
  });

  describe("when the file is deleted elsewhere", () => {
    const deleted = async () => {
      const loaded = await setup("0001-use-kafka.md");
      await loaded.env.vault.delete(loaded.env.vault.getFileByPath(KAFKA)!);
      await loaded.project.reload();
      return loaded;
    };

    it("says the decision no longer exists", async () => {
      expect((await deleted()).notifier.messages).toContain("That decision no longer exists");
    });

    it("closes", async () => {
      expect((await deleted()).props.onclose).toHaveBeenCalled();
    });
  });

  describe("when opened on a missing file", () => {
    it("closes", async () => {
      const { props } = await setup("0099-missing.md");
      await vi.waitFor(() => expect(props.onclose).toHaveBeenCalled());
    });
  });

  describe("when it is deleted and confirmed", () => {
    const deleted = async () => {
      const loaded = await setup("0001-use-kafka.md");
      type(field.tags(loaded.target), "data");
      click(loaded.target.querySelector<HTMLButtonElement>(".ac-delete")!);
      await vi.waitFor(() => expect(loaded.props.onclose).toHaveBeenCalled());
      return loaded;
    };

    it("asks first", async () => {
      expect((await deleted()).dialogs.confirmations[0]).toMatchObject({ title: "Delete this decision?", confirmText: "Delete" });
    });

    it("closes", async () => {
      expect((await deleted()).props.onclose).toHaveBeenCalled();
    });

    it("removes the file", async () => {
      expect((await deleted()).env.vault.getFileByPath(KAFKA)).toBeNull();
    });

    it("does not say it no longer exists", async () => {
      expect((await deleted()).notifier.messages).not.toContain("That decision no longer exists");
    });

    it("reports no unsaved changes", async () => {
      expect((await deleted()).props.host.guard.hasUnsavedChanges()).toBe(false);
    });
  });

  describe("when it is deleted and declined", () => {
    const declined = async () => {
      const loaded = await setup("0001-use-kafka.md");
      loaded.dialogs.confirmAnswer = false;
      click(loaded.target.querySelector<HTMLButtonElement>(".ac-delete")!);
      await vi.waitFor(() => expect(loaded.dialogs.confirmations).toHaveLength(1));
      return loaded;
    };

    it("keeps the file", async () => {
      expect((await declined()).env.vault.getFileByPath(KAFKA)).not.toBeNull();
    });

    it("keeps the editor open", async () => {
      expect((await declined()).props.onclose).not.toHaveBeenCalled();
    });
  });

  describe("when the delete fails", () => {
    const failed = async () => {
      const loaded = await setup("0001-use-kafka.md");
      // Remove the file behind the store's back so deleteAdr fails with "That decision no longer exists".
      await loaded.env.vault.delete(loaded.env.vault.getFileByPath(KAFKA)!);
      click(loaded.target.querySelector<HTMLButtonElement>(".ac-delete")!);
      await vi.waitFor(() => expect(loaded.notifier.messages).toContain("That decision no longer exists"));
      return loaded;
    };

    it("says why", async () => {
      expect((await failed()).notifier.messages).toContain("That decision no longer exists");
    });

    it("stays open", async () => {
      expect((await failed()).props.onclose).not.toHaveBeenCalled();
    });
  });

  describe("references to the decision", () => {
    it("lists a decision that supersedes this one", async () => {
      const { project, env, target } = await setup("0001-use-kafka.md");
      await env.vault.seed("P/decisions/0002-x.md", '---\nid: "0002"\ntitle: "Replace Kafka"\nsupersedes: "0001"\n---\n');
      await project.reload();
      flushSync();
      expect(target.querySelector(".ac-references")!.textContent).toContain("0002 Replace Kafka");
    });

    it("opens the Trade-offs tab from a trade-off reference", async () => {
      const note = { id: "t1", leftId: "performance", rightId: "security", decision: "", adrFileName: "0001-use-kafka.md" };
      const onnavigate = vi.fn();
      const { target } = await setup("0001-use-kafka.md", { "P/quality/characteristics.json": JSON.stringify({ items: [], tradeoffs: [note] }) }, { onnavigate });
      flushSync();
      click(target.querySelector<HTMLButtonElement>(".ac-references .ac-link")!);
      expect(onnavigate).toHaveBeenCalledWith("quality", null, "tradeoffs");
    });

    it("tolerates duplicate ids in project data", async () => {
      const risk = { id: "R-1", name: "Lag", adrIds: ["0001"] };
      const { target } = await setup("0001-use-kafka.md", { "P/risks/risks.json": JSON.stringify({ items: [risk, risk] }) });
      flushSync();
      expect(target.querySelectorAll(".ac-references .ac-list-row")).toHaveLength(2);
    });

    it("links the superseded decision to its record", async () => {
      const navigate = vi.fn();
      const pulsar = ADR.replace('id: "0001"', 'id: "0002"').replace("Use Kafka", "Use Pulsar").replace('supersedes: ""', 'supersedes: "0001"');
      const { target } = await setup("0002-use-pulsar.md", { "P/decisions/0002-use-pulsar.md": pulsar }, {}, navigationContext(navigate));
      await vi.waitFor(() => expect(target.querySelector(".ac-open-link")).not.toBeNull());
      click(target.querySelector<HTMLButtonElement>(".ac-open-link")!);
      expect(navigate).toHaveBeenCalledWith("decisions", "0001-use-kafka.md");
    });
  });
});

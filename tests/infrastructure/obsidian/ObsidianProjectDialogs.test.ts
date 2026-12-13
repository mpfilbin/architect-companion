// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { FolderSuggestModal } from "../../../src/infrastructure/obsidian/FolderSuggestModal";
import { ObsidianDialogs } from "../../../src/infrastructure/obsidian/ObsidianDialogs";
import { makeApp } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

describe("The Obsidian project dialogs", () => {
  describe("when asked for a new project", () => {
    it("makes it where the dialog was filled in, then reports its folder", async () => {
      const env = makeApp();
      const create = vi.fn(async () => "Ledger");
      const onCreated = vi.fn();
      new ObsidianDialogs(env.app).newProject({ create, onCreated });
      settingNamed("Name").texts[0].change("Ledger");
      await settingNamed("Create").buttons[0].click();
      expect([create.mock.calls, onCreated.mock.calls]).toEqual([[["/", "Ledger", ""]], [["Ledger"]]]);
    });
  });

  describe("when asked to make a folder a project", () => {
    it("first asks which folder", async () => {
      const env = makeApp();
      new ObsidianDialogs(env.app).initProject({ initialize: vi.fn(async () => "Work"), onCreated: vi.fn() });
      expect(modals.at(-1)).toBeInstanceOf(FolderSuggestModal);
    });

    it("then asks for its name, and initializes the chosen folder", async () => {
      const env = makeApp();
      await env.vault.createFolder("Work");
      const initialize = vi.fn(async () => "Work");
      const onCreated = vi.fn();
      new ObsidianDialogs(env.app).initProject({ initialize, onCreated });
      (modals.at(-1) as FolderSuggestModal).choose("Work");
      await settingNamed("Initialize").buttons[0].click();
      expect([initialize.mock.calls, onCreated.mock.calls]).toEqual([[["Work", "Work", ""]], [["Work"]]]);
    });
  });
});

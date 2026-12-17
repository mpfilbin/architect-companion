import { describe, expect, it, vi } from "vitest";
import { resolveSaveOutside, suggestedName } from "../../../src/infrastructure/obsidian/external-saver";

function environment(options: { chosen?: { canceled: boolean; filePath?: string }; writeError?: Error } = {}) {
  const showSaveDialog = vi.fn(async (_options: Record<string, unknown>) => options.chosen ?? { canceled: false, filePath: "/Users/me/out/report.pdf" });
  const writeFile = vi.fn(async (_path: string, _data: unknown) => {
    if (options.writeError) throw options.writeError;
  });
  const load = (id: string): unknown => {
    if (id === "electron") return { remote: { dialog: { showSaveDialog } } };
    if (id === "fs") return { promises: { writeFile } };
    return undefined;
  };
  return { showSaveDialog, writeFile, load };
}

describe("Finding how to save outside the vault", () => {
  describe("when the Electron dialog or Node's fs is not there", () => {
    it("is null when neither is", () => {
      expect(resolveSaveOutside(() => undefined)).toBeNull();
    });

    it("is null when only fs is", () => {
      expect(resolveSaveOutside((id) => (id === "fs" ? { promises: { writeFile: vi.fn() } } : undefined))).toBeNull();
    });

    it("is null when only the dialog is", () => {
      expect(resolveSaveOutside((id) => (id === "electron" ? { remote: { dialog: { showSaveDialog: vi.fn() } } } : undefined))).toBeNull();
    });

    it("is null when require throws", () => {
      expect(resolveSaveOutside(() => { throw new Error("no require"); })).toBeNull();
    });
  });

  describe("when the dialog is on @electron/remote", () => {
    it("finds it", () => {
      const load = (id: string): unknown => (id === "@electron/remote" ? { dialog: { showSaveDialog: vi.fn() } } : id === "fs" ? { promises: { writeFile: vi.fn() } } : undefined);
      expect(resolveSaveOutside(load)).not.toBeNull();
    });
  });
});

describe("Saving text outside the vault", () => {
  const save = () => {
    const env = environment({ chosen: { canceled: false, filePath: "/Users/me/out/Architecture report.md" } });
    const result = resolveSaveOutside(env.load)!({ defaultName: "Architecture report.md", filters: [{ name: "Markdown", extensions: ["md"] }], data: "# Report\n" });
    return { env, result };
  };

  it("reports where the file was saved", async () => {
    expect(await save().result).toEqual({ status: "saved", path: "/Users/me/out/Architecture report.md" });
  });

  it("asks where to save with the file name and filter", async () => {
    const { env, result } = save();
    await result;
    expect(env.showSaveDialog).toHaveBeenCalledWith({
      defaultPath: "Architecture report.md",
      filters: [{ name: "Markdown", extensions: ["md"] }],
      properties: ["showOverwriteConfirmation", "createDirectory"],
    });
  });

  it("writes the text to the path chosen", async () => {
    const { env, result } = save();
    await result;
    expect(env.writeFile).toHaveBeenCalledWith("/Users/me/out/Architecture report.md", "# Report\n");
  });
});

describe("Saving binary data outside the vault", () => {
  const save = async () => {
    const env = environment();
    await resolveSaveOutside(env.load)!({ defaultName: "r.pdf", data: new Uint8Array([37, 80, 68, 70]).buffer });
    return env;
  };

  it("writes the data as bytes", async () => {
    expect((await save()).writeFile.mock.calls[0][1]).toBeInstanceOf(Uint8Array);
  });

  it("writes the same bytes", async () => {
    expect([...((await save()).writeFile.mock.calls[0][1] as Uint8Array)]).toEqual([37, 80, 68, 70]);
  });

  it("offers no filters when none are given", async () => {
    expect((await save()).showSaveDialog.mock.calls[0][0].filters).toEqual([]);
  });
});

describe("Cancelling the save dialog", () => {
  describe.each([
    ["the dialog is cancelled", { canceled: true, filePath: "/x" }],
    ["it returns no path", { canceled: false }],
    ["it returns an empty path", { canceled: false, filePath: "" }],
  ])("when %s", (_case, chosen) => {
    it("reports that it was cancelled", async () => {
      const env = environment({ chosen });
      expect(await resolveSaveOutside(env.load)!({ defaultName: "a.svg", data: "<svg/>" })).toEqual({ status: "cancelled" });
    });

    it("writes nothing", async () => {
      const env = environment({ chosen });
      await resolveSaveOutside(env.load)!({ defaultName: "a.svg", data: "<svg/>" });
      expect(env.writeFile).not.toHaveBeenCalled();
    });
  });
});

describe("Choosing where to write", () => {
  const save = async () => {
    const env = environment({ chosen: { canceled: false, filePath: "/Users/me/chosen.svg" } });
    await resolveSaveOutside(env.load)!({ defaultName: "../../etc/passwd", data: "x" });
    return env;
  };

  it("suggests only the last segment of the name", async () => {
    expect((await save()).showSaveDialog.mock.calls[0][0].defaultPath).toBe("passwd");
  });

  it("writes only the path the dialog returned, whatever the file name says", async () => {
    expect((await save()).writeFile.mock.calls.map((call) => call[0])).toEqual(["/Users/me/chosen.svg"]);
  });
});

describe("Failing to write", () => {
  it("explains the failed write", async () => {
    const env = environment({ writeError: new Error("EACCES: permission denied") });
    await expect(resolveSaveOutside(env.load)!({ defaultName: "a.svg", data: "x" })).rejects.toThrow("Could not save the file: EACCES: permission denied");
  });
});

describe("Suggesting a file name", () => {
  it.each([
    ["sketches/exports/board.tldr.svg", "board.tldr.svg", "keeps the last segment"],
    ["a\\b\\c.png", "c.png", "keeps the last segment of a Windows path"],
    ['we:ird*"name?.svg', "we_ird__name_.svg", "replaces characters no file name may hold"],
    ["a\u0001b.svg", "a_b.svg", "replaces control characters"],
    ["..hidden", "hidden", "drops leading dots"],
    ["dir/", "export", "falls back to export when the last segment is empty"],
    ["", "export", "falls back to export for an empty name"],
  ])("for %j gives %j, which %s", (input, name) => {
    expect(suggestedName(input)).toBe(name);
  });
});

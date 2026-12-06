import { describe, expect, it, vi } from "vitest";
import { resolveSaveOutside, suggestedName } from "../../src/services/save-outside";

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

describe("resolveSaveOutside", () => {
  it("is null where the Electron dialog or Node's fs is not there", () => {
    expect(resolveSaveOutside(() => undefined)).toBeNull();
    expect(resolveSaveOutside((id) => (id === "fs" ? { promises: { writeFile: vi.fn() } } : undefined))).toBeNull();
    expect(resolveSaveOutside((id) => (id === "electron" ? { remote: { dialog: { showSaveDialog: vi.fn() } } } : undefined))).toBeNull();
    expect(resolveSaveOutside(() => { throw new Error("no require"); })).toBeNull();
  });

  it("finds the dialog on @electron/remote too", () => {
    const load = (id: string): unknown => (id === "@electron/remote" ? { dialog: { showSaveDialog: vi.fn() } } : id === "fs" ? { promises: { writeFile: vi.fn() } } : undefined);
    expect(resolveSaveOutside(load)).not.toBeNull();
  });

  it("asks where to save with the file name and filter, then writes text there", async () => {
    const env = environment({ chosen: { canceled: false, filePath: "/Users/me/out/Architecture report.md" } });
    const result = await resolveSaveOutside(env.load)!({ defaultName: "Architecture report.md", filters: [{ name: "Markdown", extensions: ["md"] }], data: "# Report\n" });
    expect(result).toEqual({ status: "saved", path: "/Users/me/out/Architecture report.md" });
    expect(env.showSaveDialog).toHaveBeenCalledWith({
      defaultPath: "Architecture report.md",
      filters: [{ name: "Markdown", extensions: ["md"] }],
      properties: ["showOverwriteConfirmation", "createDirectory"],
    });
    expect(env.writeFile).toHaveBeenCalledWith("/Users/me/out/Architecture report.md", "# Report\n");
  });

  it("writes binary data as bytes", async () => {
    const env = environment();
    await resolveSaveOutside(env.load)!({ defaultName: "r.pdf", data: new Uint8Array([37, 80, 68, 70]).buffer });
    const written = env.writeFile.mock.calls[0][1] as Uint8Array;
    expect(written).toBeInstanceOf(Uint8Array);
    expect([...written]).toEqual([37, 80, 68, 70]);
    expect(env.showSaveDialog.mock.calls[0][0].filters).toEqual([]);
  });

  it("writes nothing when the dialog is cancelled or returns no path", async () => {
    for (const chosen of [{ canceled: true, filePath: "/x" }, { canceled: false }, { canceled: false, filePath: "" }]) {
      const env = environment({ chosen });
      expect(await resolveSaveOutside(env.load)!({ defaultName: "a.svg", data: "<svg/>" })).toEqual({ status: "cancelled" });
      expect(env.writeFile).not.toHaveBeenCalled();
    }
  });

  it("writes only the path the dialog returned, whatever the file name says", async () => {
    const env = environment({ chosen: { canceled: false, filePath: "/Users/me/chosen.svg" } });
    await resolveSaveOutside(env.load)!({ defaultName: "../../etc/passwd", data: "x" });
    expect(env.showSaveDialog.mock.calls[0][0].defaultPath).toBe("passwd");
    expect(env.writeFile.mock.calls.map((call) => call[0])).toEqual(["/Users/me/chosen.svg"]);
  });

  it("explains a failed write", async () => {
    const env = environment({ writeError: new Error("EACCES: permission denied") });
    await expect(resolveSaveOutside(env.load)!({ defaultName: "a.svg", data: "x" })).rejects.toThrow("Could not save the file: EACCES: permission denied");
  });
});

describe("suggestedName", () => {
  it("keeps the last segment, drops characters no file name may hold and leading dots, and never returns nothing", () => {
    expect(suggestedName("sketches/exports/board.tldr.svg")).toBe("board.tldr.svg");
    expect(suggestedName("a\\b\\c.png")).toBe("c.png");
    expect(suggestedName('we:ird*"name?.svg')).toBe("we_ird__name_.svg");
    expect(suggestedName("..hidden")).toBe("hidden");
    expect(suggestedName("dir/")).toBe("export");
    expect(suggestedName("")).toBe("export");
    expect(suggestedName("a\u0001b.svg")).toBe("a_b.svg");
  });
});

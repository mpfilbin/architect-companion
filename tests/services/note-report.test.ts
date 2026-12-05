import { describe, expect, it, vi } from "vitest";
import { noteToBlocks } from "../../src/domain/note-markdown";
import { pngHeader } from "../support/png";
import { IMAGE_MAX_BYTES, placeholderFor, renderNoteBlocks, type NoteFile, type NoteRenderContext } from "../../src/services/note-report";

describe("placeholderFor", () => {
  it("names the embed that was left out", () => {
    expect(placeholderFor("pic.png")).toBe("Embedded: pic.png (not included)");
  });
});

const file = (path: string, size = 10): NoteFile => {
  const name = path.split("/").pop()!;
  const dot = name.indexOf(".");
  return { path, name, extension: dot >= 0 ? name.slice(dot + 1) : "", size };
};

function ctx(overrides: Partial<NoteRenderContext> = {}): NoteRenderContext {
  const files: Record<string, NoteFile> = {
    "context.puml": file("P/diagrams/context.puml"),
    "flow.mmd": file("P/diagrams/flow.mmd"),
    "pic.png": file("P/notes/pic.png"),
    "big.png": file("P/notes/big.png", IMAGE_MAX_BYTES + 1),
    "sketch.tldr": file("P/sketches/sketch.tldr"),
    "draw.excalidraw.md": file("P/sketches/draw.excalidraw.md"),
    "board.excalidraw": file("P/diagrams/board.excalidraw"),
    "Other": file("P/notes/Other.md"),
  };
  return {
    resolve: (target) => files[target] ?? null,
    readText: async (f) => (f.name === "sketch.tldr" ? '{"document":{}}' : `source of ${f.name}`),
    readBinary: async () => new Uint8Array([137, 80, 78, 71]).buffer,
    mermaidSvg: async (source) => `<svg>${source}</svg>`,
    kroki: { enabled: true, svg: async (type, source) => `<svg>${type}:${source}</svg>` },
    tldrawPng: async () => new Uint8Array([1, 2, 3]).buffer,
    ...overrides,
  };
}

const url = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

describe("renderNoteBlocks", () => {
  it("renders diagram fences: Mermaid locally, others through Kroki", async () => {
    const blocks = await renderNoteBlocks(
      [{ kind: "diagram", type: "mermaid", source: "flowchart LR" }, { kind: "diagram", type: "plantuml", source: "@startuml\n@enduml" }],
      "P/notes/N.md",
      ctx(),
    );
    expect(blocks).toEqual([
      { kind: "image", alt: "mermaid diagram", url: url("<svg>flowchart LR</svg>"), embed: null, lang: "mermaid", source: "flowchart LR" },
      { kind: "image", alt: "plantuml diagram", url: url("<svg>plantuml:@startuml\n@enduml</svg>"), embed: null, lang: "plantuml", source: "@startuml\n@enduml" },
    ]);
  });

  it("falls back to source when Kroki is off or rendering fails", async () => {
    const [off] = await renderNoteBlocks([{ kind: "diagram", type: "d2", source: "a -> b" }], "P/notes/N.md", ctx({ kroki: { enabled: false, svg: vi.fn() } }));
    expect(off).toMatchObject({ kind: "image", url: null, source: "a -> b" });
    const [failed] = await renderNoteBlocks([{ kind: "diagram", type: "mermaid", source: "x" }], "P/notes/N.md", ctx({ mermaidSvg: async () => { throw new Error("bad"); } }));
    expect(failed).toMatchObject({ kind: "image", url: null });
  });

  it("renders embedded diagram files by their type", async () => {
    const blocks = await renderNoteBlocks([{ kind: "embed", target: "context.puml", name: "context.puml" }, { kind: "embed", target: "flow.mmd", name: "flow.mmd" }], "P/notes/N.md", ctx());
    expect(blocks[0]).toMatchObject({ kind: "image", lang: "plantuml", url: url("<svg>plantuml:source of context.puml</svg>") });
    expect(blocks[1]).toMatchObject({ kind: "image", lang: "mermaid", url: url("<svg>source of flow.mmd</svg>") });
  });

  it("embeds vault images as data URLs, with a cap", async () => {
    const [pic, big] = await renderNoteBlocks([{ kind: "embed", target: "pic.png", name: "pic.png" }, { kind: "embed", target: "big.png", name: "big.png" }], "P/notes/N.md", ctx());
    expect(pic).toEqual({ kind: "picture", alt: "pic.png", url: "data:image/png;base64,iVBORw==", placeholder: "Embedded: pic.png (not included)" });
    expect(big).toEqual({ kind: "picture", alt: "big.png", url: null, placeholder: "Image too large for the PDF (over 512 KB): big.png" });
  });

  it("renders tldraw sketches as PNG, or a placeholder without a renderer", async () => {
    const embeds = [{ kind: "embed" as const, target: "sketch.tldr", name: "sketch.tldr" }];
    expect((await renderNoteBlocks(embeds, "P/notes/N.md", ctx())).map((b) => b.kind === "picture" && b.url)).toEqual(["data:image/png;base64,AQID"]);
    expect((await renderNoteBlocks(embeds, "P/notes/N.md", ctx({ tldrawPng: null }))).map((b) => b.kind === "picture" && b.url)).toEqual([null]);
  });

  it("draws an .excalidraw diagram file through Kroki only, and leaves plugin drawings as placeholders", async () => {
    const embeds = ["board.excalidraw", "draw.excalidraw.md"].map((name) => ({ kind: "embed" as const, target: name, name }));
    const pictures = async (overrides?: Partial<NoteRenderContext>) => (await renderNoteBlocks(embeds, "P/notes/N.md", ctx(overrides))).map((b) => b.kind === "picture" && b.url);
    expect(await pictures()).toEqual([url("<svg>excalidraw:source of board.excalidraw</svg>"), null]);
    expect(await pictures({ kroki: { enabled: false, svg: vi.fn() } })).toEqual([null, null]);
  });

  it("sizes a tldraw PNG at the sketch's 1x size (half its pixels)", async () => {
    const [block] = await renderNoteBlocks([{ kind: "embed", target: "sketch.tldr", name: "sketch.tldr" }], "P/notes/N.md", ctx({ tldrawPng: async () => pngHeader(1200, 800) }));
    expect(block).toMatchObject({ kind: "picture", width: 600, height: 400 });
    expect((block as { url: string }).url.startsWith("data:image/png;base64,")).toBe(true);
  });

  it("passes the sketch's snapshot to the PNG renderer, and shows the placeholder when it gives nothing", async () => {
    const tldrawPng = vi.fn(async () => null);
    const [block] = await renderNoteBlocks([{ kind: "embed", target: "sketch.tldr", name: "sketch.tldr" }], "P/notes/N.md", ctx({ tldrawPng }));
    expect(tldrawPng).toHaveBeenCalledWith({ document: {} });
    expect(block).toEqual({ kind: "picture", alt: "sketch.tldr", url: null, placeholder: "Embedded: sketch.tldr (not included)" });
  });

  it("does not include embedded notes, remote images, or unknown targets", async () => {
    const blocks = await renderNoteBlocks(
      [
        { kind: "embed", target: "Other", name: "Other" },
        { kind: "embed", target: "https://example.com/x.png", name: "x" },
        { kind: "embed", target: "missing.png", name: "missing.png" },
      ],
      "P/notes/N.md",
      ctx(),
    );
    expect(blocks.map((b) => b.kind === "picture" && b.url)).toEqual([null, null, null]);
    expect(blocks.map((b) => b.kind === "picture" && b.placeholder)).toEqual([
      "Embedded: Other (not included)", "Embedded: x (not included)", "Embedded: missing.png (not included)",
    ]);
  });
});

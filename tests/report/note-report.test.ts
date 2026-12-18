import { describe, expect, it, vi } from "vitest";
import { pngHeader } from "../support/png";
import { IMAGE_MAX_BYTES, placeholderFor, renderNoteBlocks, type NoteRenderContext } from "../../src/report/note-report";
import type { NoteFile } from "../../src/report/ports/LinkedFiles";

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
const render = (blocks: Parameters<typeof renderNoteBlocks>[0], overrides: Partial<NoteRenderContext> = {}) => renderNoteBlocks(blocks, "P/notes/N.md", ctx(overrides));
const embed = (target: string, name = target) => ({ kind: "embed" as const, target, name });
const urls = async (blocks: ReturnType<typeof render>) => (await blocks).map((b) => b.kind === "picture" && b.url);

describe("Naming an embed that was left out", () => {
  it("names it in the placeholder", () => {
    expect(placeholderFor("pic.png")).toBe("Embedded: pic.png (not included)");
  });
});

describe("Rendering a diagram fence", () => {
  describe("when the diagram is Mermaid", () => {
    it("renders it locally", async () => {
      expect(await render([{ kind: "diagram", type: "mermaid", source: "flowchart LR" }])).toEqual([
        { kind: "image", alt: "mermaid diagram", url: url("<svg>flowchart LR</svg>"), embed: null, lang: "mermaid", source: "flowchart LR" },
      ]);
    });
  });

  describe("when the diagram is another type", () => {
    it("renders it through Kroki", async () => {
      expect(await render([{ kind: "diagram", type: "plantuml", source: "@startuml\n@enduml" }])).toEqual([
        { kind: "image", alt: "plantuml diagram", url: url("<svg>plantuml:@startuml\n@enduml</svg>"), embed: null, lang: "plantuml", source: "@startuml\n@enduml" },
      ]);
    });
  });

  describe("when Kroki is off", () => {
    it("falls back to the source", async () => {
      const [block] = await render([{ kind: "diagram", type: "d2", source: "a -> b" }], { kroki: { enabled: false, svg: vi.fn() } });
      expect(block).toMatchObject({ kind: "image", url: null, source: "a -> b" });
    });
  });

  describe("when rendering fails", () => {
    it("falls back to having no image", async () => {
      const [block] = await render([{ kind: "diagram", type: "mermaid", source: "x" }], { mermaidSvg: async () => { throw new Error("bad"); } });
      expect(block).toMatchObject({ kind: "image", url: null });
    });
  });
});

describe("Rendering an embedded diagram file", () => {
  it("renders a PlantUML file through Kroki", async () => {
    expect((await render([embed("context.puml")]))[0]).toMatchObject({ kind: "image", lang: "plantuml", url: url("<svg>plantuml:source of context.puml</svg>") });
  });

  it("renders a Mermaid file locally", async () => {
    expect((await render([embed("flow.mmd")]))[0]).toMatchObject({ kind: "image", lang: "mermaid", url: url("<svg>source of flow.mmd</svg>") });
  });
});

describe("Embedding a vault image", () => {
  it("embeds a small image as a data URL", async () => {
    expect((await render([embed("pic.png")]))[0]).toEqual({ kind: "picture", alt: "pic.png", url: "data:image/png;base64,iVBORw==", placeholder: "Embedded: pic.png (not included)" });
  });

  it("leaves out an image over the cap, saying why", async () => {
    expect((await render([embed("big.png")]))[0]).toEqual({ kind: "picture", alt: "big.png", url: null, placeholder: "Image too large for the PDF (over 512 KB): big.png" });
  });
});

describe("Rendering a tldraw sketch", () => {
  describe("when there is a renderer", () => {
    it("renders it as a PNG", async () => {
      expect(await urls(render([embed("sketch.tldr")]))).toEqual(["data:image/png;base64,AQID"]);
    });

    it("sizes the PNG at the sketch's 1x size, half its pixels", async () => {
      const [block] = await render([embed("sketch.tldr")], { tldrawPng: async () => pngHeader(1200, 800) });
      expect(block).toMatchObject({ kind: "picture", width: 600, height: 400 });
    });

    it("makes the picture a PNG data URL", async () => {
      const [block] = await render([embed("sketch.tldr")], { tldrawPng: async () => pngHeader(1200, 800) });
      expect((block as { url: string }).url.startsWith("data:image/png;base64,")).toBe(true);
    });

    it("passes the sketch's snapshot to the renderer", async () => {
      const tldrawPng = vi.fn(async () => null);
      await render([embed("sketch.tldr")], { tldrawPng });
      expect(tldrawPng).toHaveBeenCalledWith({ document: {} });
    });

    it("shows the placeholder when the renderer gives nothing", async () => {
      const [block] = await render([embed("sketch.tldr")], { tldrawPng: async () => null });
      expect(block).toEqual({ kind: "picture", alt: "sketch.tldr", url: null, placeholder: "Embedded: sketch.tldr (not included)" });
    });
  });

  describe("when there is no renderer", () => {
    it("shows a placeholder", async () => {
      expect(await urls(render([embed("sketch.tldr")], { tldrawPng: null }))).toEqual([null]);
    });
  });
});

describe("Rendering an Excalidraw drawing", () => {
  const embeds = [embed("board.excalidraw"), embed("draw.excalidraw.md")];

  describe("when Kroki is on", () => {
    it("draws an .excalidraw diagram file through Kroki", async () => {
      expect((await urls(render(embeds)))[0]).toBe(url("<svg>excalidraw:source of board.excalidraw</svg>"));
    });

    it("leaves a plugin drawing as a placeholder", async () => {
      expect((await urls(render(embeds)))[1]).toBeNull();
    });
  });

  describe("when Kroki is off", () => {
    it("leaves both as placeholders", async () => {
      expect(await urls(render(embeds, { kroki: { enabled: false, svg: vi.fn() } }))).toEqual([null, null]);
    });
  });
});

describe("Leaving out what is not included", () => {
  const blocks = () => render([embed("Other"), embed("https://example.com/x.png", "x"), embed("missing.png")]);

  it("includes no image for an embedded note, a remote image or an unknown target", async () => {
    expect(await urls(blocks())).toEqual([null, null, null]);
  });

  it("names each in its placeholder", async () => {
    expect((await blocks()).map((b) => b.kind === "picture" && b.placeholder)).toEqual([
      "Embedded: Other (not included)", "Embedded: x (not included)", "Embedded: missing.png (not included)",
    ]);
  });
});

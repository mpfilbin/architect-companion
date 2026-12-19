import { describe, expect, it } from "vitest";
import { importsOf, isPlatform, resolve, violations, zoneOf } from "./boundaries";

const file = (path: string, text: string) => ({ file: path, text });

describe("Placing a file in a zone", () => {
  it.each([
    ["main.ts", "entry"],
    ["composition/compose.ts", "entry"],
    ["infrastructure/obsidian/VaultFileSystem.ts", "infrastructure"],
    ["storage/ProjectStore.ts", "legacy-adapter"],
    ["kernel/ports/FileSystem.ts", "ports"],
    ["decisions/ports/DecisionRepository.ts", "ports"],
    ["domain/adr.ts", "pure"],
    ["kernel/slug.ts", "pure"],
    ["decisions/model/adr.ts", "pure"],
    ["ui/state.ts", "app"],
    ["decisions/screens/DecisionsModule.svelte", "app"],
  ])("puts %s in %s", (path, zone) => {
    expect(zoneOf(path)).toBe(zone);
  });
});

describe("Recognising a platform package", () => {
  it.each(["obsidian", "electron", "react", "react-dom/client", "tldraw", "tldraw/tldraw.css", "@tldraw/assets/imports", "@codemirror/view", "node:fs", "fs"])("counts %s", (specifier) => {
    expect(isPlatform(specifier)).toBe(true);
  });

  it.each(["svelte", "svelte/store", "obsidian-extra"])("does not count %s", (specifier) => {
    expect(isPlatform(specifier)).toBe(false);
  });
});

describe("Reading a file's imports", () => {
  it("finds named, default, side-effect and re-exported imports", () => {
    const text = 'import { a } from "./a";\nimport b from "b";\nimport "c.css";\nexport { d } from "./d";\n';
    expect(importsOf(text).map((entry) => entry.specifier)).toEqual(["./a", "b", "c.css", "./d"]);
  });

  it("finds an import spread over several lines", () => {
    expect(importsOf('import {\n  a,\n  b,\n} from "./ab";\n')).toEqual([{ specifier: "./ab", typeOnly: false }]);
  });

  it("marks a type-only import", () => {
    expect(importsOf('import type { A } from "./a";\n')).toEqual([{ specifier: "./a", typeOnly: true }]);
  });

  it("ignores exports that import nothing", () => {
    expect(importsOf('export const a = "./a";\nexport function b() {}\n')).toEqual([]);
  });
});

describe("Resolving a relative import", () => {
  it("returns the target's path under src without its extension", () => {
    expect(resolve("ui/diagrams/DiagramEditor.svelte", "../../domain/diagram.ts")).toBe("domain/diagram");
  });

  it("returns nothing for a package", () => {
    expect(resolve("ui/state.ts", "svelte/store")).toBeUndefined();
  });
});

describe("Finding violations", () => {
  describe("when a pure file imports obsidian", () => {
    it("reports a platform violation", () => {
      expect(violations([file("domain/adr.ts", 'import { App } from "obsidian";')])).toEqual(["platform: domain/adr.ts -> obsidian"]);
    });
  });

  describe("when a pure file imports svelte", () => {
    it("reports a purity violation", () => {
      expect(violations([file("decisions/model/adr.ts", 'import { writable } from "svelte/store";')])).toEqual(["pure: decisions/model/adr.ts -> svelte/store"]);
    });
  });

  describe("when a pure file imports UI code", () => {
    it("reports a purity violation", () => {
      expect(violations([file("domain/adr.ts", 'import { x } from "../ui/state";')])).toEqual(["pure: domain/adr.ts -> ui/state"]);
    });
  });

  describe("when UI code imports an adapter", () => {
    it("reports a concrete dependency, type-only or not", () => {
      expect(violations([file("ui/state.ts", 'import type { ProjectStore } from "../storage/ProjectStore";')])).toEqual(["concrete: ui/state.ts -> storage/ProjectStore"]);
    });
  });

  describe("when the composition root imports adapters and obsidian", () => {
    it("reports nothing", () => {
      expect(violations([file("composition/compose.ts", 'import { Plugin } from "obsidian";\nimport { VaultFileSystem } from "../infrastructure/obsidian/VaultFileSystem";')])).toEqual([]);
    });
  });

  describe("when an adapter imports obsidian and a port", () => {
    it("reports nothing", () => {
      expect(violations([file("infrastructure/obsidian/VaultFileSystem.ts", 'import type { App } from "obsidian";\nimport type { FileSystem } from "../../kernel/ports/FileSystem";')])).toEqual([]);
    });
  });

  describe("when a port imports a type from the kernel", () => {
    it("reports nothing", () => {
      expect(violations([file("kernel/ports/FileSystem.ts", 'import type { Path } from "../paths";\nexport interface FileSystem {}')])).toEqual([]);
    });
  });

  describe("when a port imports a value", () => {
    it("reports that ports hold types only", () => {
      expect(violations([file("kernel/ports/FileSystem.ts", 'import { slug } from "../slug";')])).toEqual(["ports-type-only: kernel/ports/FileSystem.ts -> kernel/slug"]);
    });
  });

  describe("when a port exports a value", () => {
    it("reports that ports hold types only", () => {
      expect(violations([file("kernel/ports/Clock.ts", "export const clock = () => new Date();")])).toEqual(["ports-type-only: kernel/ports/Clock.ts -> value export"]);
    });
  });

  describe("when a port imports screen code", () => {
    it("reports a purity violation", () => {
      expect(violations([file("decisions/ports/Repo.ts", 'import type { X } from "../screens/X";')])).toEqual(["pure: decisions/ports/Repo.ts -> decisions/screens/X"]);
    });
  });
});

describe("Reaching into a published module", () => {
  const index = () => file("decisions/index.ts", "");

  describe("when a screen imports the module's index", () => {
    it.each(["../../decisions", "../../decisions/index"])("allows %s", (specifier) => {
      expect(violations([index(), file("risks/screens/R.svelte", `import { X } from "${specifier}";`)])).toEqual([]);
    });
  });

  describe("when a screen imports past the index", () => {
    it.each(["model/adr", "screens/DecisionsModule.svelte", "ports/Repo"])("reports an import of %s", (path) => {
      expect(violations([index(), file("risks/screens/R.svelte", `import type { X } from "../../decisions/${path}";`)])).toHaveLength(1);
    });
  });

  describe("when pure code imports the module's model", () => {
    it("allows it", () => {
      expect(violations([index(), file("domain/report.ts", 'import { X } from "../decisions/model/adr";')])).toEqual([]);
    });
  });

  describe("when pure code imports the module's screens", () => {
    it("reports it as reaching into the module", () => {
      expect(violations([index(), file("domain/report.ts", 'import { X } from "../decisions/screens/X";')])).toContain("module: domain/report.ts -> decisions/screens/X");
    });
  });

  describe("when the composition root imports past the index", () => {
    it("allows it", () => {
      expect(violations([index(), file("composition/compose.ts", 'import X from "../decisions/screens/X.svelte";')])).toEqual([]);
    });
  });

  describe("when the folder has no index", () => {
    it("allows an import of its files", () => {
      expect(violations([file("ui/state.ts", 'import { X } from "../report/note-report";')])).toEqual([]);
    });
  });
});

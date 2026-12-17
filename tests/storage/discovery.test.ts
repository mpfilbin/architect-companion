import { beforeEach, describe, expect, it } from "vitest";
import { findProjects, isProject } from "../../src/storage/discovery";
import { InMemoryFileSystem } from "../support/doubles/InMemoryFileSystem";

describe("Telling whether a folder is a project", () => {
  const files = new InMemoryFileSystem().seed("Work/Ledger/architect.json", "{}").seed("Notes/readme.md", "# hi");

  it("is true for a folder holding the project file", () => {
    expect(isProject(files, "Work/Ledger")).toBe(true);
  });

  it("is false for a folder without it", () => {
    expect(isProject(files, "Notes")).toBe(false);
  });

  it("is false for a folder that is not there", () => {
    expect(isProject(files, "Gone")).toBe(false);
  });
});

describe("Finding projects in a vault", () => {
  describe("when the vault has projects, a broken one and other folders", () => {
    let projects: Awaited<ReturnType<typeof findProjects>>;

    beforeEach(async () => {
      const files = new InMemoryFileSystem()
        .seed("Work/Zeta/architect.json", JSON.stringify({ name: "Zeta platform" }))
        .seed("Alpha/architect.json", JSON.stringify({ name: "Alpha" }))
        .seed("Broken/architect.json", "{ nope")
        .seed("architect.json", "{}")
        .seed("Notes/readme.md", "# hi");
      projects = await findProjects(files);
    });

    it("finds every folder with architect.json below the root, sorted by path", () => {
      expect(projects.map((p) => p.path)).toEqual(["Alpha", "Broken", "Work/Zeta"]);
    });

    it("takes each name from the file", () => {
      expect(projects.find((p) => p.path === "Work/Zeta")?.name).toBe("Zeta platform");
    });

    it("names a project whose file cannot be read after its folder", () => {
      expect(projects.find((p) => p.path === "Broken")?.name).toBe("Broken");
    });
  });
});

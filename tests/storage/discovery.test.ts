import { beforeEach, describe, expect, it } from "vitest";
import { findProjects } from "../../src/storage/discovery";
import { FakeVault, seedProject } from "../support/vault";

describe("Finding projects in a vault", () => {
  describe("when the vault has projects, a broken one and other folders", () => {
    let projects: Awaited<ReturnType<typeof findProjects>>;

    beforeEach(async () => {
      const vault = new FakeVault();
      await seedProject(vault, "Work/Zeta", "Zeta platform");
      await seedProject(vault, "Alpha", "Alpha");
      await vault.seed("Broken/architect.json", "{ nope");
      await vault.seed("architect.json", "{}");
      await vault.seed("Notes/readme.md", "# hi");
      projects = await findProjects(vault as never);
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

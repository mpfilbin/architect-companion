import { describe, expect, it } from "vitest";
import { findProjects } from "../../src/storage/discovery";
import { FakeVault, seedProject } from "../support/vault";

describe("findProjects", () => {
  it("finds every folder with architect.json, sorted, with names from the file", async () => {
    const vault = new FakeVault();
    await seedProject(vault, "Work/Zeta", "Zeta platform");
    await seedProject(vault, "Alpha", "Alpha");
    await vault.seed("Broken/architect.json", "{ nope");
    await vault.seed("architect.json", "{}");
    await vault.seed("Notes/readme.md", "# hi");
    expect(await findProjects(vault as never)).toEqual([
      { path: "Alpha", name: "Alpha" },
      { path: "Broken", name: "Broken" },
      { path: "Work/Zeta", name: "Zeta platform" },
    ]);
  });
});

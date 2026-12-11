import { describe, expect, it } from "vitest";
import { pathTaken } from "../../src/storage/path-taken";
import { InMemoryFileSystem } from "../support/doubles/InMemoryFileSystem";

const vault = () => new InMemoryFileSystem().seed("Projects/Payments/architect.json", "{}");

describe("Checking whether a path is taken", () => {
  it("finds a file, ignoring case", () => {
    expect(pathTaken(vault(), "projects/payments/ARCHITECT.json")).toBe(true);
  });

  it("finds a folder, ignoring case", () => {
    expect(pathTaken(vault(), "projects/PAYMENTS")).toBe(true);
  });

  it("counts the vault root as taken", () => {
    expect(pathTaken(vault(), "")).toBe(true);
  });

  it("finds a free path free", () => {
    expect(pathTaken(vault(), "Projects/Orders")).toBe(false);
  });

  describe("when the path is the item being renamed", () => {
    it("is not a collision", () => {
      expect(pathTaken(vault(), "Projects/payments", "Projects/Payments")).toBe(false);
    });
  });
});

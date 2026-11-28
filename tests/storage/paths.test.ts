import { describe, expect, it } from "vitest";
import { assertProjectRoot, decisionPath, isValidDecisionFileName, projectPath } from "../../src/storage/paths";

describe("assertProjectRoot", () => {
  it("normalizes valid roots", () => {
    expect(assertProjectRoot("Projects//Payments/")).toBe("Projects/Payments");
  });
  it("rejects the vault root and dot segments", () => {
    expect(() => assertProjectRoot("")).toThrow("Project folder is required");
    expect(() => assertProjectRoot("/")).toThrow("Project folder is required");
    expect(() => assertProjectRoot("a/../b")).toThrow("Project folder is not valid");
    expect(() => assertProjectRoot("./a")).toThrow("Project folder is not valid");
  });
});

describe("projectPath", () => {
  it("joins inside the root", () => {
    expect(projectPath("P", "decisions/0001-x.md")).toBe("P/decisions/0001-x.md");
  });
  it("refuses to escape the root", () => {
    expect(() => projectPath("P", "../Q/x.md")).toThrow("Path is outside the project folder");
    expect(() => projectPath("P", "decisions/../../x")).toThrow("Path is outside the project folder");
  });
});

describe("decision file names", () => {
  it("accepts renamed markdown notes", () => {
    expect(isValidDecisionFileName("0001-x.md")).toBe(true);
    expect(isValidDecisionFileName("My decision.md")).toBe(true);
  });
  it("rejects separators, dotfiles and other extensions", () => {
    for (const bad of ["a/b.md", "a\\b.md", ".hidden.md", "x.txt", ".md"]) {
      expect(isValidDecisionFileName(bad), bad).toBe(false);
    }
    expect(() => decisionPath("P", "../x.md")).toThrow("Decision file name is not valid");
  });
});

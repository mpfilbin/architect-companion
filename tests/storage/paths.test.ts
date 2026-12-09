import { describe, expect, it } from "vitest";
import { assertProjectRoot, decisionPath, isValidDecisionFileName, projectPath } from "../../src/storage/paths";

describe("Checking a project root", () => {
  describe("when the root is valid", () => {
    it("normalizes it", () => {
      expect(assertProjectRoot("Projects//Payments/")).toBe("Projects/Payments");
    });
  });

  describe("when the root is the vault root", () => {
    it.each(["", "/"])("requires a folder for %j", (root) => {
      expect(() => assertProjectRoot(root)).toThrow("Project folder is required");
    });
  });

  describe("when the root has dot segments", () => {
    it.each(["a/../b", "./a"])("rejects %s", (root) => {
      expect(() => assertProjectRoot(root)).toThrow("Project folder is not valid");
    });
  });
});

describe("Building a path in a project", () => {
  describe("when the path stays inside the root", () => {
    it("joins it to the root", () => {
      expect(projectPath("P", "decisions/0001-x.md")).toBe("P/decisions/0001-x.md");
    });
  });

  describe("when the path would leave the root", () => {
    it.each(["../Q/x.md", "decisions/../../x"])("refuses %s", (path) => {
      expect(() => projectPath("P", path)).toThrow("Path is outside the project folder");
    });
  });
});

describe("Validating a decision file name", () => {
  describe("when the name is a Markdown note", () => {
    it.each(["0001-x.md", "My decision.md"])("accepts %s", (name) => {
      expect(isValidDecisionFileName(name)).toBe(true);
    });
  });

  describe("when the name has a separator, a leading dot or another extension", () => {
    it.each(["a/b.md", "a\\b.md", ".hidden.md", "x.txt", ".md"])("rejects %s", (name) => {
      expect(isValidDecisionFileName(name)).toBe(false);
    });
  });

  describe("when building the path of an invalid name", () => {
    it("refuses it", () => {
      expect(() => decisionPath("P", "../x.md")).toThrow("Decision file name is not valid");
    });
  });
});

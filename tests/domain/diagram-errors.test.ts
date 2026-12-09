import { describe, expect, it } from "vitest";
import { errorLine } from "../../src/domain/diagram-errors";

describe("Finding the line a diagram error names", () => {
  describe("when the message gives the line in a tool's own wording", () => {
    it.each([
      ["Kroki's '(line: 3)'", "Error 400: Syntax Error? (Assumed diagram type: sequence) (line: 3)", 3],
      ["Kroki's '(line: 4)' after an error name", "Error 400: until001 (line: 4)", 4],
      ["Graphviz's 'in line 3'", "Error 400: Error: <stdin>: syntax error in line 3 near '->'  (exit code 1)", 3],
      ["D2's '-:3:10:'", 'Error 400: err: failed to compile -: -:3:10: unknown shape "nope"  (exit code 1)', 3],
      ["a '3,7-3,8' range", "Error 400: ERROR: 3,7-3,8: got unexpected token: '->', expected: some(...)  (exit code 255)", 3],
      ["Mermaid's 'Parse error on line 2'", "Parse error on line 2:\ngraph TD\nA-->\n----^\nExpecting 'AMP', got 'EOF'", 2],
      ["Mermaid's 'Lexical error on line 12'", "Lexical error on line 12. Unrecognized text.", 12],
    ])("finds the line in %s", (_wording, message, line) => {
      expect(errorLine(message)).toBe(line);
    });
  });

  describe("when the message names no line", () => {
    it.each([
      "Error 400: Empty diagram, does not have any view.",
      "Error 400: Unknown entity 'B' in relationship.  (exit code 1)",
      "Kroki did not respond within 20 seconds.",
    ])("is null for %s", (message) => {
      expect(errorLine(message)).toBeNull();
    });
  });

  describe("when the message names a line the source does not have", () => {
    it("is null for a line past the end", () => {
      expect(errorLine("Syntax Error? (line: 9)", 4)).toBeNull();
    });

    it("is null for line 0", () => {
      expect(errorLine("Syntax Error? (line: 0)")).toBeNull();
    });
  });

  describe("when the message names the last line of the source", () => {
    it("is that line", () => {
      expect(errorLine("Syntax Error? (line: 4)", 4)).toBe(4);
    });
  });
});

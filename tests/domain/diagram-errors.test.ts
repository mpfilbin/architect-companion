import { describe, expect, it } from "vitest";
import { errorLine } from "../../src/domain/diagram-errors";

describe("errorLine", () => {
  it("finds the line in each tool's own wording, as Kroki and Mermaid give it", () => {
    expect(errorLine("Error 400: Syntax Error? (Assumed diagram type: sequence) (line: 3)")).toBe(3);
    expect(errorLine("Error 400: until001 (line: 4)")).toBe(4);
    expect(errorLine("Error 400: Error: <stdin>: syntax error in line 3 near '->'  (exit code 1)")).toBe(3);
    expect(errorLine('Error 400: err: failed to compile -: -:3:10: unknown shape "nope"  (exit code 1)')).toBe(3);
    expect(errorLine("Error 400: ERROR: 3,7-3,8: got unexpected token: '->', expected: some(...)  (exit code 255)")).toBe(3);
    expect(errorLine("Parse error on line 2:\ngraph TD\nA-->\n----^\nExpecting 'AMP', got 'EOF'")).toBe(2);
    expect(errorLine("Lexical error on line 12. Unrecognized text.")).toBe(12);
  });

  it("is null when the message names no line, or one the source does not have", () => {
    expect(errorLine("Error 400: Empty diagram, does not have any view.")).toBeNull();
    expect(errorLine("Error 400: Unknown entity 'B' in relationship.  (exit code 1)")).toBeNull();
    expect(errorLine("Kroki did not respond within 20 seconds.")).toBeNull();
    expect(errorLine("Syntax Error? (line: 9)", 4)).toBeNull();
    expect(errorLine("Syntax Error? (line: 0)")).toBeNull();
    expect(errorLine("Syntax Error? (line: 4)", 4)).toBe(4);
  });
});

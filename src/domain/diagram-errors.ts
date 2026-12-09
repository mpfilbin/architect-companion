/**
 * The source line a diagram tool's error is about, counted from 1, or null when the message does not say. Each tool
 * says it its own way (as Kroki passes them on, and Mermaid's parser):
 * - PlantUML and C4: "Syntax Error? (line: 3)"; Graphviz: "syntax error in line 3"; Mermaid: "Parse error on line 3:"
 * - D2: "failed to compile -: -:3:10: unknown shape"
 * - blockdiag and the other *diag tools: "ERROR: 3,7-3,8: got unexpected token"
 * A line past the end of the source (`lines`, when given) is not one the editor can show, so it is null too.
 */
export function errorLine(message: string, lines = Infinity): number | null {
  const match = /\bline[:\s]+(\d+)/i.exec(message) ?? /(?:^|[\s:])-?:(\d+):\d+:/.exec(message) ?? /\b(\d+),\d+-\d+,\d+:/.exec(message);
  if (!match) return null;
  const line = Number(match[1]);
  return line >= 1 && line <= lines ? line : null;
}

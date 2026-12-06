import { canFormatDiagram, formatDiagram } from "../../domain/format";
import { checkDiagram } from "../../services/diagram-check";
import type { KrokiClient } from "../../services/kroki";

export interface DiagramToolResult {
  tone: "green" | "orange" | "red";
  message: string;
  /** The source after the run: laid out again by Format, and always the original after Validate. */
  text: string;
}

/** Checks that a diagram source is valid. It never changes the source. */
export async function validateDiagram(kroki: KrokiClient, type: string, source: string): Promise<DiagramToolResult> {
  const check = await checkDiagram(kroki, type, source);
  if (check.status === "invalid") return { tone: "red", message: `Not valid:\n${check.message}`, text: source };
  if (check.status === "unchecked") return { tone: "orange", message: `Not validated: ${check.reason}`, text: source };
  return { tone: "green", message: "Valid.", text: source };
}

/**
 * Lays a diagram source out consistently. It only moves whitespace, so it needs no check and no network, and works
 * on source that is not valid yet; the editor can undo it.
 */
export function formatSource(type: string, source: string): DiagramToolResult {
  if (!canFormatDiagram(type)) return { tone: "orange", message: "This diagram type is not reformatted.", text: source };
  const formatted = formatDiagram(type, source);
  return { tone: "green", message: formatted === source ? "Already formatted." : "Source formatted.", text: formatted };
}

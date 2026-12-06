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
 * Lays a diagram source out consistently. It works on source that is not valid yet, and needs no check when it
 * cannot be told (Kroki off). But where the source is known to be valid, the new layout is checked too, and kept
 * only if it still is: layout must never break a diagram that works.
 */
export async function formatSource(kroki: KrokiClient, type: string, source: string): Promise<DiagramToolResult> {
  if (!canFormatDiagram(type)) return { tone: "orange", message: "This diagram type is not reformatted.", text: source };
  const formatted = formatDiagram(type, source);
  if (formatted === source) return { tone: "green", message: "Already formatted.", text: source };
  if ((await checkDiagram(kroki, type, source)).status === "valid" && (await checkDiagram(kroki, type, formatted)).status === "invalid") {
    return { tone: "orange", message: "Formatting was skipped because it would have broken the source.", text: source };
  }
  return { tone: "green", message: "Source formatted.", text: formatted };
}

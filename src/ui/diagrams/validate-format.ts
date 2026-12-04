import { canFormatDiagram, formatDiagram } from "../../domain/format";
import { checkDiagram } from "../../services/diagram-check";
import type { KrokiClient } from "../../services/kroki";

export interface ValidateFormatResult {
  tone: "green" | "orange" | "red";
  message: string;
  /** The source after the run: formatted, or the original when it was not changed. */
  text: string;
}

/**
 * Validates a diagram source and then formats it. Invalid source is never changed, and a formatted source that no
 * longer validates is thrown away.
 */
export async function validateAndFormat(kroki: KrokiClient, type: string, source: string): Promise<ValidateFormatResult> {
  const check = await checkDiagram(kroki, type, source);
  if (check.status === "invalid") return { tone: "red", message: `Not valid, so not formatted:\n${check.message}`, text: source };

  const formatted = formatDiagram(type, source);
  const changed = formatted !== source;
  const layout = !canFormatDiagram(type) ? "This diagram type is not reformatted." : changed ? "Source formatted." : "Already formatted.";
  if (check.status === "unchecked") return { tone: "orange", message: `${layout} Not validated: ${check.reason}`, text: formatted };

  if (changed) {
    const again = await checkDiagram(kroki, type, formatted);
    if (again.status === "invalid") return { tone: "orange", message: "Valid. Formatting was skipped because it would have broken the source.", text: source };
  }
  return { tone: "green", message: `Valid. ${layout}`, text: formatted };
}

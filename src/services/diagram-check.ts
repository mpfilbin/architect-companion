import { errorText } from "../domain/errors";
import type { Kroki } from "../kernel/ports/Kroki";
import { KrokiRejection } from "./kroki";
import { checkMermaid } from "./mermaid";

/** Whether a diagram source is valid. "unchecked" means nothing here could decide. */
export type DiagramCheck = { status: "valid" } | { status: "invalid"; message: string } | { status: "unchecked"; reason: string };

/** Structure checks that need no renderer; null when the type has none or it passes. */
function structureError(type: string, source: string): string | null {
  if (type === "excalidraw") {
    try {
      JSON.parse(source);
    } catch (error) {
      return errorText(error);
    }
  }
  if (type === "bpmn") {
    // Parsing builds a detached XML document: nothing in it runs or loads.
    const problem = new DOMParser().parseFromString(source, "application/xml").getElementsByTagName("parsererror")[0];
    if (problem) return (problem.textContent ?? "").trim().slice(0, 500) || "The XML is not well-formed";
  }
  return null;
}

/**
 * Mermaid is parsed locally. Other types are checked by rendering them on the Kroki server, so only while Kroki
 * is enabled; with it off, JSON and XML types get a structure check and the rest stay unchecked.
 */
export async function checkDiagram(kroki: Kroki, type: string, source: string): Promise<DiagramCheck> {
  if (!source.trim()) return { status: "invalid", message: "Diagram source is empty" };
  if (type === "mermaid") {
    try {
      await checkMermaid(source);
      return { status: "valid" };
    } catch (error) {
      return { status: "invalid", message: errorText(error) };
    }
  }
  const problem = structureError(type, source);
  if (problem !== null) return { status: "invalid", message: problem };
  if (!kroki.enabled) {
    return { status: "unchecked", reason: "Kroki is off. Enable it in Settings → Architect Companion to validate this diagram type." };
  }
  try {
    await kroki.svg(type, source);
    return { status: "valid" };
  } catch (error) {
    return error instanceof KrokiRejection ? { status: "invalid", message: errorText(error) } : { status: "unchecked", reason: errorText(error) };
  }
}

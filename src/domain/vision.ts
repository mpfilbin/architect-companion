import type { VisionDoc, VisionState, VisionStatus } from "./types";

export const VISION_STATUSES: { value: VisionStatus; label: string }[] = [
  { value: "draft", label: "Draft" },
  { value: "approved", label: "Approved" },
];

export function blankVision(): VisionDoc {
  return { vision: "", drivers: [], goals: [], inScope: [], outOfScope: [], status: "draft", approvedBy: "", approvedOn: "" };
}

/** Whether anything has been written about the vision or its scope. */
export function hasVisionContent(doc: VisionDoc): boolean {
  return doc.vision.trim() !== "" || [doc.drivers, doc.goals, doc.inScope, doc.outOfScope].some((entries) => entries.length > 0);
}

/** An approved vision says who approved it. */
export function visionNeedsApprover(doc: Pick<VisionDoc, "status" | "approvedBy">): boolean {
  return doc.status === "approved" && doc.approvedBy.trim() === "";
}

export function visionState(doc: VisionDoc): VisionState {
  if (doc.status === "approved") return "approved";
  return hasVisionContent(doc) ? "draft" : "none";
}

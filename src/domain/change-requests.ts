import { brokenLinks, type LinkData } from "./links";
import type { BuildingBlock, ChangeAssessment, ChangeRequest, ChangeStatus, ComplianceReview, RoadmapDoc } from "./types";

export const CHANGE_STATUSES: { value: ChangeStatus; label: string }[] = [
  { value: "raised", label: "Raised" },
  { value: "assessed", label: "Assessed" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "implemented", label: "Implemented" },
];

/** TOGAF phase H's three kinds of change, from the smallest to one that needs a new ADM cycle. */
export const CHANGE_ASSESSMENTS: { value: ChangeAssessment; label: string; detail: string }[] = [
  { value: "not-assessed", label: "Not assessed", detail: "Nobody has judged how big it is yet." },
  { value: "simplification", label: "Simplification", detail: "A small change inside the current architecture." },
  { value: "incremental", label: "Incremental", detail: "Needs work, such as a work package, but no new cycle." },
  { value: "re-architecting", label: "Re-architecting", detail: "Needs a new ADM cycle." },
];

export function changeStatusLabel(status: ChangeStatus): string {
  return CHANGE_STATUSES.find((entry) => entry.value === status)?.label ?? status;
}

export function changeAssessmentLabel(assessment: ChangeAssessment): string {
  return CHANGE_ASSESSMENTS.find((entry) => entry.value === assessment)?.label ?? assessment;
}

/** The colour of a status badge. */
export function changeStatusTone(status: ChangeStatus): "plain" | "blue" | "yellow" | "green" | "red" {
  return status === "assessed" ? "blue" : status === "approved" ? "yellow" : status === "implemented" ? "green" : status === "rejected" ? "red" : "plain";
}

/** A new request, numbered one past the highest. */
export function blankChangeRequest(items: ChangeRequest[]): ChangeRequest {
  const next = items.reduce((max, item) => Math.max(max, Number.parseInt(item.id.split("-")[1] ?? "0", 10) || 0), 0) + 1;
  return {
    id: `CHG-${String(next).padStart(3, "0")}`,
    name: "",
    status: "raised",
    assessment: "not-assessed",
    source: "",
    raisedOn: "",
    description: "",
    impact: "",
    reviewIds: [],
    workPackageIds: [],
    blockIds: [],
    links: [],
    notes: "",
  };
}

/** Requests still going: raised, assessed or approved, but not yet rejected or carried out. */
export function openChangeRequests(items: ChangeRequest[]): ChangeRequest[] {
  return items.filter((item) => item.status === "raised" || item.status === "assessed" || item.status === "approved");
}

/** A request that has moved past being raised without anyone saying how big it is. */
export function isUnassessed(item: ChangeRequest): boolean {
  return item.status !== "raised" && item.assessment === "not-assessed";
}

/** Approved changes that need a new ADM cycle and have not been carried out. */
export function needingNewCycle(items: ChangeRequest[]): ChangeRequest[] {
  return items.filter((item) => item.status === "approved" && item.assessment === "re-architecting");
}

/** What a request names that no longer exists: reviews, work packages, blocks and links. */
export function brokenChangeReferences(
  item: ChangeRequest,
  reviews: ComplianceReview[],
  roadmap: RoadmapDoc,
  blocks: BuildingBlock[],
  data: LinkData,
): string[] {
  return [
    ...item.reviewIds.filter((id) => !reviews.some((entry) => entry.id === id)),
    ...item.workPackageIds.filter((id) => !roadmap.workPackages.some((entry) => entry.id === id)),
    ...item.blockIds.filter((id) => !blocks.some((entry) => entry.id === id)),
    ...brokenLinks(item.links, data).map((link) => link.id),
  ];
}

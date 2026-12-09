import { brokenLinks, resolveLink, type LinkData } from "./links";
import type { BuildingBlock, ComplianceReview, ReviewOutcome, ReviewStatus, RoadmapDoc } from "./types";

export const REVIEW_STATUSES: { value: ReviewStatus; label: string }[] = [
  { value: "planned", label: "Planned" },
  { value: "in-progress", label: "In progress" },
  { value: "done", label: "Done" },
];

export const REVIEW_OUTCOMES: { value: ReviewOutcome; label: string }[] = [
  { value: "not-assessed", label: "Not assessed" },
  { value: "compliant", label: "Compliant" },
  { value: "departure", label: "Compliant with a departure" },
  { value: "non-compliant", label: "Non-compliant" },
];

export function reviewStatusLabel(status: ReviewStatus): string {
  return REVIEW_STATUSES.find((entry) => entry.value === status)?.label ?? status;
}

export function reviewOutcomeLabel(outcome: ReviewOutcome): string {
  return REVIEW_OUTCOMES.find((entry) => entry.value === outcome)?.label ?? outcome;
}

/** The colour of an outcome's badge: a finding stands out, a pass does not. */
export function outcomeTone(outcome: ReviewOutcome): "plain" | "green" | "yellow" | "red" {
  return outcome === "compliant" ? "green" : outcome === "departure" ? "yellow" : outcome === "non-compliant" ? "red" : "plain";
}

/** A new review, numbered one past the highest. */
export function blankReview(items: ComplianceReview[]): ComplianceReview {
  const next = items.reduce((max, item) => Math.max(max, Number.parseInt(item.id.split("-")[1] ?? "0", 10) || 0), 0) + 1;
  return {
    id: `REV-${String(next).padStart(3, "0")}`,
    name: "",
    status: "planned",
    outcome: "not-assessed",
    date: "",
    reviewer: "",
    workPackageIds: [],
    blockIds: [],
    findings: "",
    departure: "",
    links: [],
    notes: "",
  };
}

/** Reviews that found the work does not conform: done ones, as the report and the unrecorded findings count them. */
export function nonCompliant(items: ComplianceReview[]): ComplianceReview[] {
  return items.filter((item) => item.status === "done" && item.outcome === "non-compliant");
}

/** A review that is done but never judged: it says nothing yet. */
export function isUnjudged(item: ComplianceReview): boolean {
  return item.status === "done" && item.outcome === "not-assessed";
}

/** With `data`, a link to a decision that no longer exists does not count as recording the finding. */
const hasDecision = (item: ComplianceReview, data?: LinkData): boolean =>
  item.links.some((link) => link.kind === "decision" && (!data || resolveLink(link, data) !== null));

/** Done reviews that found a departure or a failure and point at no decision recording it. */
export function unrecordedFindings(items: ComplianceReview[], data?: LinkData): ComplianceReview[] {
  return items.filter((item) => item.status === "done" && (item.outcome === "departure" || item.outcome === "non-compliant") && !hasDecision(item, data));
}

/** The work packages and blocks a review names that no longer exist, and its links that lead nowhere. */
export function brokenReviewReferences(item: ComplianceReview, roadmap: RoadmapDoc, blocks: BuildingBlock[], data: LinkData): string[] {
  return [
    ...item.workPackageIds.filter((id) => !roadmap.workPackages.some((entry) => entry.id === id)),
    ...item.blockIds.filter((id) => !blocks.some((entry) => entry.id === id)),
    ...brokenLinks(item.links, data).map((link) => link.id),
  ];
}

/** What a review still lacks before it can be saved. A finished one needs an outcome, and a departure says what differs. */
export function missingReviewFields(item: ComplianceReview): { name: boolean; outcome: boolean; departure: boolean } {
  return {
    name: item.name.trim() === "",
    outcome: isUnjudged(item),
    departure: item.status === "done" && item.outcome === "departure" && item.departure.trim() === "",
  };
}

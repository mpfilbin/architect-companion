import { ADM_PHASES } from "./adm";
import { isGap } from "./gaps";
import { uncoveredGaps } from "./roadmap";
import { isOpen } from "./risks";
import { nonCompliant } from "./reviews";
import { openChangeRequests } from "./change-requests";
import type { ProjectData } from "./types";
import { visionState } from "./vision";

/** Where a phase's row leads. The module ids are those of ui/host.ts. */
export interface PhaseTarget {
  module: "principles" | "vision" | "architecture" | "roadmap" | "governance" | "requirements";
  tab: string | null;
}

export interface PhaseRow {
  id: string;
  label: string;
  /** What the project holds for the phase, in a line. */
  line: string;
  /** False for a phase the plugin does not model. */
  covered: boolean;
  target: PhaseTarget | null;
  /** Open risks tagged with this phase. */
  openRisks: number;
}

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/**
 * One row per ADM phase saying what the project holds for it. Nothing is stored: every line is read from the
 * project's documents. Every phase is modelled, so no row says it is not covered.
 */
export function admRows(data: ProjectData): PhaseRow[] {
  const { principles, vision, stakeholders, architecture, roadmap, reviews, changeRequests, requirements, risks } = data;
  const blocks = architecture.blocks;
  const inDomains = (domains: string[]) => blocks.filter((block) => domains.includes(block.domain));
  const gapsIn = (domains: string[]) => inDomains(domains).filter(isGap).length;
  const business = inDomains(["business"]);
  const information = inDomains(["application", "data"]);
  const technology = inDomains(["technology"]);
  const done = roadmap.workPackages.filter((item) => item.status === "done").length;
  const uncovered = uncoveredGaps(blocks, roadmap).length;

  const lines: Record<string, { line: string; covered: boolean; target: PhaseTarget | null }> = {
    preliminary: {
      line: principles.items.length ? count(principles.items.length, "principle", "principles") : "No principles yet",
      covered: true,
      target: { module: "principles", tab: null },
    },
    A: {
      line: `Vision ${(() => { const state = visionState(vision); return state === "none" ? "not written" : state; })()} · ${count(stakeholders.items.length, "stakeholder", "stakeholders")}`,
      covered: true,
      target: { module: "vision", tab: null },
    },
    B: {
      line: `${count(business.length, "business block", "business blocks")} · ${count(gapsIn(["business"]), "gap", "gaps")}`,
      covered: true,
      target: { module: "architecture", tab: "blocks" },
    },
    C: {
      line: `${count(information.length, "application and data block", "application and data blocks")} · ${count(gapsIn(["application", "data"]), "gap", "gaps")}`,
      covered: true,
      target: { module: "architecture", tab: "blocks" },
    },
    D: {
      line: `${count(technology.length, "technology block", "technology blocks")} · ${count(gapsIn(["technology"]), "gap", "gaps")}`,
      covered: true,
      target: { module: "architecture", tab: "blocks" },
    },
    E: {
      line: `${count(roadmap.workPackages.length, "work package", "work packages")} · ${count(uncovered, "gap", "gaps")} without one`,
      covered: true,
      target: { module: "roadmap", tab: "packages" },
    },
    F: {
      line: `${count(roadmap.transitions.length, "transition", "transitions")} · ${done} of ${count(roadmap.workPackages.length, "work package", "work packages")} done`,
      covered: true,
      target: { module: "roadmap", tab: "roadmap" },
    },
    G: {
      line: `${count(reviews.items.length, "review", "reviews")} · ${nonCompliant(reviews.items).length} non-compliant`,
      covered: true,
      target: { module: "governance", tab: null },
    },
    H: {
      line: `${count(changeRequests.items.length, "change request", "change requests")} · ${openChangeRequests(changeRequests.items).length} open`,
      covered: true,
      target: { module: "governance", tab: "changes" },
    },
    requirements: {
      line: count(requirements.items.length, "requirement", "requirements"),
      covered: true,
      target: { module: "requirements", tab: null },
    },
  };

  return ADM_PHASES.map((phase) => ({
    id: phase.id,
    label: phase.label,
    ...lines[phase.id],
    openRisks: risks.items.filter((risk) => risk.admPhase === phase.id && isOpen(risk)).length,
  }));
}

/** Building blocks with no domain belong to none of phases B, C and D, so the view says so. */
export function blocksWithoutDomain(data: ProjectData): number {
  return data.architecture.blocks.filter((block) => block.domain === "").length;
}

import { characteristicById } from "./catalog";
import { linkedIds } from "./links";
import type { Adr, ProjectData } from "./types";

export type TraceTarget = "/risks" | "/requirements" | "/quality" | "/principles" | "/governance" | "/governance/changes" | "/vision/stakeholders" | "/roadmap";

export interface AdrReference {
  key: string;
  kind: "Principle" | "Risk" | "Requirement" | "Quality attribute" | "Trade-off" | "Compliance review" | "Change request" | "Stakeholder" | "Work package";
  title: string;
  to: TraceTarget;
}

/** Everything in the project that links to the given decision. */
export function referencesTo(adr: Pick<Adr, "id" | "fileName">, data: Omit<ProjectData, "architecture" | "adrs">): AdrReference[] {
  const refs: AdrReference[] = [];
  for (const item of data.principles.items) {
    if (linkedIds(item.links, "decision").includes(adr.id)) {
      refs.push({ key: `prn-${item.id}`, kind: "Principle", title: `${item.id} ${item.name || "Untitled principle"}`, to: "/principles" });
    }
  }
  for (const risk of data.risks.items) {
    if (risk.adrIds.includes(adr.id)) {
      refs.push({ key: `risk-${risk.id}`, kind: "Risk", title: `${risk.id} ${risk.name || "Untitled risk"}`, to: "/risks" });
    }
  }
  for (const item of data.requirements.items) {
    if (item.adrIds.includes(adr.id)) {
      refs.push({
        key: `req-${item.id}`,
        kind: "Requirement",
        title: `${item.id} ${item.statement || "Untitled requirement"}`,
        to: "/requirements",
      });
    }
  }
  for (const item of data.quality.items) {
    if (item.adrIds.includes(adr.id)) {
      refs.push({ key: `qa-${item.id}`, kind: "Quality attribute", title: item.name, to: "/quality" });
    }
  }
  for (const item of data.reviews.items) {
    if (linkedIds(item.links, "decision").includes(adr.id)) {
      refs.push({ key: `rev-${item.id}`, kind: "Compliance review", title: `${item.id} ${item.name || "Untitled review"}`, to: "/governance" });
    }
  }
  for (const item of data.changeRequests.items) {
    if (linkedIds(item.links, "decision").includes(adr.id)) {
      refs.push({ key: `chg-${item.id}`, kind: "Change request", title: `${item.id} ${item.name || "Untitled change request"}`, to: "/governance/changes" });
    }
  }
  for (const item of data.stakeholders.items) {
    if (linkedIds(item.links, "decision").includes(adr.id)) {
      refs.push({ key: `stk-${item.id}`, kind: "Stakeholder", title: `${item.id} ${item.name || "Unnamed stakeholder"}`, to: "/vision/stakeholders" });
    }
  }
  for (const item of data.roadmap.workPackages) {
    if (linkedIds(item.links, "decision").includes(adr.id)) {
      refs.push({ key: `wp-${item.id}`, kind: "Work package", title: `${item.id} ${item.name || "Untitled work package"}`, to: "/roadmap" });
    }
  }
  for (const note of data.quality.tradeoffs) {
    if (note.adrFileName && note.adrFileName === adr.fileName) {
      const left = characteristicById(note.leftId)?.name ?? note.leftId;
      const right = characteristicById(note.rightId)?.name ?? note.rightId;
      refs.push({ key: `trade-${note.id}`, kind: "Trade-off", title: `${left} vs ${right}`, to: "/quality" });
    }
  }
  return refs;
}

/** ADR ids linked from a list of items, keeping only ids no decision has. */
export function danglingLinks(ids: string[], adrs: Adr[]): string[] {
  const known = new Set(adrs.map((adr) => adr.id));
  return ids.filter((id) => !known.has(id));
}

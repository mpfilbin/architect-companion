import { styleById } from "../../domain/catalog";
import { isModuleEnabled } from "../modules";
import type { ProjectSummary } from "../../domain/types";

export interface Tile {
  label: string;
  detail: string;
  count: number;
  module: string;
  enabled: boolean;
}

function roadmapDetail(summary: ProjectSummary): string {
  const { workPackages, transitions, workPackagesDone } = summary.counts;
  if (workPackages === 0 && transitions === 0) return "Work packages and transitions";
  return `${transitions} ${transitions === 1 ? "transition" : "transitions"} · ${workPackagesDone} done`;
}

/** The app's Overview "Workspace" rows (overview-view.tsx), in its order. */
export function buildTiles(summary: ProjectSummary): Tile[] {
  const rows: Omit<Tile, "enabled">[] = [
    { label: "Vision", detail: `stakeholders · vision ${summary.visionState === "none" ? "not written" : summary.visionState}`, module: "vision", count: summary.counts.stakeholders },
    { label: "Principles", detail: "Rules that guide the architecture", module: "principles", count: summary.counts.principles },
    { label: "Architecture", detail: `${styleById(summary.primaryStyleId)?.name ?? "No style chosen"}${summary.counts.gaps > 0 ? ` · ${summary.counts.gaps} ${summary.counts.gaps === 1 ? "gap" : "gaps"}` : ""}`, module: "architecture", count: summary.counts.blocks },
    { label: "Roadmap", detail: roadmapDetail(summary), module: "roadmap", count: summary.counts.workPackages },
    { label: "Governance", detail: "Compliance reviews and change requests", module: "governance", count: summary.counts.reviews + summary.counts.changeRequests },
    { label: "Risks", detail: "TOGAF effect, frequency, and residual impact", module: "risks", count: summary.counts.risks },
    { label: "Decisions", detail: "Architecture decision records", module: "decisions", count: summary.counts.decisions },
    { label: "Quality", detail: summary.drivingCharacteristics.join(", ") || "No driving characteristics", module: "quality", count: summary.counts.characteristics },
    { label: "Requirements", detail: "Functional, quality, and constraints", module: "requirements", count: summary.counts.requirements },
    { label: "Diagrams", detail: "Mermaid, PlantUML, and other diagrams", module: "diagrams", count: summary.counts.diagrams },
    { label: "Sketches", detail: "Freeform drawings", module: "sketches", count: summary.counts.sketches },
    { label: "Notes", detail: "Meeting notes, research and linked vault notes", module: "notes", count: summary.counts.notes },
  ];
  return rows.map((row) => ({ ...row, enabled: isModuleEnabled(row.module) }));
}

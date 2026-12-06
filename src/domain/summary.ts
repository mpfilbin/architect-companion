import type { ProjectSnapshot, ProjectSummary } from "./types";
import { isGap } from "./gaps";
import { doneCount } from "./roadmap";
import { visionState } from "./vision";

export function summarize(folderPath: string, snapshot: ProjectSnapshot): ProjectSummary {
  return {
    folderPath,
    name: snapshot.meta.name,
    description: snapshot.meta.description,
    created: snapshot.meta.created,
    updated: snapshot.meta.updated,
    counts: {
      gaps: snapshot.architecture.blocks.filter(isGap).length,
      workPackages: snapshot.roadmap.workPackages.length,
      transitions: snapshot.roadmap.transitions.length,
      workPackagesDone: doneCount(snapshot.roadmap),
      stakeholders: snapshot.stakeholders.items.length,
      principles: snapshot.principles.items.length,
      reviews: snapshot.reviews.items.length,
      changeRequests: snapshot.changeRequests.items.length,
      decisions: snapshot.adrs.length,
      characteristics: snapshot.quality.items.length,
      requirements: snapshot.requirements.items.length,
      risks: snapshot.risks.items.length,
      diagrams: snapshot.diagramCount,
      sketches: snapshot.sketchCount,
      notes: snapshot.noteCount,
      blocks: snapshot.architecture.blocks.length,
    },
    primaryStyleId: snapshot.architecture.primaryStyleId,
    drivingCharacteristics: snapshot.quality.items.filter((item) => item.driving).map((item) => item.name),
    visionState: visionState(snapshot.vision),
  };
}

import { styleById } from "./catalog";
import { qualifyRequirement } from "./checks";
import { dependingOnRetired, unexplainedGaps } from "./gaps";
import { brokenLinks, linkedIds } from "./links";
import { brokenReferences, plannedTooEarly, uncoveredGaps } from "./roadmap";
import { isUnexplained } from "../principles/model/principles";
import { brokenChangeReferences, needingNewCycle } from "./change-requests";
import { brokenReviewReferences, unrecordedFindings } from "./reviews";
import { isUnheard } from "./stakeholders";
import type { ProjectData } from "./types";
import { isOpen, residualClass } from "./risks";
import { danglingLinks } from "./traceability";

export type HealthTone = "red" | "orange" | "yellow";
export type HealthTarget = "/architecture" | "/risks" | "/decisions" | "/quality" | "/requirements" | "/principles" | "/vision/stakeholders" | "/architecture/gaps" | "/roadmap" | "/governance" | "/governance/changes";

export interface HealthIssue {
  id: string;
  tone: HealthTone;
  title: string;
  detail: string;
  count: number;
  to: HealthTarget;
}

const STALE_PROPOSAL_DAYS = 30;

const TONE_RANK: Record<HealthTone, number> = { red: 0, orange: 1, yellow: 2 };

function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}

function daysSince(date: string, now: Date): number {
  const parsed = Date.parse(date);
  if (Number.isNaN(parsed)) return 0;
  return Math.floor((now.getTime() - parsed) / 86_400_000);
}

/** Items that need an architect's attention, most severe first. */
export function projectHealth(data: ProjectData, now = new Date()): HealthIssue[] {
  const issues: HealthIssue[] = [];
  const openRisks = data.risks.items.filter(isOpen);

  const unacceptable = openRisks.filter((risk) => residualClass(risk) === "unacceptable");
  if (unacceptable.length) {
    issues.push({
      id: "risks-unacceptable",
      tone: "red",
      title: `${unacceptable.length} ${plural(unacceptable.length, "risk is", "risks are")} still unacceptable`,
      detail: "Residual impact is High or Extremely High. Mitigate further, or record a decision to proceed.",
      count: unacceptable.length,
      to: "/risks",
    });
  }

  if (!styleById(data.architecture.primaryStyleId)) {
    issues.push({
      id: "no-style",
      tone: "orange",
      title: "No architecture style chosen",
      detail: "Pick a primary style so quality ratings and trade-offs have a baseline.",
      count: 1,
      to: "/architecture",
    });
  }

  const unaddressed = openRisks.filter(
    (risk) => residualClass(risk) !== "acceptable" && risk.adrIds.length === 0,
  );
  if (unaddressed.length) {
    issues.push({
      id: "risks-no-decision",
      tone: "orange",
      title: `${unaddressed.length} significant ${plural(unaddressed.length, "risk has", "risks have")} no linked decision`,
      detail: "Tolerable or worse risks should trace to the decision that accepts or mitigates them.",
      count: unaddressed.length,
      to: "/risks",
    });
  }

  const driving = data.quality.items.filter((item) => item.driving);
  const noMeasure = driving.filter((item) => !item.scenario.measure.trim());
  if (noMeasure.length) {
    issues.push({
      id: "quality-no-measure",
      tone: "orange",
      title: `${noMeasure.length} driving ${plural(noMeasure.length, "characteristic has", "characteristics have")} no measure`,
      detail: noMeasure.map((item) => item.name).join(", "),
      count: noMeasure.length,
      to: "/quality",
    });
  }

  const allLinks = [
    ...data.risks.items.flatMap((item) => item.adrIds),
    ...data.requirements.items.flatMap((item) => item.adrIds),
    ...data.quality.items.flatMap((item) => item.adrIds),
    ...data.principles.items.flatMap((item) => linkedIds(item.links, "decision")),
    ...data.reviews.items.flatMap((item) => linkedIds(item.links, "decision")),
    ...data.changeRequests.items.flatMap((item) => linkedIds(item.links, "decision")),
  ];
  const dangling = danglingLinks(allLinks, data.adrs);
  if (dangling.length) {
    issues.push({
      id: "links-dangling",
      tone: "orange",
      title: `${dangling.length} ${plural(dangling.length, "link points", "links point")} to a missing decision`,
      detail: `Decision ${[...new Set(dangling)].join(", ")} no longer exists. Relink or remove it.`,
      count: dangling.length,
      to: "/decisions",
    });
  }

  const unrecorded = unrecordedFindings(data.reviews.items, data);
  if (unrecorded.length) {
    issues.push({
      id: "reviews-unrecorded",
      tone: "yellow",
      title: `${unrecorded.length} ${plural(unrecorded.length, "review", "reviews")} with a departure or non-compliance ${plural(unrecorded.length, "has", "have")} no decision recorded`,
      detail: unrecorded.map((item) => `${item.id} ${item.name}`).join(", "),
      count: unrecorded.length,
      to: "/governance",
    });
  }

  const newCycle = needingNewCycle(data.changeRequests.items);
  if (newCycle.length) {
    issues.push({
      id: "changes-new-cycle",
      tone: "yellow",
      title: `${newCycle.length} approved change ${plural(newCycle.length, "request needs", "requests need")} a new architecture cycle`,
      detail: newCycle.map((item) => `${item.id} ${item.name}`).join(", "),
      count: newCycle.length,
      to: "/governance/changes",
    });
  }

  const unexplained = data.principles.items.filter(isUnexplained);
  if (unexplained.length) {
    issues.push({
      id: "principles-unexplained",
      tone: "yellow",
      title: `${unexplained.length} accepted ${plural(unexplained.length, "principle lacks", "principles lack")} a rationale or implications`,
      detail: unexplained.map((item) => `${item.id} ${item.name}`).join(", "),
      count: unexplained.length,
      to: "/principles",
    });
  }

  const unexplainedBlocks = unexplainedGaps(data.architecture.blocks);
  if (unexplainedBlocks.length) {
    issues.push({
      id: "gaps-unexplained",
      tone: "yellow",
      title: `${unexplainedBlocks.length} ${plural(unexplainedBlocks.length, "building block changes", "building blocks change")} without saying how`,
      detail: unexplainedBlocks.map((block) => block.name).join(", "),
      count: unexplainedBlocks.length,
      to: "/architecture/gaps",
    });
  }

  const losingBlocks = dependingOnRetired(data.architecture.blocks);
  if (losingBlocks.length) {
    issues.push({
      id: "gaps-retired-dependency",
      tone: "orange",
      title: `${losingBlocks.length} target ${plural(losingBlocks.length, "block depends", "blocks depend")} on a retired block`,
      detail: losingBlocks.map((entry) => `${entry.block.name} needs ${entry.retired.map((block) => block.name).join(", ")}`).join("; "),
      count: losingBlocks.length,
      to: "/architecture/gaps",
    });
  }

  const uncovered = uncoveredGaps(data.architecture.blocks, data.roadmap);
  if (uncovered.length) {
    issues.push({
      id: "gaps-uncovered",
      tone: "yellow",
      title: `${uncovered.length} ${plural(uncovered.length, "gap has", "gaps have")} no work package`,
      detail: uncovered.map((block) => block.name).join(", "),
      count: uncovered.length,
      to: "/roadmap",
    });
  }

  const tooEarly = plannedTooEarly(data.roadmap);
  if (tooEarly.length) {
    issues.push({
      id: "roadmap-order",
      tone: "orange",
      title: `${tooEarly.length} ${plural(tooEarly.length, "work package is", "work packages are")} planned before ${plural(tooEarly.length, "one", "ones")} they depend on`,
      detail: tooEarly.map((entry) => `${entry.item.name} needs ${entry.after.map((other) => other.name).join(", ")}`).join("; "),
      count: tooEarly.length,
      to: "/roadmap",
    });
  }

  const gone = brokenReferences(data.roadmap, data.architecture.blocks, data);
  if (gone.length) {
    issues.push({
      id: "roadmap-broken",
      tone: "orange",
      title: `${gone.length} ${plural(gone.length, "work package points", "work packages point")} at something that no longer exists`,
      detail: `${gone.map((entry) => `${entry.item.id} to ${entry.missing.join(", ")}`).join("; ")}. Open ${plural(gone.length, "it", "them")} to fix the reference.`,
      count: gone.length,
      to: "/roadmap",
    });
  }

  // A link to a missing decision is already reported by links-dangling above.
  const notDecision = (missing: string) => !dangling.includes(missing);
  const brokenReviews = data.reviews.items.flatMap((item) =>
    brokenReviewReferences(item, data.roadmap, data.architecture.blocks, data).filter(notDecision).map((missing) => `${item.id} to ${missing}`),
  );
  if (brokenReviews.length) {
    issues.push({
      id: "reviews-broken",
      tone: "orange",
      title: `${brokenReviews.length} compliance review ${plural(brokenReviews.length, "reference points", "references point")} to something that no longer exists`,
      detail: `${brokenReviews.join(", ")}. Open the review to fix ${plural(brokenReviews.length, "it", "them")}.`,
      count: brokenReviews.length,
      to: "/governance",
    });
  }

  const brokenChanges = data.changeRequests.items.flatMap((item) =>
    brokenChangeReferences(item, data.reviews.items, data.roadmap, data.architecture.blocks, data).filter(notDecision).map((missing) => `${item.id} to ${missing}`),
  );
  if (brokenChanges.length) {
    issues.push({
      id: "changes-broken",
      tone: "orange",
      title: `${brokenChanges.length} change request ${plural(brokenChanges.length, "reference points", "references point")} to something that no longer exists`,
      detail: `${brokenChanges.join(", ")}. Open the request to fix ${plural(brokenChanges.length, "it", "them")}.`,
      count: brokenChanges.length,
      to: "/governance/changes",
    });
  }

  const brokenPrincipleLinks = data.principles.items.flatMap((item) =>
    brokenLinks(item.links, data).filter((link) => link.kind !== "decision").map((link) => `${item.id} to ${link.id}`),
  );
  if (brokenPrincipleLinks.length) {
    issues.push({
      id: "principle-links-broken",
      tone: "orange",
      title: `${brokenPrincipleLinks.length} principle ${plural(brokenPrincipleLinks.length, "link points", "links point")} to something that no longer exists`,
      detail: `${brokenPrincipleLinks.join(", ")}. Relink or remove ${plural(brokenPrincipleLinks.length, "it", "them")}.`,
      count: brokenPrincipleLinks.length,
      to: "/principles",
    });
  }

  const unheard = data.stakeholders.items.filter(isUnheard);
  if (unheard.length) {
    issues.push({
      id: "stakeholders-unheard",
      tone: "yellow",
      title: `${unheard.length} high-influence ${plural(unheard.length, "stakeholder has", "stakeholders have")} no concerns recorded`,
      detail: unheard.map((item) => `${item.id} ${item.name}`).join(", "),
      count: unheard.length,
      to: "/vision/stakeholders",
    });
  }

  const brokenStakeholderLinks = data.stakeholders.items.flatMap((item) => brokenLinks(item.links, data).map((link) => `${item.id} to ${link.id}`));
  if (brokenStakeholderLinks.length) {
    issues.push({
      id: "stakeholder-links-broken",
      tone: "orange",
      title: `${brokenStakeholderLinks.length} stakeholder ${plural(brokenStakeholderLinks.length, "link points", "links point")} to something that no longer exists`,
      detail: `${brokenStakeholderLinks.join(", ")}. Relink or remove ${plural(brokenStakeholderLinks.length, "it", "them")}.`,
      count: brokenStakeholderLinks.length,
      to: "/vision/stakeholders",
    });
  }

  const flagged = data.requirements.items.filter(
    (item) => item.status !== "rejected" && qualifyRequirement(item).length > 0,
  );
  if (flagged.length) {
    issues.push({
      id: "requirements-unqualified",
      tone: "yellow",
      title: `${flagged.length} ${plural(flagged.length, "requirement needs", "requirements need")} work`,
      detail: "Vague wording, a missing source, or no measure or acceptance criteria.",
      count: flagged.length,
      to: "/requirements",
    });
  }

  const existingAdrFiles = new Set(data.adrs.map((adr) => adr.fileName));
  const drivingNoDecision = driving.filter(
    (item) =>
      item.adrIds.length === 0 &&
      !data.quality.tradeoffs.some(
        (note) =>
          (note.leftId === item.catalogId || note.rightId === item.catalogId) &&
          existingAdrFiles.has(note.adrFileName),
      ),
  );
  if (drivingNoDecision.length) {
    issues.push({
      id: "quality-no-decision",
      tone: "yellow",
      title: `${drivingNoDecision.length} driving ${plural(drivingNoDecision.length, "characteristic is", "characteristics are")} not addressed by a decision`,
      detail: drivingNoDecision.map((item) => item.name).join(", "),
      count: drivingNoDecision.length,
      to: "/quality",
    });
  }

  const stale = data.adrs.filter(
    (adr) => adr.status === "proposed" && daysSince(adr.date, now) > STALE_PROPOSAL_DAYS,
  );
  if (stale.length) {
    issues.push({
      id: "adrs-stale",
      tone: "yellow",
      title: `${stale.length} ${plural(stale.length, "decision has", "decisions have")} been proposed for over ${STALE_PROPOSAL_DAYS} days`,
      detail: stale.map((adr) => `${adr.id} ${adr.title}`).join(", "),
      count: stale.length,
      to: "/decisions",
    });
  }

  // The checks are written in the order they were added, so their tones interleave: most severe first, and in
  // the order written within a tone (the sort is stable).
  return issues.map((issue, index) => ({ issue, index })).sort((a, b) => TONE_RANK[a.issue.tone] - TONE_RANK[b.issue.tone] || a.index - b.index).map(({ issue }) => issue);
}

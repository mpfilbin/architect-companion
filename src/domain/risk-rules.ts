import { impactRank, initialImpact, isOpen, residualClass, residualImpact } from "./risks";
import type { ArchitectureRisk, RiskEffect, RiskFrequency } from "./types";

export type RiskStage = "initial" | "residual";

export interface CellFilter {
  stage: RiskStage;
  effect: RiskEffect;
  frequency: RiskFrequency;
}

export function warningsFor(risk: ArchitectureRisk): string[] {
  const warnings: string[] = [];
  if (impactRank(residualImpact(risk)) < impactRank(initialImpact(risk)) && !risk.mitigation.trim()) {
    warnings.push("Residual impact is lower than the initial rating, but no mitigation is recorded.");
  }
  if (impactRank(residualImpact(risk)) > impactRank(initialImpact(risk))) {
    warnings.push("Residual impact is higher than the initial rating. Check the ratings: mitigation should not make a risk worse.");
  }
  if (isOpen(risk) && residualClass(risk) === "unacceptable") {
    warnings.push(
      "Residual impact is Unacceptable. Record a further mitigation, or keep it open for a decision to proceed.",
    );
  }
  return warnings;
}

export function ratedAt(risk: ArchitectureRisk, stage: RiskStage): { effect: RiskEffect; frequency: RiskFrequency } {
  return stage === "initial"
    ? { effect: risk.initialEffect, frequency: risk.initialFrequency }
    : { effect: risk.residualEffect, frequency: risk.residualFrequency };
}

export function matchesCell(risk: ArchitectureRisk, filter: CellFilter): boolean {
  if (!isOpen(risk)) return false;
  const rated = ratedAt(risk, filter.stage);
  return rated.effect === filter.effect && rated.frequency === filter.frequency;
}

export function riskSubtitle(items: ArchitectureRisk[]): string {
  const open = items.filter(isOpen);
  const unacceptable = open.filter((risk) => residualClass(risk) === "unacceptable");
  if (unacceptable.length) return `${unacceptable.length} unacceptable`;
  if (items.length) return `${open.length} open`;
  return "No risks yet";
}

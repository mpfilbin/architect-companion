import type {
  ArchitectureRisk,
  RiskCategory,
  RiskClassification,
  RiskEffect,
  RiskFrequency,
  RiskImpact,
  RiskStatus,
} from "./types";

export const EFFECTS: { id: RiskEffect; label: string }[] = [
  { id: "catastrophic", label: "Catastrophic" },
  { id: "critical", label: "Critical" },
  { id: "marginal", label: "Marginal" },
  { id: "negligible", label: "Negligible" },
];

export const FREQUENCIES: { id: RiskFrequency; label: string }[] = [
  { id: "frequent", label: "Frequent" },
  { id: "likely", label: "Likely" },
  { id: "occasional", label: "Occasional" },
  { id: "seldom", label: "Seldom" },
  { id: "unlikely", label: "Unlikely" },
];

export const IMPACTS: { id: RiskImpact; label: string; color: ImpactColor }[] = [
  { id: "extremely-high", label: "Extremely High", color: "red" },
  { id: "high", label: "High", color: "orange" },
  { id: "moderate", label: "Moderate", color: "yellow" },
  { id: "low", label: "Low", color: "green" },
];

export const CLASSIFICATIONS: {
  id: RiskClassification;
  label: string;
  color: ImpactColor;
  meaning: string;
}[] = [
  {
    id: "unacceptable",
    label: "Unacceptable",
    color: "red",
    meaning: "Needs a mitigation, or an explicit decision to proceed.",
  },
  {
    id: "tolerable",
    label: "Tolerable",
    color: "yellow",
    meaning: "Acceptable only if further mitigation costs more than it saves.",
  },
  {
    id: "acceptable",
    label: "Acceptable",
    color: "green",
    meaning: "Can be carried, and should still be watched.",
  },
];

export const CATEGORIES: { id: RiskCategory; label: string; detail: string }[] = [
  { id: "strategic", label: "Strategic", detail: "Direction, priority, or sponsorship may shift" },
  { id: "financial", label: "Financial", detail: "Cost, funding, or benefit may miss the plan" },
  { id: "organizational", label: "Organizational", detail: "Skills, culture, or ownership may not hold" },
  { id: "technical", label: "Technical", detail: "The design, platform, or integration may fail" },
  { id: "compliance", label: "Compliance", detail: "Law, policy, or audit duties may not be met" },
  { id: "operational", label: "Operational", detail: "Running the result may be unreliable" },
  { id: "schedule", label: "Schedule", detail: "Delivery may slip past a needed date" },
  { id: "external", label: "External", detail: "A supplier, partner, or outside event may intervene" },
];

export const ADM_PHASES: { id: string; label: string; detail: string }[] = [
  { id: "preliminary", label: "Preliminary", detail: "Framework and principles" },
  { id: "A", label: "A · Vision", detail: "Scope, stakeholders, and approval" },
  { id: "B", label: "B · Business", detail: "Business architecture" },
  { id: "C", label: "C · Information", detail: "Data and application architecture" },
  { id: "D", label: "D · Technology", detail: "Technology architecture" },
  { id: "E", label: "E · Solutions", detail: "Opportunities and solutions" },
  { id: "F", label: "F · Migration", detail: "Migration planning" },
  { id: "G", label: "G · Governance", detail: "Implementation governance" },
  { id: "H", label: "H · Change", detail: "Architecture change management" },
  { id: "requirements", label: "Requirements", detail: "Ongoing, across every phase" },
];

export const RISK_STATUSES: { id: RiskStatus; label: string }[] = [
  { id: "identified", label: "Identified" },
  { id: "assessed", label: "Assessed" },
  { id: "mitigating", label: "Mitigating" },
  { id: "monitoring", label: "Monitoring" },
  { id: "closed", label: "Closed" },
];

export const PROCESS_STEPS: { title: string; body: string }[] = [
  {
    title: "Classify",
    body: "Put the risk in a category so someone can own it. The groups here cover strategy, money, the organization, technology, compliance, operations, schedule, and outside events.",
  },
  {
    title: "Identify",
    body: "Name the risk, the ADM phase where it shows up, and the person who carries it.",
  },
  {
    title: "Assess the initial risk",
    body: "Rate the effect if it happens, and how often it is expected, before any mitigation. Those two ratings combine into an impact.",
  },
  {
    title: "Mitigate",
    body: "Record the action that reduces the effect, the frequency, or both.",
  },
  {
    title: "Assess the residual risk",
    body: "Rate effect and frequency again, as they stand after that action. What remains is the residual risk.",
  },
  {
    title: "Monitor",
    body: "Keep open risks visible through implementation. A residual impact that stays Unacceptable needs a further action, or an explicit decision to proceed.",
  },
];

type ImpactColor = "red" | "orange" | "yellow" | "green";

/**
 * Qualitative combination used by the TOGAF risk technique.
 * Rows are effect, columns are frequency: Frequent, Likely, Occasional, Seldom, Unlikely.
 */
const MATRIX: Record<RiskEffect, Record<RiskFrequency, RiskImpact>> = {
  catastrophic: {
    frequent: "extremely-high",
    likely: "extremely-high",
    occasional: "high",
    seldom: "high",
    unlikely: "moderate",
  },
  critical: {
    frequent: "extremely-high",
    likely: "high",
    occasional: "high",
    seldom: "moderate",
    unlikely: "low",
  },
  marginal: {
    frequent: "high",
    likely: "moderate",
    occasional: "moderate",
    seldom: "low",
    unlikely: "low",
  },
  negligible: {
    frequent: "moderate",
    likely: "low",
    occasional: "low",
    seldom: "low",
    unlikely: "low",
  },
};

const IMPACT_RANK: Record<RiskImpact, number> = {
  low: 0,
  moderate: 1,
  high: 2,
  "extremely-high": 3,
};

export function impactOf(effect: RiskEffect, frequency: RiskFrequency): RiskImpact {
  return MATRIX[effect][frequency];
}

export function impactRank(impact: RiskImpact): number {
  return IMPACT_RANK[impact];
}

/**
 * Working classification. TOGAF leaves the cut between Unacceptable,
 * Tolerable, and Acceptable to the organization. This app uses the mapping below.
 */
export function classify(impact: RiskImpact): RiskClassification {
  if (impact === "extremely-high" || impact === "high") return "unacceptable";
  if (impact === "moderate") return "tolerable";
  return "acceptable";
}

export function impactMeta(impact: RiskImpact): { label: string; color: ImpactColor } {
  return IMPACTS.find((item) => item.id === impact) ?? IMPACTS[2];
}

export function classificationMeta(classification: RiskClassification): {
  label: string;
  color: ImpactColor;
} {
  const found = CLASSIFICATIONS.find((item) => item.id === classification);
  return found ?? CLASSIFICATIONS[1];
}

export function labelOf<T extends string>(
  options: { id: T; label: string }[],
  id: string,
): string {
  return options.find((item) => item.id === id)?.label ?? id;
}

export function isOpen(risk: ArchitectureRisk): boolean {
  return risk.status !== "closed";
}

export function initialImpact(risk: ArchitectureRisk): RiskImpact {
  return impactOf(risk.initialEffect, risk.initialFrequency);
}

export function residualImpact(risk: ArchitectureRisk): RiskImpact {
  return impactOf(risk.residualEffect, risk.residualFrequency);
}

export function residualClass(risk: ArchitectureRisk): RiskClassification {
  return classify(residualImpact(risk));
}

export function blankRisk(items: ArchitectureRisk[]): ArchitectureRisk {
  const next =
    items.reduce(
      (max, item) => Math.max(max, Number.parseInt(item.id.split("-")[1] ?? "0", 10) || 0),
      0,
    ) + 1;
  return {
    id: `RSK-${String(next).padStart(3, "0")}`,
    name: "",
    description: "",
    category: "technical",
    admPhase: "G",
    initialEffect: "marginal",
    initialFrequency: "occasional",
    mitigation: "",
    residualEffect: "marginal",
    residualFrequency: "occasional",
    owner: "",
    status: "identified",
    adrIds: [],
    notes: "",
  };
}

export function sortedRisks(items: ArchitectureRisk[]): ArchitectureRisk[] {
  return [...items].sort((left, right) => {
    const closed = Number(left.status === "closed") - Number(right.status === "closed");
    if (closed !== 0) return closed;
    const impact = impactRank(residualImpact(right)) - impactRank(residualImpact(left));
    if (impact !== 0) return impact;
    return left.id.localeCompare(right.id);
  });
}


import type {
  ArchitectureRisk,
  RiskCategory,
  RiskClassification,
  RiskEffect,
  RiskFrequency,
  RiskImpact,
  RiskStatus,
} from "./types";

/** Effect levels, worst first. The details summarize the TOGAF scale in this app's words. */
export const EFFECTS: { id: RiskEffect; label: string; detail: string }[] = [
  { id: "catastrophic", label: "Catastrophic", detail: "A critical financial loss that could threaten the organization's survival." },
  { id: "critical", label: "Critical", detail: "A serious financial loss across more than one line of business, with lost productivity and no return on the investment." },
  { id: "marginal", label: "Marginal", detail: "A minor financial loss in one line of business, and a reduced return on the investment." },
  { id: "negligible", label: "Negligible", detail: "Little effect on a line of business's ability to deliver its products or services." },
];

/** Frequency levels, most often first. The details summarize the TOGAF scale in this app's words. */
export const FREQUENCIES: { id: RiskFrequency; label: string; detail: string }[] = [
  { id: "frequent", label: "Frequent", detail: "Expected to happen very often, or continuously." },
  { id: "likely", label: "Likely", detail: "Expected to happen several times during the transformation." },
  { id: "occasional", label: "Occasional", detail: "Expected to happen now and then." },
  { id: "seldom", label: "Seldom", detail: "Possible, but would probably not happen." },
  { id: "unlikely", label: "Unlikely", detail: "Not expected to happen." },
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

export interface ProcessStep {
  title: string;
  body: string;
  /** Questions to ask while doing the step. */
  questions: string[];
  /** Where the step is recorded in this app. */
  inApp: string;
}

export const PROCESS_STEPS: ProcessStep[] = [
  {
    title: "Classify",
    body: "Put the risk in a category so someone can own it. The groups here cover strategy, money, the organization, technology, compliance, operations, schedule, and outside events.",
    questions: [
      "What kind of risk is it: strategy, money, people, technology, compliance, operations, schedule, or an outside event?",
      "Who in the organization usually handles that kind of risk?",
    ],
    inApp: "Category.",
  },
  {
    title: "Identify",
    body: "Name the risk, the ADM phase where it shows up, and the person who carries it.",
    questions: [
      "What could happen, and what would cause it?",
      "What would it damage: the system, the business, or the plan?",
      "In which ADM phase does it show up, or need handling?",
      "Who will watch it and act on it?",
    ],
    inApp: "Name, Description, ADM phase, and Owner.",
  },
  {
    title: "Assess the initial risk",
    body: "Rate the effect if it happens, and how often it is expected, before any mitigation. Those two ratings combine into an impact.",
    questions: [
      "If it happened today, with nothing done about it, how bad would it be?",
      "How often would it happen if nothing changes?",
    ],
    inApp: "Initial assessment: Effect and Frequency. The impact and its class follow from them.",
  },
  {
    title: "Mitigate",
    body: "Record the action that reduces the effect, the frequency, or both. Accepting the risk as it stands is also a choice, as long as it is made on purpose.",
    questions: [
      "Can you make it less likely, less harmful, or both?",
      "Is the action worth its cost, or is accepting the risk the better decision?",
      "Which architecture decision records that choice?",
    ],
    inApp: "Mitigation, and Linked decisions for the ADRs that mitigate or accept the risk.",
  },
  {
    title: "Assess the residual risk",
    body: "Rate effect and frequency again, as they stand after that action. What remains is the residual risk.",
    questions: [
      "With the action in place, how bad would it be now?",
      "How often would it happen now?",
      "Is the result Acceptable, or at least Tolerable?",
    ],
    inApp: "Residual assessment: Effect and Frequency.",
  },
  {
    title: "Monitor",
    body: "Keep open risks visible through implementation. A residual impact that stays Unacceptable needs a further action, or an explicit decision to proceed.",
    questions: [
      "Is the mitigation actually in place, and is it working?",
      "Have the ratings changed since the last review?",
      "Has any new risk appeared?",
    ],
    inApp: "Status, Notes for review dates and evidence, and the Register and Heat map tabs.",
  },
];

/**
 * What each ADM phase is for, what it produces, and the risk work that belongs there, in this app's words.
 * Keyed by the ADM_PHASES ids, in the same order.
 */
export const ADM_GUIDE: { id: string; purpose: string; outputs: string; risk: string }[] = [
  {
    id: "preliminary",
    purpose: "Prepare the organization for architecture work: who does it, which principles guide it, and how the framework is tailored.",
    outputs: "Architecture principles, a tailored framework, and the organizational model for architecture.",
    risk: "Agree the categories, the rating scales, and where Acceptable ends, in line with the organization's own risk policy.",
  },
  {
    id: "A",
    purpose: "Set the scope, identify the stakeholders, describe the target in outline, and get approval to proceed.",
    outputs: "The Architecture Vision and the Statement of Architecture Work.",
    risk: "Identify the first risks to the transformation and how each will be handled, before the work is approved.",
  },
  {
    id: "B",
    purpose: "Describe the business as it is and as it should be: capabilities, processes, organization, and the gaps between them.",
    outputs: "The baseline and target business architecture, and its gap analysis.",
    risk: "Look for risks in the business change itself: new processes, changed roles, and capabilities the organization lacks.",
  },
  {
    id: "C",
    purpose: "Describe the data and the applications, as they are and as they should be, and the gaps between them.",
    outputs: "The baseline and target data and application architectures, and their gap analysis.",
    risk: "Look for risks in data quality, data migration, and dependencies between applications.",
  },
  {
    id: "D",
    purpose: "Describe the technology that will host the applications and data, as it is and as it should be.",
    outputs: "The baseline and target technology architecture, and its gap analysis.",
    risk: "Look for risks in platforms, capacity, suppliers, and technology nearing end of life.",
  },
  {
    id: "E",
    purpose: "Consolidate the gaps from B to D into work packages, and define the transition architectures on the way to the target.",
    outputs: "Work packages, transition architectures, and a first implementation and migration plan.",
    risk: "Weigh risk when choosing and grouping the work, and check the organization is ready for the change.",
  },
  {
    id: "F",
    purpose: "Order the work packages by value, cost, and risk, and finalize the plan for moving to the target.",
    outputs: "The finalized implementation and migration plan.",
    risk: "Turn mitigations into planned work, and rate the residual risk each step of the plan leaves behind.",
  },
  {
    id: "G",
    purpose: "Oversee the implementation so that what is built conforms to the architecture.",
    outputs: "Architecture contracts and compliance assessments.",
    risk: "Monitor: check that mitigations are delivered, and re-rate risks as the implementation goes on.",
  },
  {
    id: "H",
    purpose: "Manage changes to the architecture once it is in place, and decide when a change needs a new cycle.",
    outputs: "Change requests, and updates to the architecture or a new cycle of the ADM.",
    risk: "Re-assess the risks a change touches, and look for new ones it brings.",
  },
  {
    id: "requirements",
    purpose: "Keep the architecture requirements current throughout. It sits at the centre and feeds every phase.",
    outputs: "The architecture requirements specification and the requirements repository.",
    risk: "A changed requirement can create or retire a risk. Review the register when requirements move.",
  },
];

/** Practical habits for keeping the register useful. */
export const RISK_TIPS: string[] = [
  "Rate the residual risk for the mitigation you have, not the one you hope for.",
  "Give every risk one named owner. A team is fine; everyone is not.",
  "Describe the cause and the consequence, not just the event. \"If the payment provider fails, checkout stops\" says more than \"Provider risk\".",
  "Accepting a risk is a decision. Record it in an ADR and link it, so the reasoning survives.",
  "Review open risks at each phase gate, and close the ones that no longer apply.",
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


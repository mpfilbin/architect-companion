export interface ProjectSummary {
  folderPath: string;
  name: string;
  description: string;
  created: string;
  updated: string;
  counts: {
    gaps: number;
    workPackages: number;
    transitions: number;
    workPackagesDone: number;
    stakeholders: number;
    principles: number;
    reviews: number;
    changeRequests: number;
    decisions: number;
    characteristics: number;
    requirements: number;
    risks: number;
    diagrams: number;
    sketches: number;
    notes: number;
    blocks: number;
  };
  primaryStyleId: string;
  drivingCharacteristics: string[];
  visionState: VisionState;
}

export interface RecentProject {
  folderPath: string;
  name: string;
  openedAt: string;
  missing: boolean;
}

/** What happens to a block between today (the baseline) and the target. */
export type BlockState = "retained" | "changed" | "retired" | "new";
/** The part of the architecture a block belongs to; empty when not set. */
export type BlockDomain = "business" | "application" | "data" | "technology" | "";

export interface BuildingBlock {
  id: string;
  name: string;
  kind: string;
  responsibility: string;
  technology: string;
  dependsOn: string[];
  state: BlockState;
  domain: BlockDomain;
  /** What happens to the block and why. Expected for every state but retained. */
  change: string;
}

export interface ArchitectureDoc {
  /** The chosen style, which is the target. */
  primaryStyleId: string;
  /** The style the system has today, when it is moving to another. */
  baselineStyleId: string;
  integrationPattern: string;
  blocks: BuildingBlock[];
}

export type AdrStatus = "proposed" | "accepted" | "deprecated" | "superseded";

export interface Adr {
  fileName: string;
  id: string;
  title: string;
  status: AdrStatus;
  date: string;
  supersedes: string;
  supersededBy: string;
  tags: string[];
  context: string;
  decision: string;
  consequences: string;
  alternatives: string;
  compliance: string;
  notes: string;
  /** Text between the frontmatter and the first `## ` heading. Not shown in the form. */
  preamble: string;
  /** `## ` sections with headings the form does not know, in file order. */
  extraSections: { heading: string; body: string }[];
  /** Frontmatter keys other than the seven known ones. */
  extraFrontmatter: Record<string, unknown>;
}

export interface QualityScenario {
  source: string;
  stimulus: string;
  environment: string;
  response: string;
  measure: string;
}

export interface QualityItem {
  id: string;
  catalogId: string;
  name: string;
  category: string;
  definition: string;
  priority: "high" | "medium" | "low";
  driving: boolean;
  scenario: QualityScenario;
  /** ADR ids (e.g. "0003") that address this characteristic. */
  adrIds: string[];
  notes: string;
}

export interface TradeoffNote {
  id: string;
  leftId: string;
  rightId: string;
  decision: string;
  adrFileName: string;
}

export interface QualityDoc {
  items: QualityItem[];
  tradeoffs: TradeoffNote[];
}

export type RequirementType =
  | "functional"
  | "non-functional"
  | "business-constraint"
  | "technical-constraint"
  | "assumption";

export type Moscow = "must" | "should" | "could" | "wont";
export type RequirementStatus = "captured" | "qualified" | "accepted" | "rejected";

export interface Requirement {
  id: string;
  statement: string;
  type: RequirementType;
  priority: Moscow;
  source: string;
  status: RequirementStatus;
  acceptanceCriteria: string;
  linkedCharacteristics: string[];
  /** ADR ids (e.g. "0003") this requirement is traced to. */
  adrIds: string[];
  notes: string;
}

export interface RequirementsDoc {
  items: Requirement[];
}

export type LinkKind = "decision" | "requirement" | "quality";

/** A reference from one item to another in the same project. `kind` is a LinkKind, or one a newer version added. */
export interface ItemLink {
  kind: string;
  id: string;
}

export type PrincipleCategory = "general" | "business" | "data" | "application" | "technology";
export type PrincipleStatus = "proposed" | "accepted" | "retired";

export interface Principle {
  id: string;
  name: string;
  category: PrincipleCategory;
  statement: string;
  rationale: string;
  implications: string;
  status: PrincipleStatus;
  owner: string;
  links: ItemLink[];
  notes: string;
}

export interface PrinciplesDoc {
  items: Principle[];
}

export type ReviewStatus = "planned" | "in-progress" | "done";
/** What a compliance review found. "Not assessed" until it is done and judged. */
export type ReviewOutcome = "not-assessed" | "compliant" | "departure" | "non-compliant";

/** A check, in ADM phase G, that delivered work conforms to the architecture. */
export interface ComplianceReview {
  id: string;
  name: string;
  status: ReviewStatus;
  outcome: ReviewOutcome;
  /** When it was held, as a date (YYYY-MM-DD); empty when not set. Text written by hand in an earlier build is kept as it is. */
  date: string;
  reviewer: string;
  workPackageIds: string[];
  blockIds: string[];
  findings: string;
  /** For a departure: what differs and why it is accepted. */
  departure: string;
  links: ItemLink[];
  notes: string;
}

export interface ReviewsDoc {
  items: ComplianceReview[];
}

export type ChangeStatus = "raised" | "assessed" | "approved" | "rejected" | "implemented";
/** How big a change is, after TOGAF phase H. "Not assessed" until someone judges it. */
export type ChangeAssessment = "not-assessed" | "simplification" | "incremental" | "re-architecting";

/** A request, in ADM phase H, to change the architecture once it is in place. */
export interface ChangeRequest {
  id: string;
  name: string;
  status: ChangeStatus;
  assessment: ChangeAssessment;
  /** Who or what raised it, as the user writes it. */
  source: string;
  /** When it was raised, as a date (YYYY-MM-DD); empty when not set. */
  raisedOn: string;
  description: string;
  impact: string;
  reviewIds: string[];
  workPackageIds: string[];
  blockIds: string[];
  links: ItemLink[];
  notes: string;
}

export interface ChangeRequestsDoc {
  items: ChangeRequest[];
}

export type Level = "high" | "medium" | "low";

export interface Stakeholder {
  id: string;
  name: string;
  role: string;
  concerns: string;
  influence: Level;
  interest: Level;
  links: ItemLink[];
  notes: string;
}

export interface StakeholdersDoc {
  items: Stakeholder[];
}

export type WorkPackageStatus = "proposed" | "planned" | "in-progress" | "done" | "dropped";

/** A stage on the way from today's architecture to the target. */
export interface Transition {
  id: string;
  name: string;
  /** Free text, such as "Q2 2027". */
  timing: string;
  description: string;
}

/** A piece of work that closes one or more gaps. */
export interface WorkPackage {
  id: string;
  name: string;
  description: string;
  status: WorkPackageStatus;
  /** The transition it belongs to, or empty for none. */
  transitionId: string;
  /** The building blocks it changes, retires or creates. */
  blockIds: string[];
  /** Work packages that must finish first. */
  dependsOn: string[];
  value: Level | "";
  effort: Level | "";
  risk: Level | "";
  owner: string;
  links: ItemLink[];
  notes: string;
}

export interface RoadmapDoc {
  /** In order, earliest first. */
  transitions: Transition[];
  workPackages: WorkPackage[];
}

export type VisionStatus = "draft" | "approved";
/** `none` is a vision nobody has written anything in yet. */
export type VisionState = "none" | VisionStatus;

export interface VisionDoc {
  vision: string;
  /** Short entries, one per driver, goal or scope item. */
  drivers: string[];
  goals: string[];
  inScope: string[];
  outOfScope: string[];
  status: VisionStatus;
  approvedBy: string;
  approvedOn: string;
}

export type RiskEffect = "catastrophic" | "critical" | "marginal" | "negligible";
export type RiskFrequency = "frequent" | "likely" | "occasional" | "seldom" | "unlikely";
export type RiskImpact = "extremely-high" | "high" | "moderate" | "low";
export type RiskClassification = "unacceptable" | "tolerable" | "acceptable";
export type RiskCategory =
  | "strategic"
  | "financial"
  | "organizational"
  | "technical"
  | "compliance"
  | "operational"
  | "schedule"
  | "external";
export type RiskStatus = "identified" | "assessed" | "mitigating" | "monitoring" | "closed";

export interface ArchitectureRisk {
  id: string;
  name: string;
  description: string;
  category: RiskCategory;
  admPhase: string;
  initialEffect: RiskEffect;
  initialFrequency: RiskFrequency;
  mitigation: string;
  residualEffect: RiskEffect;
  residualFrequency: RiskFrequency;
  owner: string;
  status: RiskStatus;
  /** ADR ids (e.g. "0003") that respond to this risk. */
  adrIds: string[];
  notes: string;
}

export interface RisksDoc {
  items: ArchitectureRisk[];
}

export interface DiagramInfo {
  fileName: string;
  title: string;
  type: string;
  updatedAt: string;
}

export interface DiagramDoc extends DiagramInfo {
  source: string;
}

export interface SketchInfo {
  fileName: string;
  title: string;
  updatedAt: string;
}

export interface SketchDoc extends SketchInfo {
  snapshot: unknown;
}

export interface AppSettings {
  krokiUrl: string;
}

/** The newest project format this version reads and writes. A project with a higher number opens read-only. */
export const SCHEMA_VERSION = 2;
/** What new projects are stamped with, and a project without a number is taken to have. */
export const BASE_SCHEMA_VERSION = 1;
/** Format 2: a building block may have the `business` domain. A project is stamped 2 only when it uses one. */
export const BUSINESS_FORMAT = 2;

export interface ProjectMeta {
  schemaVersion: number;
  name: string;
  description: string;
  created: string;
  updated: string;
  /** Ids of items that were deleted; a new item never takes one, so a stale link cannot attach to it. */
  retiredIds: string[];
}

/** Every structured document in a project; input to health and traceability. */
export interface ProjectData {
  vision: VisionDoc;
  stakeholders: StakeholdersDoc;
  principles: PrinciplesDoc;
  roadmap: RoadmapDoc;
  reviews: ReviewsDoc;
  changeRequests: ChangeRequestsDoc;
  architecture: ArchitectureDoc;
  adrs: Adr[];
  quality: QualityDoc;
  requirements: RequirementsDoc;
  risks: RisksDoc;
}

/** Everything the UI needs from one load of a project. */
export interface ProjectSnapshot extends ProjectData {
  meta: ProjectMeta;
  diagramCount: number;
  sketchCount: number;
  noteCount: number;
}

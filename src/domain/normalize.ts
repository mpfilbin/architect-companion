import type {
  ArchitectureDoc,
  ArchitectureRisk,
  BuildingBlock,
  ItemLink,
  ChangeRequest,
  ChangeRequestsDoc,
  ComplianceReview,
  Principle,
  PrinciplesDoc,
  ReviewsDoc,
  RoadmapDoc,
  Stakeholder,
  StakeholdersDoc,
  Transition,
  WorkPackage,
  VisionDoc,
  ProjectMeta,
  QualityDoc,
  QualityItem,
  Requirement,
  ReportSelection,
  RequirementsDoc,
  RisksDoc,
  TradeoffNote,
} from "./types";
import { ADM_PHASES } from "./adm";
import { REQUIREMENT_PRIORITIES, REQUIREMENT_STATUSES, REQUIREMENT_TYPES } from "./requirements";
import { CATEGORIES, EFFECTS, FREQUENCIES, RISK_STATUSES as RISK_STATUS_OPTIONS } from "./risks";
import { BASE_SCHEMA_VERSION } from "./types";

// Ported from $APP/main/services/project-store.ts and fs-utils.ts. Behavior must not change:
// projects written by the app have to load identically.

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

export function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function list<T>(value: unknown, normalize: (item: unknown) => T | null): T[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const normalized = normalize(item);
    return normalized ? [normalized] : [];
  });
}

export function normalizeMeta(value: unknown, folderPath: string): ProjectMeta {
  if (!isRecord(value) || typeof value.name !== "string") {
    throw new Error(`architect.json in ${folderPath} is missing a project name`);
  }
  return {
    schemaVersion: typeof value.schemaVersion === "number" ? value.schemaVersion : BASE_SCHEMA_VERSION,
    name: value.name,
    description: asString(value.description),
    created: asString(value.created, new Date().toISOString()),
    updated: asString(value.updated, new Date().toISOString()),
    retiredIds: asStringList(value.retiredIds),
    ...(isRecord(value.report) ? { report: normalizeReport(value.report) } : {}),
  };
}

/** A kind with no list stays without one: that means "everything", which an empty list does not. */
function normalizeReport(value: Record<string, unknown>): ReportSelection {
  return {
    ...(Array.isArray(value.diagrams) ? { diagrams: asStringList(value.diagrams) } : {}),
    ...(Array.isArray(value.sketches) ? { sketches: asStringList(value.sketches) } : {}),
  };
}

function normalizeBlock(value: unknown): BuildingBlock | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  return {
    id: value.id,
    name: asString(value.name, "Untitled"),
    kind: asString(value.kind, "Component"),
    responsibility: asString(value.responsibility),
    technology: asString(value.technology),
    dependsOn: asStringList(value.dependsOn),
    state: oneOf(value.state, ["retained", "changed", "retired", "new"] as const, "retained"),
    domain: oneOf(value.domain, ["business", "application", "data", "technology", ""] as const, ""),
    change: asString(value.change),
  };
}

export function normalizeArchitecture(value: unknown): ArchitectureDoc {
  const record = isRecord(value) ? value : {};
  // "Orchestrated services" was folded into Microservices as an integration pattern.
  const legacyOrchestration = record.primaryStyleId === "orchestration";
  return {
    primaryStyleId: legacyOrchestration ? "microservices" : asString(record.primaryStyleId),
    baselineStyleId: asString(record.baselineStyleId),
    integrationPattern:
      asString(record.integrationPattern) || (legacyOrchestration ? "orchestration" : ""),
    blocks: list(record.blocks, normalizeBlock),
  };
}

function normalizeQualityItem(value: unknown): QualityItem | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  const scenario = isRecord(value.scenario) ? value.scenario : {};
  const priority =
    value.priority === "high" || value.priority === "low" ? value.priority : "medium";
  return {
    id: value.id,
    catalogId: asString(value.catalogId),
    name: asString(value.name, "Characteristic"),
    category: asString(value.category),
    definition: asString(value.definition),
    priority,
    driving: value.driving === true,
    scenario: {
      source: asString(scenario.source),
      stimulus: asString(scenario.stimulus),
      environment: asString(scenario.environment),
      response: asString(scenario.response),
      measure: asString(scenario.measure),
    },
    adrIds: asStringList(value.adrIds),
    notes: asString(value.notes),
  };
}

function normalizeTradeoff(value: unknown): TradeoffNote | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  return {
    id: value.id,
    leftId: asString(value.leftId),
    rightId: asString(value.rightId),
    decision: asString(value.decision),
    adrFileName: asString(value.adrFileName),
  };
}

export function normalizeQuality(value: unknown): QualityDoc {
  const record = isRecord(value) ? value : {};
  return {
    items: list(record.items, normalizeQualityItem),
    tradeoffs: list(record.tradeoffs, normalizeTradeoff),
  };
}

// The ids come from the lists the screens use, so a value added there is not quietly reset to the default here.
const REQUIREMENT_TYPE_IDS = REQUIREMENT_TYPES.map((entry) => entry.value);
const PRIORITIES = REQUIREMENT_PRIORITIES.map((entry) => entry.value);
const REQ_STATUSES = REQUIREMENT_STATUSES.map((entry) => entry.value);

function normalizeRequirement(value: unknown): Requirement | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  return {
    id: value.id,
    statement: asString(value.statement),
    type: oneOf(value.type, REQUIREMENT_TYPE_IDS, "functional"),
    priority: oneOf(value.priority, PRIORITIES, "should"),
    source: asString(value.source),
    status: oneOf(value.status, REQ_STATUSES, "captured"),
    acceptanceCriteria: asString(value.acceptanceCriteria),
    linkedCharacteristics: asStringList(value.linkedCharacteristics),
    adrIds: asStringList(value.adrIds),
    notes: asString(value.notes),
  };
}

export function normalizeRequirements(value: unknown): RequirementsDoc {
  const record = isRecord(value) ? value : {};
  return { items: list(record.items, normalizeRequirement) };
}

const RISK_EFFECTS = EFFECTS.map((entry) => entry.id);
const RISK_FREQUENCIES = FREQUENCIES.map((entry) => entry.id);
const RISK_CATEGORIES = CATEGORIES.map((entry) => entry.id);
const RISK_STATUSES = RISK_STATUS_OPTIONS.map((entry) => entry.id);
const ADM_PHASE_IDS = ADM_PHASES.map((phase) => phase.id);

function normalizeRisk(value: unknown): ArchitectureRisk | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  const initialEffect = oneOf(value.initialEffect, RISK_EFFECTS, "marginal");
  const initialFrequency = oneOf(value.initialFrequency, RISK_FREQUENCIES, "occasional");
  return {
    id: value.id,
    name: asString(value.name),
    description: asString(value.description),
    category: oneOf(value.category, RISK_CATEGORIES, "technical"),
    admPhase: oneOf(value.admPhase, ADM_PHASE_IDS, "G"),
    initialEffect,
    initialFrequency,
    mitigation: asString(value.mitigation),
    residualEffect: oneOf(value.residualEffect, RISK_EFFECTS, initialEffect),
    residualFrequency: oneOf(value.residualFrequency, RISK_FREQUENCIES, initialFrequency),
    owner: asString(value.owner),
    status: oneOf(value.status, RISK_STATUSES, "identified"),
    adrIds: asStringList(value.adrIds),
    notes: asString(value.notes),
  };
}

export function normalizeRisks(value: unknown): RisksDoc {
  const record = isRecord(value) ? value : {};
  return { items: list(record.items, normalizeRisk) };
}

const PRINCIPLE_CATEGORY_IDS = ["general", "business", "data", "application", "technology"] as const;
const PRINCIPLE_STATUS_IDS = ["proposed", "accepted", "retired"] as const;

/** Keeps a link of any kind, so one a newer version added is not lost. */
function normalizeLink(value: unknown): ItemLink | null {
  return isRecord(value) && typeof value.kind === "string" && typeof value.id === "string" ? { kind: value.kind, id: value.id } : null;
}

function normalizePrinciple(value: unknown): Principle | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  return {
    id: value.id,
    name: asString(value.name),
    category: oneOf(value.category, PRINCIPLE_CATEGORY_IDS, "general"),
    statement: asString(value.statement),
    rationale: asString(value.rationale),
    implications: asString(value.implications),
    status: oneOf(value.status, PRINCIPLE_STATUS_IDS, "proposed"),
    owner: asString(value.owner),
    links: list(value.links, normalizeLink),
    notes: asString(value.notes),
  };
}

export function normalizePrinciples(value: unknown): PrinciplesDoc {
  const record = isRecord(value) ? value : {};
  return { items: list(record.items, normalizePrinciple) };
}

const REVIEW_STATUS_IDS = ["planned", "in-progress", "done"] as const;
const REVIEW_OUTCOME_IDS = ["not-assessed", "compliant", "departure", "non-compliant"] as const;

function normalizeReview(value: unknown): ComplianceReview | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  return {
    id: value.id,
    name: asString(value.name),
    status: oneOf(value.status, REVIEW_STATUS_IDS, "planned"),
    outcome: oneOf(value.outcome, REVIEW_OUTCOME_IDS, "not-assessed"),
    date: asString(value.date),
    reviewer: asString(value.reviewer),
    workPackageIds: asStringList(value.workPackageIds),
    blockIds: asStringList(value.blockIds),
    findings: asString(value.findings),
    departure: asString(value.departure),
    links: list(value.links, normalizeLink),
    notes: asString(value.notes),
  };
}

const CHANGE_STATUS_IDS = ["raised", "assessed", "approved", "rejected", "implemented"] as const;
const CHANGE_ASSESSMENT_IDS = ["not-assessed", "simplification", "incremental", "re-architecting"] as const;

function normalizeChangeRequest(value: unknown): ChangeRequest | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  return {
    id: value.id,
    name: asString(value.name),
    status: oneOf(value.status, CHANGE_STATUS_IDS, "raised"),
    assessment: oneOf(value.assessment, CHANGE_ASSESSMENT_IDS, "not-assessed"),
    source: asString(value.source),
    raisedOn: asString(value.raisedOn),
    description: asString(value.description),
    impact: asString(value.impact),
    reviewIds: asStringList(value.reviewIds),
    workPackageIds: asStringList(value.workPackageIds),
    blockIds: asStringList(value.blockIds),
    links: list(value.links, normalizeLink),
    notes: asString(value.notes),
  };
}

export function normalizeChangeRequests(value: unknown): ChangeRequestsDoc {
  const record = isRecord(value) ? value : {};
  return { items: list(record.items, normalizeChangeRequest) };
}

export function normalizeReviews(value: unknown): ReviewsDoc {
  const record = isRecord(value) ? value : {};
  return { items: list(record.items, normalizeReview) };
}

const LEVEL_IDS = ["high", "medium", "low"] as const;

function normalizeStakeholder(value: unknown): Stakeholder | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  return {
    id: value.id,
    name: asString(value.name),
    role: asString(value.role),
    concerns: asString(value.concerns),
    influence: oneOf(value.influence, LEVEL_IDS, "medium"),
    interest: oneOf(value.interest, LEVEL_IDS, "medium"),
    links: list(value.links, normalizeLink),
    notes: asString(value.notes),
  };
}

export function normalizeStakeholders(value: unknown): StakeholdersDoc {
  const record = isRecord(value) ? value : {};
  return { items: list(record.items, normalizeStakeholder) };
}

const RATING_IDS = ["high", "medium", "low", ""] as const;
const WORK_PACKAGE_STATUS_IDS = ["proposed", "planned", "in-progress", "done", "dropped"] as const;

function normalizeTransition(value: unknown): Transition | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  return { id: value.id, name: asString(value.name), timing: asString(value.timing), description: asString(value.description) };
}

function normalizeWorkPackage(value: unknown): WorkPackage | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  return {
    id: value.id,
    name: asString(value.name),
    description: asString(value.description),
    status: oneOf(value.status, WORK_PACKAGE_STATUS_IDS, "proposed"),
    transitionId: asString(value.transitionId),
    blockIds: asStringList(value.blockIds),
    dependsOn: asStringList(value.dependsOn),
    value: oneOf(value.value, RATING_IDS, ""),
    effort: oneOf(value.effort, RATING_IDS, ""),
    risk: oneOf(value.risk, RATING_IDS, ""),
    owner: asString(value.owner),
    links: list(value.links, normalizeLink),
    notes: asString(value.notes),
  };
}

export function normalizeRoadmap(value: unknown): RoadmapDoc {
  const record = isRecord(value) ? value : {};
  return { transitions: list(record.transitions, normalizeTransition), workPackages: list(record.workPackages, normalizeWorkPackage) };
}

/** A list of short entries: trimmed, with blanks dropped. Text from an earlier form becomes one entry per line. */
function asEntries(value: unknown): string[] {
  const entries = typeof value === "string" ? value.split(/\r?\n/) : asStringList(value);
  return entries.map((entry) => entry.trim()).filter(Boolean);
}

export function normalizeVision(value: unknown): VisionDoc {
  const record = isRecord(value) ? value : {};
  return {
    vision: asString(record.vision),
    drivers: asEntries(record.drivers),
    goals: asEntries(record.goals),
    inScope: asEntries(record.inScope),
    outOfScope: asEntries(record.outOfScope),
    status: oneOf(record.status, ["draft", "approved"] as const, "draft"),
    approvedBy: asString(record.approvedBy),
    approvedOn: asString(record.approvedOn),
  };
}

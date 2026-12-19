import { removeById } from "../kernel/collections";
import { blankChangeRequest } from "../domain/change-requests";
import {
  normalizeChangeRequests,
  normalizeQuality,
  normalizeRequirements,
  normalizeReviews,
  normalizeRisks,
  normalizeRoadmap,
  normalizeStakeholders,
} from "../domain/normalize";
import { blankPrinciple, normalizePrinciples, type Principle, type PrinciplesDoc } from "../principles/model/principles";
import { blankRequirement } from "../domain/requirements";
import { blankReview } from "../domain/reviews";
import { blankRisk } from "../domain/risks";
import { blankTransition, blankWorkPackage } from "../domain/roadmap";
import { blankStakeholder } from "../domain/stakeholders";
import type {
  ArchitectureRisk,
  ChangeRequest,
  ChangeRequestsDoc,
  ComplianceReview,
  QualityDoc,
  QualityItem,
  Requirement,
  RequirementsDoc,
  ReviewsDoc,
  RisksDoc,
  RoadmapDoc,
  Stakeholder,
  StakeholdersDoc,
  Transition,
  WorkPackage,
} from "../domain/types";
import type { CollectionSpec } from "./CollectionRepository";
import { PROJECT_FILES } from "./paths";

/** The rules for saving and deleting each list kept in a JSON document. They move into their modules in Phase 6. */

export const principles: CollectionSpec<PrinciplesDoc, Principle> = {
  file: PROJECT_FILES.principles,
  normalize: normalizePrinciples,
  list: (doc) => doc.items,
  withList: (doc, items) => ({ ...doc, items }),
  validate: (item) => {
    if (!item.name.trim()) throw new Error("Principle name is required");
    if (!item.statement.trim()) throw new Error("Principle statement is required");
  },
  nextId: (_item, items) => blankPrinciple(items).id,
  retiresIds: true,
};

export const requirements: CollectionSpec<RequirementsDoc, Requirement> = {
  file: PROJECT_FILES.requirements,
  normalize: normalizeRequirements,
  list: (doc) => doc.items,
  withList: (doc, items) => ({ ...doc, items }),
  validate: (item) => {
    if (!item.statement.trim()) throw new Error("Requirement statement is required");
  },
  nextId: (item, items) => blankRequirement(item.type, items).id,
  retiresIds: true,
};

export const risks: CollectionSpec<RisksDoc, ArchitectureRisk> = {
  file: PROJECT_FILES.risks,
  normalize: normalizeRisks,
  list: (doc) => doc.items,
  withList: (doc, items) => ({ ...doc, items }),
  validate: (item) => {
    if (!item.name.trim()) throw new Error("Risk name is required");
  },
  nextId: (_item, items) => blankRisk(items).id,
  retiresIds: true,
};

export const stakeholders: CollectionSpec<StakeholdersDoc, Stakeholder> = {
  file: PROJECT_FILES.stakeholders,
  normalize: normalizeStakeholders,
  list: (doc) => doc.items,
  withList: (doc, items) => ({ ...doc, items }),
  validate: (item) => {
    if (!item.name.trim()) throw new Error("Stakeholder name is required");
  },
  nextId: (_item, items) => blankStakeholder(items).id,
  retiresIds: true,
};

export const reviews: CollectionSpec<ReviewsDoc, ComplianceReview> = {
  file: PROJECT_FILES.reviews,
  normalize: normalizeReviews,
  list: (doc) => doc.items,
  withList: (doc, items) => ({ ...doc, items }),
  validate: (item) => {
    if (!item.name.trim()) throw new Error("Review name is required");
  },
  prepare: (item) => ({
    ...item,
    name: item.name.trim(),
    date: item.date.trim(),
    reviewer: item.reviewer.trim(),
    // The outcome only means something once the review is done.
    outcome: item.status === "done" ? item.outcome : "not-assessed",
  }),
  nextId: (_item, items) => blankReview(items).id,
  retiresIds: true,
};

export const changeRequests: CollectionSpec<ChangeRequestsDoc, ChangeRequest> = {
  file: PROJECT_FILES.changeRequests,
  normalize: normalizeChangeRequests,
  list: (doc) => doc.items,
  withList: (doc, items) => ({ ...doc, items }),
  validate: (item) => {
    if (!item.name.trim()) throw new Error("Change request name is required");
  },
  prepare: (item) => ({ ...item, name: item.name.trim(), source: item.source.trim(), raisedOn: item.raisedOn.trim() }),
  nextId: (_item, items) => blankChangeRequest(items).id,
  retiresIds: true,
};

export const workPackages: CollectionSpec<RoadmapDoc, WorkPackage> = {
  file: PROJECT_FILES.roadmap,
  normalize: normalizeRoadmap,
  list: (doc) => doc.workPackages,
  withList: (doc, workPackages) => ({ ...doc, workPackages }),
  validate: (item) => {
    if (!item.name.trim()) throw new Error("Work package name is required");
  },
  nextId: (_item, items) => blankWorkPackage(items).id,
  // After numbering, so a package never depends on itself under its final id.
  finish: (item) => ({ ...item, name: item.name.trim(), owner: item.owner.trim(), dependsOn: item.dependsOn.filter((id) => id !== item.id) }),
  retiresIds: true,
};

export const transitions: CollectionSpec<RoadmapDoc, Transition> = {
  file: PROJECT_FILES.roadmap,
  normalize: normalizeRoadmap,
  list: (doc) => doc.transitions,
  withList: (doc, transitions) => ({ ...doc, transitions }),
  validate: (item) => {
    if (!item.name.trim()) throw new Error("Transition name is required");
  },
  prepare: (item) => ({ ...item, name: item.name.trim(), timing: item.timing.trim() }),
  nextId: (_item, items) => blankTransition(items).id,
  retiresIds: true,
  /** Removes a transition; its work packages become unscheduled. */
  remove: (doc, id) => ({
    ...doc,
    transitions: removeById(doc.transitions, id),
    workPackages: doc.workPackages.map((item) => (item.transitionId === id ? { ...item, transitionId: "" } : item)),
  }),
};

/** Characteristics are ranked by their place in the list, and keep their ids when deleted. */
export const qualityItems: CollectionSpec<QualityDoc, QualityItem> = {
  file: PROJECT_FILES.quality,
  normalize: normalizeQuality,
  list: (doc) => doc.items,
  withList: (doc, items) => ({ ...doc, items }),
  retiresIds: false,
};

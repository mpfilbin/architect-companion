import { normalizePath } from "../kernel/normalize-path";

/** Fixed, app-compatible project layout (relative to the project root). */
export const PROJECT_FILES = {
  meta: "architect.json",
  architecture: "architecture/system.json",
  quality: "quality/characteristics.json",
  requirements: "requirements/requirements.json",
  risks: "risks/risks.json",
  principles: "principles/principles.json",
  stakeholders: "stakeholders/stakeholders.json",
  vision: "vision/vision.json",
  roadmap: "roadmap/roadmap.json",
  reviews: "governance/reviews.json",
  changeRequests: "governance/change-requests.json",
} as const;

export const PROJECT_FOLDERS = [
  "decisions",
  "diagrams",
  "sketches",
  "notes",
  "architecture",
  "quality",
  "requirements",
  "risks",
] as const;

export const DIAGRAM_EXTENSIONS = [
  ".puml", ".c4", ".mmd", ".dot", ".d2", ".dsl", ".bpmn", ".excalidraw", ".ditaa", ".diag", ".erd",
];
export const SKETCH_EXTENSION = ".tldr";

function hasDotSegment(path: string): boolean {
  return path.split(/[\\/]/).some((segment) => segment === ".." || segment === ".");
}

/** Validates and normalizes a project root (a vault-relative folder path, never the vault root). */
export function assertProjectRoot(root: string): string {
  if (typeof root !== "string" || !root.trim()) throw new Error("Project folder is required");
  if (hasDotSegment(root)) throw new Error("Project folder is not valid");
  const normalized = normalizePath(root);
  if (normalized === "/") throw new Error("Project folder is required");
  return normalized;
}

/** Joins a fixed relative path onto the root; throws if the result could leave the root. */
export function projectPath(root: string, relative: string): string {
  if (hasDotSegment(relative)) throw new Error("Path is outside the project folder");
  const path = normalizePath(`${root}/${relative}`);
  if (!path.startsWith(`${root}/`)) throw new Error("Path is outside the project folder");
  return path;
}

export function isValidDecisionFileName(name: string): boolean {
  return (
    typeof name === "string" &&
    name.endsWith(".md") &&
    name.length > ".md".length &&
    !name.startsWith(".") &&
    !name.includes("/") &&
    !name.includes("\\")
  );
}

export function decisionPath(root: string, fileName: string): string {
  if (!isValidDecisionFileName(fileName)) throw new Error("Decision file name is not valid");
  return projectPath(root, `decisions/${fileName}`);
}

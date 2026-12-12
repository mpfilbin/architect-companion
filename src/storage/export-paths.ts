/** Below these, exports mirror the folders of the diagram or sketch they came from. */
const EXPORT_ROOTS = ["diagrams/exports/", "report-assets/", "sketches/exports/"];
const EXPORT_FILES = new Set(["Architecture report.md", "Architecture report.pdf"]);

/** Whether `relative` (a project-relative path) is one of the few places the plugin writes an export (C-1). */
export function isAllowedExport(relative: string): boolean {
  if (EXPORT_FILES.has(relative)) return true;
  const root = EXPORT_ROOTS.find((candidate) => relative.startsWith(candidate));
  if (!root) return false;
  return relative
    .slice(root.length)
    .split("/")
    .every((segment) => segment !== "" && !segment.startsWith(".") && !segment.includes("\\"));
}


export type ModuleId = "overview" | "adm" | "vision" | "principles" | "architecture" | "roadmap" | "governance" | "requirements" | "quality" | "risks" | "decisions" | "diagrams" | "sketches" | "notes";

export const MODULE_IDS: readonly ModuleId[] = ["overview", "adm", "vision", "principles", "architecture", "roadmap", "governance", "requirements", "quality", "risks", "decisions", "diagrams", "sketches", "notes"];

/** Where a workspace tab is: module, open item ("" = new, null = list), and active tab within the module. */
export interface Route {
  module: ModuleId;
  item: string | null;
  tab: string | null;
}

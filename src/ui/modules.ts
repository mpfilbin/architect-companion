/** The app's module nav, in its order. Later phases flip `enabled` as modules land. */
export const MODULES: { id: string; title: string; icon: string; enabled: boolean }[] = [
  { id: "overview", title: "Overview", icon: "layout-dashboard", enabled: true },
  { id: "adm", title: "ADM", icon: "rotate-cw", enabled: true },
  { id: "vision", title: "Vision", icon: "telescope", enabled: true },
  { id: "principles", title: "Principles", icon: "compass", enabled: true },
  { id: "architecture", title: "Architecture", icon: "boxes", enabled: true },
  { id: "roadmap", title: "Roadmap", icon: "route", enabled: true },
  { id: "governance", title: "Governance", icon: "gavel", enabled: true },
  { id: "risks", title: "Risks", icon: "shield-alert", enabled: true },
  { id: "decisions", title: "Decisions", icon: "scroll-text", enabled: true },
  { id: "quality", title: "Quality", icon: "scale", enabled: true },
  { id: "requirements", title: "Requirements", icon: "list-checks", enabled: true },
  { id: "diagrams", title: "Diagrams", icon: "network", enabled: true },
  { id: "sketches", title: "Sketches", icon: "pen-line", enabled: true },
  { id: "notes", title: "Notes", icon: "notebook-pen", enabled: true },
];

export function isModuleEnabled(id: string): boolean {
  return MODULES.some((module) => module.id === id && module.enabled);
}

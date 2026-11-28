/** The app's module nav, in its order. Only Phase 1 modules are enabled. */
export const MODULES: { id: string; title: string; icon: string; enabled: boolean }[] = [
  { id: "overview", title: "Overview", icon: "layout-dashboard", enabled: true },
  { id: "architecture", title: "Architecture", icon: "boxes", enabled: false },
  { id: "risks", title: "Risks", icon: "shield-alert", enabled: false },
  { id: "decisions", title: "Decisions", icon: "scroll-text", enabled: true },
  { id: "quality", title: "Quality", icon: "scale", enabled: false },
  { id: "requirements", title: "Requirements", icon: "list-checks", enabled: false },
  { id: "diagrams", title: "Diagrams", icon: "network", enabled: false },
  { id: "sketches", title: "Sketches", icon: "pen-line", enabled: false },
];

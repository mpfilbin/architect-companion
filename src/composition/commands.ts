import type { App, Menu, TAbstractFile } from "obsidian";
import { TFolder } from "obsidian";
import { get } from "svelte/store";
import { availableCharacteristics, newQualityItem } from "../domain/quality";
import type { FileSystem } from "../kernel/ports/FileSystem";
import type { Dialogs } from "../kernel/ports/Dialogs";
import type { Notifier } from "../kernel/ports/Notifier";
import { normalizePath } from "../kernel/normalize-path";
import type { DiagramRenderer, ProjectRegistry, SettingsStore } from "../plugin-contract";
import { PROJECT_FILES } from "../storage/paths";
import type { Route } from "../ui/routes";
import { InitProjectModal } from "../infrastructure/obsidian/InitProjectModal";
import { ProjectSuggestModal } from "../infrastructure/obsidian/ProjectSuggestModal";
import { openExportReport } from "./export-report";
import type { WorkspaceNavigator } from "./WorkspaceNavigator";

export interface Command {
  id: string;
  name: string;
  callback: () => void;
}

/** What the commands use. The dialogs still take Obsidian's `app` and the plugin; Phase 4 replaces both. */
export interface CommandDeps {
  app: App;
  host: ProjectRegistry & DiagramRenderer & SettingsStore;
  files: FileSystem;
  navigator: WorkspaceNavigator;
  notifier: Notifier;
  dialogs: Dialogs;
}

/** The command that goes to a route: "New risk" and the like. */
const go = (navigator: WorkspaceNavigator, id: string, name: string, route: Route): Command => ({ id, name, callback: () => void navigator.openRoute(route) });

export async function chooseProject({ app, host, navigator, notifier }: CommandDeps): Promise<void> {
  const projects = await host.findProjects();
  if (projects.length === 0) {
    notifier.notify("No Architect Companion projects in this vault yet");
    return;
  }
  new ProjectSuggestModal(app, projects, (project) => void navigator.openProject(project.path)).open();
}

async function exportReport({ app, host, navigator }: CommandDeps): Promise<void> {
  const project = navigator.requireProject();
  if (project) openExportReport(app, host, project);
}

async function addCharacteristic({ navigator, notifier, dialogs }: CommandDeps): Promise<void> {
  if (!navigator.requireProject()) return;
  if (!(await navigator.openRoute({ module: "quality", item: null, tab: null }))) return;
  // Re-read after navigating: re-rendering the view replaces its ProjectState.
  const project = navigator.project();
  if (!project) return;
  const available = availableCharacteristics(get(project.current)?.snapshot.quality.items ?? []);
  if (available.length === 0) {
    notifier.notify("All catalog characteristics are already in this project");
    return;
  }
  const catalogId = await dialogs.pickCharacteristic(available);
  if (catalogId) void project.run((store) => store.upsertQualityItem(newQualityItem(catalogId, crypto.randomUUID())));
}

export function commands(deps: CommandDeps): Command[] {
  const { navigator } = deps;
  return [
    { id: "open-workspace", name: "Open workspace", callback: () => void navigator.openWorkspace() },
    { id: "open-project", name: "Open project…", callback: () => void chooseProject(deps) },
    go(navigator, "new-stakeholder", "New stakeholder", { module: "vision", item: "", tab: "stakeholders" }),
    go(navigator, "new-work-package", "New work package", { module: "roadmap", item: "", tab: "packages" }),
    go(navigator, "new-compliance-review", "New compliance review", { module: "governance", item: "", tab: "reviews" }),
    go(navigator, "new-change-request", "New change request", { module: "governance", item: "", tab: "changes" }),
    go(navigator, "new-principle", "New principle", { module: "principles", item: "", tab: null }),
    go(navigator, "new-requirement", "New requirement", { module: "requirements", item: "", tab: null }),
    go(navigator, "new-risk", "New risk", { module: "risks", item: "", tab: null }),
    go(navigator, "new-decision", "New decision", { module: "decisions", item: "", tab: null }),
    go(navigator, "new-diagram", "New diagram", { module: "diagrams", item: "", tab: null }),
    go(navigator, "new-sketch", "New sketch", { module: "sketches", item: "", tab: null }),
    go(navigator, "new-note", "New note", { module: "notes", item: "", tab: null }),
    go(navigator, "link-note", "Link existing note", { module: "notes", item: null, tab: "link" }),
    { id: "export-architecture-report", name: "Export architecture report", callback: () => void exportReport(deps) },
    { id: "add-quality-characteristic", name: "Add quality characteristic", callback: () => void addCharacteristic(deps) },
  ];
}

/** Adds "Open as Architect project" or "Make Architect project…" to a folder's context menu. */
export function addFolderMenuItem({ app, host, files, navigator }: CommandDeps, menu: Menu, file: TAbstractFile): void {
  if (!(file instanceof TFolder) || file.path === "/") return;
  const isProject = files.file(normalizePath(`${file.path}/${PROJECT_FILES.meta}`)) !== null;
  menu.addItem((item) =>
    item
      .setTitle(isProject ? "Open as Architect project" : "Make Architect project…")
      .setIcon("drafting-compass")
      .onClick(() => {
        if (isProject) {
          void navigator.openProject(file.path);
        } else {
          new InitProjectModal(app, file.path, (folder, name, description) => host.initializeProject(folder, name, description), (root) => void navigator.openProject(root)).open();
        }
      }),
  );
}

import type { App } from "obsidian";
import type { Notifier } from "../kernel/ports/Notifier";
import type { Route } from "../ui/routes";
import type { ProjectState } from "../ui/state";
import { VIEW_TYPE_WORKSPACE, WorkspaceView } from "../infrastructure/obsidian/WorkspaceView";

/** Where the commands, the ribbon and the folder menu send the user: the workspace tab, a project, a route within it. */
export interface WorkspaceNavigator {
  /** Reveals an existing workspace tab, or opens one on the welcome screen. */
  openWorkspace(): Promise<void>;
  /** Shows the project in the active workspace tab, or a new one. */
  openProject(path: string): Promise<void>;
  /** Navigates the active workspace tab to a route within its project. False if there is no project or the user kept editing. */
  openRoute(route: Route): Promise<boolean>;
  /** The state of the project the workspace shows, or null. Says so to the user when there is none. */
  requireProject(): ProjectState | null;
  /** The state of the project the workspace shows, or null; silent. */
  project(): ProjectState | null;
}

export const NO_PROJECT = "Open an Architect Companion project first";

/** The navigator over Obsidian's workspace leaves. */
export class ObsidianWorkspaceNavigator implements WorkspaceNavigator {
  constructor(
    private readonly app: App,
    private readonly notifier: Notifier,
  ) {}

  async openWorkspace(): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_WORKSPACE)[0];
    if (existing) {
      await this.app.workspace.revealLeaf(existing);
      return;
    }
    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.setViewState({ type: VIEW_TYPE_WORKSPACE, active: true, state: { projectPath: null } });
    await this.app.workspace.revealLeaf(leaf);
  }

  /**
   * The workspace tab the commands, the ribbon and the folder menu work with: the active one, else an open one
   * (preferring one that has a project). The same rule for all of them, so a note open in another tab does not make
   * "New risk" claim no project is open, and a second workspace tab is not opened each time.
   */
  private findWorkspace(): WorkspaceView | null {
    const active = this.app.workspace.getActiveViewOfType(WorkspaceView);
    if (active) return active;
    const views = this.app.workspace
      .getLeavesOfType(VIEW_TYPE_WORKSPACE)
      .map((leaf) => leaf.view)
      .filter((view): view is WorkspaceView => view instanceof WorkspaceView);
    return views.find((view) => view.projectPath) ?? views[0] ?? null;
  }

  async openProject(path: string): Promise<void> {
    const existing = this.findWorkspace();
    if (existing && !(await existing.confirmLeave())) return;
    const leaf = existing?.leaf ?? this.app.workspace.getLeaf("tab");
    await leaf.setViewState({
      type: VIEW_TYPE_WORKSPACE,
      active: true,
      state: { projectPath: path, module: "overview", item: null, tab: null },
    });
    await this.app.workspace.revealLeaf(leaf);
  }

  private activeWorkspace(): WorkspaceView | null {
    const view = this.findWorkspace();
    if (!view || !view.projectPath) {
      this.notifier.notify(NO_PROJECT);
      return null;
    }
    return view;
  }

  async openRoute(route: Route): Promise<boolean> {
    const view = this.activeWorkspace();
    if (!view || !(await view.confirmLeave())) return false;
    await view.leaf.setViewState({
      type: VIEW_TYPE_WORKSPACE,
      active: true,
      state: { projectPath: view.projectPath, ...route },
    });
    // The workspace may be a tab that was not in front.
    await this.app.workspace.revealLeaf(view.leaf);
    return true;
  }

  requireProject(): ProjectState | null {
    return this.activeWorkspace()?.projectState ?? null;
  }

  project(): ProjectState | null {
    return this.findWorkspace()?.projectState ?? null;
  }
}

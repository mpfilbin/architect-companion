import { ItemView, Notice, type ViewStateResult, type WorkspaceLeaf } from "obsidian";
import { mount, unmount } from "svelte";
import { get } from "svelte/store";
import { errorText } from "../domain/errors";
import type { ArchitectCompanionPluginLike } from "../plugin-contract";
import { NOT_A_PROJECT, type ProjectStore } from "../storage/ProjectStore";
import { MODULE_IDS, type ModuleId, type WorkspaceHost } from "./host";
import { confirmDiscard } from "./modals/ConfirmModal";
import { isModuleEnabled } from "./modules";
import { NavigationGuard } from "./navigation-guard";
import { ProjectState } from "./state";
import Workspace from "./Workspace.svelte";

export const VIEW_TYPE_WORKSPACE = "architect-companion-workspace";

export interface WorkspaceViewState {
  projectPath: string | null;
  module: ModuleId;
  item: string | null;
  tab: string | null;
}

/** View state comes from workspace.json, which users can edit, so validate it. Accepts Phase 1's `adr` key. */
export function parseViewState(value: unknown): WorkspaceViewState {
  const record = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const requested = record.module as ModuleId;
  // A module that is not enabled yet has no pane, so saved state pointing at it opens the overview instead.
  const enabled = MODULE_IDS.includes(requested) && isModuleEnabled(requested);
  const module: ModuleId = enabled ? requested : "overview";
  const item = !enabled ? null : typeof record.item === "string" ? record.item : typeof record.adr === "string" ? record.adr : null;
  return {
    projectPath: typeof record.projectPath === "string" && record.projectPath ? record.projectPath : null,
    module,
    item,
    tab: enabled && typeof record.tab === "string" ? record.tab : null,
  };
}

export class WorkspaceView extends ItemView {
  private viewState: WorkspaceViewState = parseViewState(null);
  private component: ReturnType<typeof mount> | null = null;
  private project: ProjectState | null = null;
  private stopWatching: (() => void) | null = null;
  private renderToken = 0;
  /** The title the tab header was last drawn with, so it is redrawn when the project is renamed. */
  private shownTitle = "";
  readonly guard = new NavigationGuard();

  constructor(leaf: WorkspaceLeaf, private readonly plugin: ArchitectCompanionPluginLike) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE_WORKSPACE;
  }

  getDisplayText(): string {
    const view = this.project ? get(this.project.current) : null;
    return view?.summary.name ?? "Architect Companion";
  }

  get projectPath(): string | null {
    return this.project ? this.project.store.root : null;
  }

  get projectState(): ProjectState | null {
    return this.project;
  }

  getIcon(): string {
    return "drafting-compass";
  }

  getState(): Record<string, unknown> {
    return { ...this.viewState };
  }

  async setState(state: unknown, result: ViewStateResult): Promise<void> {
    this.viewState = parseViewState(state);
    await this.render();
    await super.setState(state, result);
  }

  async onOpen(): Promise<void> {
    await this.render();
  }

  async onClose(): Promise<void> {
    this.renderToken++;
    // Obsidian offers no veto here (closing the tab, quitting), so at least say what was lost.
    if (this.guard.hasUnsavedChanges()) new Notice(`Unsaved edits in ${this.getDisplayText()} were discarded.`);
    this.teardown();
  }

  /** Asks Obsidian to redraw the tab header when the project's name changed (it only does so on its own for a new state). */
  private refreshTitle(project: ProjectState): void {
    if (this.project !== project) return;
    const title = this.getDisplayText();
    if (title === this.shownTitle) return;
    this.shownTitle = title;
    (this.leaf as unknown as { updateHeader?: () => void }).updateHeader?.();
  }

  /** Asks before anything replaces this view's content while an editor has unsaved changes. */
  confirmLeave(): Promise<boolean> {
    return this.guard.confirm(() => confirmDiscard(this.app));
  }

  private teardown(): void {
    if (this.component) {
      void unmount(this.component);
      this.component = null;
    }
    this.stopWatching?.();
    this.stopWatching = null;
    if (this.project) this.plugin.releaseStore(this.project.store);
    this.project = null;
  }

  private async render(): Promise<void> {
    const token = ++this.renderToken;
    let project: ProjectState | null = null;
    let stopWatching: (() => void) | null = null;
    let acquired: ProjectStore | null = null;
    let failure: unknown = null;
    let root = "";
    const path = this.viewState.projectPath;
    if (path) {
      try {
        const store = await this.plugin.acquireStore(path);
        acquired = store;
        root = store.root;
        project = new ProjectState(store);
        await project.reload();
        const loaded = project;
        stopWatching = store.watch(() => void loaded.reload().then(() => this.refreshTitle(loaded)));
      } catch (error) {
        stopWatching?.();
        stopWatching = null;
        if (acquired) this.plugin.releaseStore(acquired);
        acquired = null;
        project = null;
        failure = error;
      }
    }
    if (token !== this.renderToken) {
      stopWatching?.();
      if (acquired) this.plugin.releaseStore(acquired);
      return;
    }
    if (failure !== null) {
      const missing = failure instanceof Error && failure.message === NOT_A_PROJECT;
      new Notice(missing ? "Project folder not found" : errorText(failure));
      this.viewState = parseViewState(null);
    } else if (project) {
      const name = get(project.current)?.summary.name;
      if (name) {
        try {
          await this.plugin.rememberProject(root, name);
        } catch {
          // A failure to save the recents list must not count as an open failure.
        }
        if (token !== this.renderToken) {
          stopWatching?.();
          if (acquired) this.plugin.releaseStore(acquired);
          return;
        }
      }
    }
    this.teardown();
    this.project = project;
    this.shownTitle = this.getDisplayText();
    this.stopWatching = stopWatching;
    this.contentEl.empty();
    this.contentEl.addClass("ac-root");
    const host: WorkspaceHost = {
      app: this.app,
      plugin: this.plugin,
      guard: this.guard,
      confirmLeave: () => this.confirmLeave(),
      setProject: (next) => {
        void this.confirmLeave().then((proceed) => {
          if (!proceed) return;
          void this.leaf.setViewState({
            type: VIEW_TYPE_WORKSPACE,
            active: true,
            state: { projectPath: next, module: "overview", item: null, tab: null },
          });
        });
      },
      persist: (route) => {
        this.viewState = { ...this.viewState, ...route };
        this.app.workspace.requestSaveLayout();
      },
    };
    this.component = mount(Workspace, {
      target: this.contentEl,
      props: {
        host,
        project: this.project,
        initialRoute: { module: this.viewState.module, item: this.viewState.item, tab: this.viewState.tab },
      },
    });
  }
}

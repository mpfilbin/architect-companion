import { ItemView, Notice, type ViewStateResult, type WorkspaceLeaf } from "obsidian";
import { mount, unmount } from "svelte";
import { get } from "svelte/store";
import { errorText } from "../../kernel/errors";
import type { ArchitectCompanionPluginLike } from "../../plugin-contract";
import { NOT_A_PROJECT } from "../../domain/project-errors";
import type { ProjectData } from "../../project/ports/ProjectData";
import { uiPortsContext } from "../../ui/ports";
import { MODULE_IDS, type ModuleId } from "../../ui/routes";
import { ObsidianDiagramTools } from "./ObsidianDiagramTools";
import { resolveSaveOutside } from "./external-saver";
import { workspaceContext, type WorkspaceControls } from "../../ui/workspace";
import { confirmDiscard } from "../../ui/confirm-discard";
import { isModuleEnabled } from "../../ui/modules";
import { NavigationGuard } from "../../ui/navigation-guard";
import { ProjectState } from "../../ui/state";
import Workspace from "../../ui/Workspace.svelte";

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

function sameTarget(a: WorkspaceViewState, b: WorkspaceViewState): boolean {
  return a.projectPath === b.projectPath && a.module === b.module && a.item === b.item && a.tab === b.tab;
}

export class WorkspaceView extends ItemView {
  private viewState: WorkspaceViewState = parseViewState(null);
  private component: ReturnType<typeof mount> | null = null;
  private project: ProjectState | null = null;
  private stopWatching: (() => void) | null = null;
  private renderToken = 0;
  /** Set when the user agreed to leave (see confirmLeave); the navigation that follows must not ask again. */
  private leaveApproved = false;
  private closed = false;
  /** Whether a state has been drawn, so `onOpen` does not draw the empty one over (or ahead of) it. */
  private drawn = false;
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
    const next = parseViewState(state);
    const approved = this.leaveApproved;
    this.leaveApproved = false;
    // Obsidian's history (back and forward) and other plugins reach here without the plugin's own question.
    if (!approved && this.project && !sameTarget(next, this.viewState) && !(await this.confirmLeave())) {
      this.leaveApproved = false;
      return;
    }
    this.leaveApproved = false;
    this.viewState = next;
    await this.render();
    await super.setState(state, result);
  }

  /**
   * Obsidian calls this, and waits for it, before it gives the view its state, so drawing here would draw the welcome
   * screen (and scan the vault for projects) just before the real state replaces it. The draw waits a moment instead,
   * and does not happen at all if the state arrives first, as it does.
   */
  async onOpen(): Promise<void> {
    // Obsidian's leaf element has `contain: strict`, which makes it what tldraw's position: fixed menus are placed in.
    // A context menu near the bottom of a sketch reaches past it, and the leaf (overflow: hidden, but still scrollable
    // from code) scrolls to show it, a few pixels at a time as the menu moves to keep clear of the edge: the whole view
    // rides up and leaves a gap below. The leaf never has anything to scroll for this view, so it is held in place.
    const leafEl = this.containerEl.closest<HTMLElement>(".workspace-leaf") ?? this.containerEl.parentElement;
    if (leafEl) this.holdInPlace(leafEl);
    setTimeout(() => {
      if (!this.drawn && !this.closed) void this.render();
    }, 0);
  }

  /** Puts the element back at the top-left whenever it scrolls, until this view unloads. Runs before the frame is drawn. */
  private holdInPlace(el: HTMLElement): void {
    this.registerDomEvent(el, "scroll", () => {
      if (el.scrollTop !== 0) el.scrollTop = 0;
      if (el.scrollLeft !== 0) el.scrollLeft = 0;
    });
  }

  async onClose(): Promise<void> {
    this.closed = true;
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
  async confirmLeave(): Promise<boolean> {
    const proceed = await this.guard.confirm(() => confirmDiscard(this.plugin.dialogs));
    this.leaveApproved = proceed;
    return proceed;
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
    this.drawn = true;
    const token = ++this.renderToken;
    let project: ProjectState | null = null;
    let stopWatching: (() => void) | null = null;
    let acquired: ProjectData | null = null;
    let failure: unknown = null;
    let root = "";
    const path = this.viewState.projectPath;
    if (path) {
      try {
        const store = await this.plugin.acquireStore(path);
        acquired = store;
        root = store.root;
        project = new ProjectState(store, this.plugin.notifier);
        await project.reload();
        const loaded = project;
        stopWatching = loaded.watch(() => void loaded.reload().then(() => this.refreshTitle(loaded)));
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
    const controls: WorkspaceControls = {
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
        this.leaveApproved = false;
        this.viewState = { ...this.viewState, ...route };
        this.app.workspace.requestSaveLayout();
      },
    };
    this.component = mount(Workspace, {
      target: this.contentEl,
      context: workspaceContext(controls, uiPortsContext({ notifier: this.plugin.notifier, dialogs: this.plugin.dialogs, settings: this.plugin, files: this.plugin.files, menus: this.plugin.menus, markdown: this.plugin.markdown, reports: this.plugin.reports, sourceEditors: this.plugin.sourceEditors, sketchCanvases: this.plugin.sketchCanvases, icons: this.plugin.icons, renderer: this.plugin, settingsPage: { open: () => this.plugin.openSettings() }, projects: this.plugin, stencils: this.plugin.stencils, stencilFiles: this.plugin.stencilFiles, diagramTools: new ObsidianDiagramTools(this.plugin.kroki), externalSaver: resolveSaveOutside() })),
      props: {
        project: this.project,
        initialRoute: { module: this.viewState.module, item: this.viewState.item, tab: this.viewState.tab },
      },
    });
  }
}

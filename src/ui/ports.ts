import { getContext } from "svelte";
import type { ContextMenus } from "../kernel/ports/ContextMenus";
import type { Dialogs } from "../kernel/ports/Dialogs";
import type { Icons } from "../kernel/ports/Icons";
import type { FileOpener } from "../kernel/ports/FileOpener";
import type { MarkdownPreview } from "../kernel/ports/MarkdownPreview";
import type { SketchCanvases } from "../kernel/ports/SketchCanvas";
import type { SettingsPage } from "../kernel/ports/SettingsPage";
import type { SourceEditors } from "../kernel/ports/SourceEditors";
import type { ReportExporter } from "../kernel/ports/ReportExporter";
import type { Notifier } from "../kernel/ports/Notifier";
import type { DiagramTools } from "../kernel/ports/DiagramTools";
import type { SaveOutside } from "../kernel/ports/ExternalSaver";
import type { StencilFiles } from "../sketches/ports/StencilFiles";
import type { DiagramRenderer, ProjectRegistry, SettingsStore, StencilLibrary } from "../plugin-contract";

/** What the screens may ask of the platform. Each screen reads only what it needs, through the accessors below. */
export interface UiPorts {
  notifier: Notifier;
  dialogs: Dialogs;
  /** The plugin's settings. Optional so a screen that never reads them can be rendered without. */
  settings?: SettingsStore;
  /** Shows a vault file in a tab or the file explorer. Optional for the same reason. */
  files?: FileOpener;
  /** Shows right-click menus. Optional for the same reason. */
  menus?: ContextMenus;
  /** Renders Markdown and follows its links. Optional for the same reason. */
  markdown?: MarkdownPreview;
  /** Starts the report export. Optional for the same reason. */
  reports?: ReportExporter;
  /** Makes diagram source editors. Optional for the same reason. */
  sourceEditors?: SourceEditors;
  /** Draws diagrams through Kroki. Optional for the same reason. */
  renderer?: DiagramRenderer;
  /** Opens the plugin's settings page. Optional for the same reason. */
  settingsPage?: SettingsPage;
  /** Makes sketch canvases. Optional for the same reason. */
  sketchCanvases?: SketchCanvases;
  /** Draws icons and tooltips. Optional: a screen without it shows no icons. */
  icons?: Icons;
  /** Finds, creates and initializes projects. Optional for the same reason as the others. */
  projects?: Pick<ProjectRegistry, "createProject" | "initializeProject" | "findProjects" | "projectExists">;
  /** The vault-wide stencil library. Optional for the same reason. */
  stencils?: StencilLibrary["stencils"];
  /** Picks and measures the files stencils are imported from. Optional for the same reason. */
  stencilFiles?: StencilFiles;
  /** Checks, exports and copies diagrams. Optional for the same reason. */
  diagramTools?: DiagramTools;
  /** Saves a file where the user picks outside the vault; null where the device cannot (mobile). Absent in tests that never save. */
  externalSaver?: SaveOutside | null;
}

const NOTIFIER = Symbol("ac-notifier");
const DIALOGS = Symbol("ac-dialogs");
const SETTINGS = Symbol("ac-settings");
const FILES = Symbol("ac-files");
const MENUS = Symbol("ac-menus");
const MARKDOWN = Symbol("ac-markdown");
const REPORTS = Symbol("ac-reports");
const SOURCE_EDITORS = Symbol("ac-source-editors");
const RENDERER = Symbol("ac-renderer");
const SETTINGS_PAGE = Symbol("ac-settings-page");
const SKETCH_CANVASES = Symbol("ac-sketch-canvases");
/** The context key of the icons port: tests that render a component alone provide icons under it. */
export const ICONS = Symbol("ac-icons");
const PROJECTS = Symbol("ac-projects");
const DIAGRAM_TOOLS = Symbol("ac-diagram-tools");
const SAVER = Symbol("ac-external-saver");
const STENCILS = Symbol("ac-stencils");
const STENCIL_FILES = Symbol("ac-stencil-files");

/** A mount context providing the ports: for `mount(..., { context })`, and for rendering a screen on its own (tests). */
export function uiPortsContext(ports: UiPorts, extra: Map<unknown, unknown> = new Map()): Map<unknown, unknown> {
  const context = new Map([...extra, [NOTIFIER, ports.notifier], [DIALOGS, ports.dialogs]]);
  if (ports.settings) context.set(SETTINGS, ports.settings);
  if (ports.files) context.set(FILES, ports.files);
  if (ports.menus) context.set(MENUS, ports.menus);
  if (ports.markdown) context.set(MARKDOWN, ports.markdown);
  if (ports.reports) context.set(REPORTS, ports.reports);
  if (ports.sourceEditors) context.set(SOURCE_EDITORS, ports.sourceEditors);
  if (ports.renderer) context.set(RENDERER, ports.renderer);
  if (ports.settingsPage) context.set(SETTINGS_PAGE, ports.settingsPage);
  if (ports.sketchCanvases) context.set(SKETCH_CANVASES, ports.sketchCanvases);
  if (ports.icons) context.set(ICONS, ports.icons);
  if (ports.projects) context.set(PROJECTS, ports.projects);
  if (ports.stencils) context.set(STENCILS, ports.stencils);
  if (ports.stencilFiles) context.set(STENCIL_FILES, ports.stencilFiles);
  if (ports.diagramTools) context.set(DIAGRAM_TOOLS, ports.diagramTools);
  if (ports.externalSaver !== undefined) context.set(SAVER, { save: ports.externalSaver });
  return context;
}

function provided<T>(key: symbol, name: string): T {
  const value = getContext<T | undefined>(key);
  if (!value) throw new Error(`No ${name} was provided to this screen`);
  return value;
}

/** Tells the user something briefly. Call during component setup. */
export function useNotifier(): Notifier {
  return provided<Notifier>(NOTIFIER, "notifier");
}

/** Asks the user to confirm. Call during component setup. */
export function useDialogs(): Dialogs {
  return provided<Dialogs>(DIALOGS, "dialogs");
}

/** Reads and saves the plugin's settings. Call during component setup. */
export function useSettings(): SettingsStore {
  return provided<SettingsStore>(SETTINGS, "settings");
}

/** Opens a vault file in a tab or reveals it in the file explorer. Call during component setup. */
export function useFileOpener(): FileOpener {
  return provided<FileOpener>(FILES, "file opener");
}

/** Shows a right-click menu. Call during component setup. */
export function useContextMenus(): ContextMenus {
  return provided<ContextMenus>(MENUS, "context menus");
}

/** Renders Markdown and follows its links. Call during component setup. */
export function useMarkdownPreview(): MarkdownPreview {
  return provided<MarkdownPreview>(MARKDOWN, "markdown preview");
}

/** Starts the report export. Call during component setup. */
export function useReportExporter(): ReportExporter {
  return provided<ReportExporter>(REPORTS, "report exporter");
}

/** Makes diagram source editors. Call during component setup. */
export function useSourceEditors(): SourceEditors {
  return provided<SourceEditors>(SOURCE_EDITORS, "source editors");
}

/** Draws diagrams through Kroki. Call during component setup. */
export function useDiagramRenderer(): DiagramRenderer {
  return provided<DiagramRenderer>(RENDERER, "diagram renderer");
}

/** Opens the plugin's settings page. Call during component setup. */
export function useSettingsPage(): SettingsPage {
  return provided<SettingsPage>(SETTINGS_PAGE, "settings page");
}

/** Makes sketch canvases. Call during component setup. */
export function useSketchCanvases(): SketchCanvases {
  return provided<SketchCanvases>(SKETCH_CANVASES, "sketch canvases");
}

/** Does nothing: what a screen gets for its icons when none were provided. Icons only decorate. */
const NO_ICONS: Icons = { setIcon: () => {}, setTooltip: () => {} };

/** Draws icons and tooltips. Call during component setup. Without the port, icons are simply not drawn. */
export function useIcons(): Icons {
  return getContext<Icons | undefined>(ICONS) ?? NO_ICONS;
}

/** Finds, creates and initializes projects. Call during component setup. */
export function useProjects(): NonNullable<UiPorts["projects"]> {
  return provided<NonNullable<UiPorts["projects"]>>(PROJECTS, "projects");
}

/** The vault-wide stencil library. Call during component setup. */
export function useStencils(): StencilLibrary["stencils"] {
  return provided<StencilLibrary["stencils"]>(STENCILS, "stencil library");
}

/** Picks and measures the files stencils are imported from. Call during component setup. */
export function useStencilFiles(): StencilFiles {
  return provided<StencilFiles>(STENCIL_FILES, "stencil file picker");
}

/** Checks, exports and copies diagrams. Call during component setup. */
export function useDiagramTools(): DiagramTools {
  return provided<DiagramTools>(DIAGRAM_TOOLS, "diagram tools");
}

/** The way to save a file outside the vault, or null where the device cannot. Call during component setup. */
export function useSaveOutside(): SaveOutside | null {
  return provided<{ save: SaveOutside | null }>(SAVER, "external saver").save;
}

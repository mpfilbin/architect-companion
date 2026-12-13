import type { App } from "obsidian";
import type { ReportExporter } from "../kernel/ports/ReportExporter";
import type { DiagramRenderer, SettingsStore } from "../plugin-contract";
import { openExportReport } from "./export-report";
import type { WorkspaceNavigator } from "./WorkspaceNavigator";

/** The `ReportExporter` port: the export dialog and flow, for the project in the active workspace tab. */
export class ObsidianReportExporter implements ReportExporter {
  constructor(
    private readonly app: App,
    private readonly plugin: DiagramRenderer & SettingsStore,
    private readonly navigator: WorkspaceNavigator,
  ) {}

  open(): void {
    const project = this.navigator.project();
    if (project) openExportReport(this.app, this.plugin, project);
  }
}

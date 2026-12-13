/** Starts exporting the report of the project the workspace shows. */
export interface ReportExporter {
  /** Opens the Export report dialog. Does nothing when the workspace shows no project. */
  open(): void;
}

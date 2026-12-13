import type { ReportExporter } from "../../../src/kernel/ports/ReportExporter";

/** A `ReportExporter` that counts how often the export was started, for tests. */
export class RecordingReportExporter implements ReportExporter {
  opened = 0;

  open(): void {
    this.opened++;
  }
}

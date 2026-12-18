import type { ProjectData } from "../../project/ports/ProjectData";

/** What the report export reads from a project, and where it writes. `ProjectData` implements it. */
export type ReportProject = Pick<ProjectData, "root" | "reportDiagrams" | "readDiagram" | "reportSketches" | "readSketch" | "reportNotes" | "writeExport">;

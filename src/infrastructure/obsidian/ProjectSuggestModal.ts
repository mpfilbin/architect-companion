import { FuzzySuggestModal, type App } from "obsidian";
import type { ProjectRef } from "../../domain/project-ref";

export class ProjectSuggestModal extends FuzzySuggestModal<ProjectRef> {
  constructor(app: App, private readonly projects: ProjectRef[], private readonly onChoose: (project: ProjectRef) => void) {
    super(app);
    this.setPlaceholder("Open an Architect Companion project");
  }
  getItems(): ProjectRef[] {
    return this.projects;
  }
  getItemText(project: ProjectRef): string {
    return project.name === project.path.split("/").pop() ? project.path : `${project.name} (${project.path})`;
  }
  onChooseItem(project: ProjectRef): void {
    this.onChoose(project);
  }
}

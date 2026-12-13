import { blankTransition } from "../../domain/roadmap";
import type { Transition } from "../../domain/types";
import type { Dialogs } from "../../kernel/ports/Dialogs";
import type { ProjectState } from "../state";

export function addTransition(dialogs: Dialogs, project: ProjectState, existing: Transition[]): void {
  dialogs.editTransition({
    mode: "add",
    transition: blankTransition(existing),
    onsubmit: async (transition) => (await project.run((store) => store.upsertTransition(transition, { isNew: true }))).ok,
  });
}

export function editTransition(dialogs: Dialogs, project: ProjectState, transition: Transition): void {
  dialogs.editTransition({
    mode: "edit",
    transition,
    onsubmit: async (next) => (await project.run((store) => store.upsertTransition(next))).ok,
  });
}

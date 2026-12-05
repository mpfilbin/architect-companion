import { blankTransition } from "../../domain/roadmap";
import type { Transition } from "../../domain/types";
import type { WorkspaceHost } from "../host";
import type { ProjectState } from "../state";
import { TransitionModal } from "./TransitionModal";

export function addTransition(host: WorkspaceHost, project: ProjectState, existing: Transition[]): void {
  new TransitionModal(host.app, {
    mode: "add",
    transition: blankTransition(existing),
    onsubmit: async (transition) => (await project.run((store) => store.upsertTransition(transition, { isNew: true }))).ok,
  }).open();
}

export function editTransition(host: WorkspaceHost, project: ProjectState, transition: Transition): void {
  new TransitionModal(host.app, {
    mode: "edit",
    transition,
    onsubmit: async (next) => (await project.run((store) => store.upsertTransition(next))).ok,
  }).open();
}

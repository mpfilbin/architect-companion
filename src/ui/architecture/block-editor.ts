import { newBlock } from "../../domain/architecture";
import type { BuildingBlock } from "../../domain/types";
import type { Dialogs } from "../../kernel/ports/Dialogs";
import type { ProjectState } from "../state";

/** What the block dialog offers as a kind: the selected style's kinds, or a plain component. */
function kindsFor(kinds: string[]): string[] {
  return kinds.length > 0 ? kinds : ["Component"];
}

async function save(project: ProjectState, block: BuildingBlock): Promise<boolean> {
  return (await project.run((store) => store.upsertBlock(block))).ok;
}

export function addBlock(dialogs: Dialogs, project: ProjectState, kinds: string[]): void {
  const available = kindsFor(kinds);
  const block = newBlock({ name: "", kind: available[0], responsibility: "" }, crypto.randomUUID());
  dialogs.editBlock({ mode: "add", block, kinds: available, others: [], onsubmit: (next) => save(project, next) });
}

export function editBlock(dialogs: Dialogs, project: ProjectState, blocks: BuildingBlock[], kinds: string[], block: BuildingBlock): void {
  const others = blocks.filter((other) => other.id !== block.id);
  dialogs.editBlock({ mode: "edit", block, kinds: kindsFor(kinds), others, onsubmit: (next) => save(project, next) });
}

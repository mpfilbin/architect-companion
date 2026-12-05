import { newBlock } from "../../domain/architecture";
import type { BuildingBlock } from "../../domain/types";
import type { WorkspaceHost } from "../host";
import type { ProjectState } from "../state";
import { BlockModal } from "./BlockModal";

/** What the block dialog offers as a kind: the selected style's kinds, or a plain component. */
function kindsFor(kinds: string[]): string[] {
  return kinds.length > 0 ? kinds : ["Component"];
}

async function save(project: ProjectState, block: BuildingBlock): Promise<boolean> {
  return (await project.run((store) => store.upsertBlock(block))).ok;
}

export function addBlock(host: WorkspaceHost, project: ProjectState, kinds: string[]): void {
  const available = kindsFor(kinds);
  const block = newBlock({ name: "", kind: available[0], responsibility: "" }, crypto.randomUUID());
  new BlockModal(host.app, { mode: "add", block, kinds: available, others: [], onsubmit: (next) => save(project, next) }).open();
}

export function editBlock(host: WorkspaceHost, project: ProjectState, blocks: BuildingBlock[], kinds: string[], block: BuildingBlock): void {
  const others = blocks.filter((other) => other.id !== block.id);
  new BlockModal(host.app, { mode: "edit", block, kinds: kindsFor(kinds), others, onsubmit: (next) => save(project, next) }).open();
}

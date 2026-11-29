<script lang="ts">
  import { newBlock } from "../../domain/architecture";
  import type { BuildingBlock } from "../../domain/types";
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  import { BlockModal } from "./BlockModal";

  let { host, project, blocks, kinds }: { host: WorkspaceHost; project: ProjectState; blocks: BuildingBlock[]; kinds: string[] } =
    $props();

  let available = $derived(kinds.length > 0 ? kinds : ["Component"]);

  async function save(block: BuildingBlock): Promise<boolean> {
    return (await project.run((store) => store.upsertBlock(block))).ok;
  }

  function add(): void {
    const block = newBlock({ name: "", kind: available[0], responsibility: "" }, crypto.randomUUID());
    new BlockModal(host.app, { mode: "add", block, kinds: available, others: [], onsubmit: save }).open();
  }

  function edit(block: BuildingBlock): void {
    const others = blocks.filter((other) => other.id !== block.id);
    new BlockModal(host.app, { mode: "edit", block, kinds: available, others, onsubmit: save }).open();
  }

  function remove(block: BuildingBlock): void {
    void project.run((store) => store.removeBlock(block.id));
  }
</script>

<div class="ac-actions ac-blocks-actions">
  <button class="mod-cta ac-add-block" onclick={add}>Add block</button>
</div>
{#if blocks.length === 0}
  <div class="ac-empty">
    <p><strong>No building blocks yet</strong></p>
    <p>Add the layers, modules, services, or processing units that make up the system.</p>
  </div>
{:else}
  <ul class="ac-list">
    {#each blocks as block, index (`${index}-${block.id}`)}
      <li class="ac-block-row">
        <span class="ac-style-text">
          <span class="ac-block-title">
            <strong>{block.name}</strong>
            {#if block.kind}<span class="ac-badge ac-badge-blue ac-badge-plain ac-block-kind">{block.kind}</span>{/if}
          </span>
          {#if block.responsibility}<span class="ac-muted">{block.responsibility}</span>{/if}
        </span>
        <button class="ac-edit-block" onclick={() => edit(block)}>Edit</button>
        <button class="ac-remove-block" onclick={() => remove(block)}>Remove</button>
      </li>
    {/each}
  </ul>
{/if}

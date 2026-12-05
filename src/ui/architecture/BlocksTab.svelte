<script lang="ts">
  import { BLOCK_STATES, domainLabel, stateLabel, stateTone, viewBlocks, type BlockView } from "../../domain/gaps";
  import type { BuildingBlock } from "../../domain/types";
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  import { addBlock, editBlock } from "./block-editor";

  let { host, project, blocks, kinds }: { host: WorkspaceHost; project: ProjectState; blocks: BuildingBlock[]; kinds: string[] } =
    $props();

  const VIEWS: { id: BlockView; label: string }[] = [
    { id: "all", label: "All" },
    { id: "baseline", label: "Baseline" },
    { id: "target", label: "Target" },
  ];
  let view = $state<BlockView>("all");
  let shown = $derived(viewBlocks(blocks, view));

  function remove(block: BuildingBlock): void {
    void project.run((store) => store.removeBlock(block.id));
  }
</script>

<div class="ac-actions ac-blocks-actions">
  {#if blocks.length > 0}
    <div class="ac-view-filter" role="group" aria-label="Show blocks">
      {#each VIEWS as option (option.id)}
        <button class="ac-view-option" class:is-active={view === option.id} aria-pressed={view === option.id} onclick={() => (view = option.id)}>{option.label}</button>
      {/each}
    </div>
  {/if}
  <button class="mod-cta ac-add-block" onclick={() => addBlock(host, project, kinds)}>Add block</button>
</div>
{#if blocks.length === 0}
  <div class="ac-empty">
    <p><strong>No building blocks yet</strong></p>
    <p>Add the layers, modules, services, or processing units that make up the system.</p>
  </div>
{:else if shown.length === 0}
  <div class="ac-empty"><p><strong>No building blocks here</strong></p><p>None of the blocks belong to the {view}.</p></div>
{:else}
  <ul class="ac-list">
    {#each shown as block, index (`${index}-${block.id}`)}
      <li class="ac-block-row">
        <span class="ac-style-text">
          <span class="ac-block-title">
            <strong>{block.name}</strong>
            {#if block.kind}<span class="ac-badge ac-badge-blue ac-badge-plain ac-block-kind">{block.kind}</span>{/if}
            {#if block.domain}<span class="ac-badge ac-badge-purple ac-badge-plain ac-block-domain">{domainLabel(block.domain)}</span>{/if}
            {#if block.state !== "retained"}
              <span class="ac-badge ac-badge-{stateTone(block.state)} ac-badge-plain ac-block-state" title={BLOCK_STATES.find((s) => s.value === block.state)?.detail}>{stateLabel(block.state)}</span>
            {/if}
          </span>
          {#if block.responsibility}<span class="ac-muted">{block.responsibility}</span>{/if}
        </span>
        <button class="ac-edit-block" onclick={() => editBlock(host, project, blocks, kinds, block)}>Edit</button>
        <button class="ac-remove-block" onclick={() => remove(block)}>Remove</button>
      </li>
    {/each}
  </ul>
{/if}

<script lang="ts">
  import { diagramTypeLabel } from "../../domain/catalog";
  import type { DiagramInfo } from "../../domain/diagrams";

  let { diagrams, active, onopen, onnew }: { diagrams: DiagramInfo[]; active: string | null; onopen: (fileName: string) => void; onnew: () => void } =
    $props();
  let collapsed = $state(false);
</script>

<aside class="ac-diagram-list" class:is-collapsed={collapsed}>
  {#if collapsed}
    <button class="clickable-icon" aria-label="Expand diagram list" title="Expand diagram list" onclick={() => (collapsed = false)}>›</button>
  {:else}
    <div class="ac-diagram-list-header">
      <strong>Diagrams</strong>
      <span class="ac-spacer"></span>
      <button class="ac-new-diagram" onclick={onnew}>New</button>
      <button class="clickable-icon" aria-label="Collapse diagram list" title="Collapse diagram list" onclick={() => (collapsed = true)}>‹</button>
    </div>
    {#each diagrams as diagram, index (`${index}-${diagram.fileName}`)}
      <button class="ac-style-row ac-diagram-row" class:is-active={diagram.fileName === active} onclick={() => onopen(diagram.fileName)}>
        <span class="ac-style-text">
          <strong>{diagram.title}</strong>
          <span class="ac-muted">{diagramTypeLabel(diagram.type)}</span>
        </span>
      </button>
    {/each}
  {/if}
</aside>

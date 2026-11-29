<script lang="ts">
  import { TOPOLOGIES, stylesByTopology } from "../../domain/catalog";

  let { selectedId, primaryStyleId, onselect }: { selectedId: string; primaryStyleId: string; onselect: (id: string) => void } =
    $props();
</script>

<div class="ac-style-list">
  {#each TOPOLOGIES as topology (topology.id)}
    <h4>{topology.label}</h4>
    {#each stylesByTopology(topology.id) as style (style.id)}
      <button class="ac-style-row" class:is-active={style.id === selectedId} onclick={() => onselect(style.id)}>
        <span class="ac-style-text">
          <strong>{style.name}</strong>
          <span class="ac-muted">{style.summary}</span>
        </span>
        {#if style.id === primaryStyleId}<span class="ac-badge ac-badge-blue">Primary</span>{/if}
      </button>
    {/each}
  {/each}
</div>

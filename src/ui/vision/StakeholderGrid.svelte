<script lang="ts">
  import { LEVELS, type GridFilter } from "../../domain/stakeholders";
  import type { Level, Stakeholder } from "../../domain/types";

  let {
    items,
    filter,
    onpick,
  }: { items: Stakeholder[]; filter: GridFilter | null; onpick: (influence: Level, interest: Level) => void } = $props();

  // High influence at the top, high interest at the right, as in the usual power and interest grid.
  const rows = LEVELS;
  const columns = [...LEVELS].reverse();

  const count = (influence: Level, interest: Level) => items.filter((item) => item.influence === influence && item.interest === interest).length;
</script>

<div class="ac-heatmap ac-stakeholder-grid">
  <div class="ac-heatmap-grid">
    <div class="ac-heatmap-axis-y">Influence</div>
    <div class="ac-heatmap-axis-x">Interest</div>
    <div class="ac-heatmap-corner"></div>
    {#each columns as column (column.value)}<div class="ac-heatmap-col">{column.label}</div>{/each}
    {#each rows as row (row.value)}
      <div class="ac-heatmap-row">{row.label}</div>
      {#each columns as column (column.value)}
        {@const n = count(row.value, column.value)}
        {@const label = `Influence ${row.label}, interest ${column.label}: ${n} ${n === 1 ? "stakeholder" : "stakeholders"}`}
        <button
          class="ac-heat-cell ac-heat-blue"
          class:has-risks={n > 0}
          class:is-selected={filter?.influence === row.value && filter?.interest === column.value}
          data-influence={row.value}
          data-interest={column.value}
          disabled={n === 0}
          aria-label={label}
          title={label}
          onclick={() => n > 0 && onpick(row.value, column.value)}
        >
          {#if n > 0}{n}{/if}
        </button>
      {/each}
    {/each}
  </div>
</div>

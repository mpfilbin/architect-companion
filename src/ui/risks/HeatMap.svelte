<script lang="ts">
  import { EFFECTS, FREQUENCIES, IMPACTS, impactMeta, impactOf } from "../../domain/risks";
  import { ratedAt, type RiskStage } from "../../domain/risk-rules";
  import type { ArchitectureRisk, RiskEffect, RiskFrequency } from "../../domain/types";

  let {
    title,
    stage,
    items,
    onpick,
  }: { title: string; stage: RiskStage; items: ArchitectureRisk[]; onpick: (effect: RiskEffect, frequency: RiskFrequency) => void } = $props();

  function count(effect: RiskEffect, frequency: RiskFrequency): number {
    return items.filter((item) => {
      const rated = ratedAt(item, stage);
      return rated.effect === effect && rated.frequency === frequency;
    }).length;
  }
</script>

<div class="ac-heatmap">
  <h3>{title}</h3>
  <div class="ac-heatmap-grid">
    <div class="ac-heatmap-axis-y">Effect</div>
    <div class="ac-heatmap-axis-x">Frequency</div>
    <div class="ac-heatmap-corner"></div>
    {#each FREQUENCIES as frequency (frequency.id)}<div class="ac-heatmap-col">{frequency.label}</div>{/each}
    {#each EFFECTS as effect (effect.id)}
      <div class="ac-heatmap-row">{effect.label}</div>
      {#each FREQUENCIES as frequency (frequency.id)}
        {@const n = count(effect.id, frequency.id)}
        {@const meta = impactMeta(impactOf(effect.id, frequency.id))}
        {@const label = `${title}: ${effect.label} effect, ${frequency.label} frequency, ${meta.label} impact, ${n} ${n === 1 ? "risk" : "risks"}`}
        <button
          class="ac-heat-cell ac-heat-{meta.color}"
          class:has-risks={n > 0}
          data-effect={effect.id}
          data-frequency={frequency.id}
          disabled={n === 0}
          aria-label={label}
          title={label}
          onclick={() => n > 0 && onpick(effect.id, frequency.id)}
        >
          {#if n > 0}{n}{/if}
        </button>
      {/each}
    {/each}
  </div>
  <ul class="ac-heatmap-legend">
    {#each IMPACTS as impact (impact.id)}
      <li><span class="ac-heat-swatch ac-heat-{impact.color}"></span>{impact.label}</li>
    {/each}
  </ul>
</div>

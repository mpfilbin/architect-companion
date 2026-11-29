<script lang="ts">
  import { EFFECTS, FREQUENCIES, impactMeta, impactOf } from "../../domain/risks";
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
    <div></div>
    {#each FREQUENCIES as frequency (frequency.id)}<div class="ac-hint">{frequency.label}</div>{/each}
    {#each EFFECTS as effect (effect.id)}
      <div class="ac-muted">{effect.label}</div>
      {#each FREQUENCIES as frequency (frequency.id)}
        {@const n = count(effect.id, frequency.id)}
        {@const meta = impactMeta(impactOf(effect.id, frequency.id))}
        <button class="ac-heat-cell" aria-label={`${title}, ${effect.label}, ${frequency.label}, ${n}`} onclick={() => onpick(effect.id, frequency.id)}>
          {#if n > 0}<span class="ac-badge ac-badge-{meta.color}">{n}</span>{:else}<span class="ac-hint">0</span>{/if}
        </button>
      {/each}
    {/each}
  </div>
</div>

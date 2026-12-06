<script lang="ts">
  import { styleDrivers, topologyLabel } from "../../domain/architecture";
  import { STYLES, costLabel, effectiveRatings } from "../../domain/catalog";
  import { scoreStyle } from "../../domain/scoring";
  import type { ArchitectureDoc, QualityItem } from "../../domain/types";
  import { fitTone } from "./fit-tone";

  let { doc, items }: { doc: ArchitectureDoc; items: QualityItem[] } = $props();

  let drivers = $derived(styleDrivers(items));
  let columns = $derived(drivers.slice(0, 4));
  let scored = $derived(
    STYLES.map((style) => ({ style, score: scoreStyle(style, drivers, doc.integrationPattern) })).sort(
      (a, b) => (b.score ?? 0) - (a.score ?? 0),
    ),
  );
</script>

{#if drivers.length === 0}
  <div class="ac-callout ac-callout-orange">Mark driving or high-priority characteristics to score styles against this project.</div>
{/if}
{#if drivers.length > columns.length}
  <p class="ac-hint ac-compare-note">Fit uses all {drivers.length} drivers; the first {columns.length} are shown.</p>
{/if}
<table class="ac-table ac-table-static">
  <thead>
    <tr>
      <th>Style</th><th>Topology</th><th>Cost</th><th>Fit</th>
      {#each columns as item, index (`${index}-${item.id}`)}<th class="ac-driver-col">{item.name}</th>{/each}
    </tr>
  </thead>
  <tbody>
    {#each scored as { style, score } (style.id)}
      {@const ratings = effectiveRatings(style, doc.integrationPattern)}
      <tr>
        <td>{style.name}{doc.primaryStyleId === style.id ? " · primary" : ""}</td>
        <td>{topologyLabel(style)}</td>
        <td class="ac-num ac-cost">{costLabel(style.costTier)}</td>
        <td class="ac-num {fitTone(score) ? `ac-fit ac-fit-${fitTone(score)}` : ''}">{score == null ? "—" : score.toFixed(1)}</td>
        {#each columns as item, index (`${index}-${item.id}`)}<td class="ac-num ac-driver-col">{ratings[item.catalogId] ?? "—"}</td>{/each}
      </tr>
    {/each}
  </tbody>
</table>
<p class="ac-hint">Fit is a weighted average of the style profile against your driving and high-priority characteristics. 5 is a strong fit.</p>

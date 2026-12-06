<script lang="ts">
  import StyleTopology from "./StyleTopology.svelte";
  import FieldLabel from "../components/FieldLabel.svelte";
  import { onDestroy, untrack } from "svelte";
  import { today } from "../../domain/adr";
  import { styleDecision, topologyLabel } from "../../domain/architecture";
  import {
    CHARACTERISTICS, INTEGRATION_PATTERNS, costLabel, effectiveRatings, integrationPatternByValue, type StyleProfile,
  } from "../../domain/catalog";
  import type { ArchitectureDoc } from "../../domain/types";
  import { Debounced } from "../components/debounce";
  import type { ProjectState } from "../state";
  import RatingDots from "./RatingDots.svelte";

  let {
    project,
    style,
    doc,
    onopenadr,
  }: { project: ProjectState; style: StyleProfile; doc: ArchitectureDoc; onopenadr: (fileName: string) => void } = $props();

  const SAVE_DELAY = 600;
  // svelte-ignore state_referenced_locally -- seeded once; later disk changes apply only when no save is pending
  let pattern = $state(doc.integrationPattern);
  let recording = $state(false);
  // svelte-ignore state_referenced_locally -- the project does not change for the life of the panel
  const current = project.current;
  /** The decision already recorded for this style, so recording again does not make a second one. */
  let recorded = $derived($current?.snapshot.adrs.find((adr) => adr.title === styleDecision(style, "").title));

  // A save that has left the debounce but not finished writing. A reload that lands meanwhile
  // still carries the old value, so adoption waits for it too.
  let patternWriting = 0;
  const patternSave = new Debounced(SAVE_DELAY, () => {
    patternWriting++;
    void project.run((store) => store.setIntegrationPattern(pattern)).finally(() => patternWriting--);
  });

  // Adopt disk changes only when the document changes; typing must not re-run this.
  $effect(() => {
    const incoming = doc.integrationPattern;
    untrack(() => {
      if (!patternSave.pending && patternWriting === 0 && incoming !== pattern) pattern = incoming;
    });
  });

  let isPrimary = $derived(doc.primaryStyleId === style.id);
  let selectedPattern = $derived(integrationPatternByValue(pattern));
  let ratings = $derived(effectiveRatings(style, pattern));
  let rated = $derived(CHARACTERISTICS.filter((item) => ratings[item.id] != null));

  function onPattern(event: Event): void {
    const value = (event.currentTarget as HTMLSelectElement).value;
    pattern = value === "none" ? "" : value;
    patternSave.schedule();
  }

  function usePrimary(): void {
    void project.run((store) => store.setPrimaryStyle(style.id));
  }

  async function record(): Promise<void> {
    if (recording) return;
    recording = true;
    try {
      const result = await project.run((store) => store.saveAdr(styleDecision(style, today())));
      if (result.ok) onopenadr(result.value.fileName);
    } finally {
      recording = false;
    }
  }

  onDestroy(() => {
    patternSave.flush();
  });
</script>

<div class="ac-style-detail">
  <div class="ac-actions">
    <button class="mod-cta ac-use-style" disabled={isPrimary} onclick={usePrimary}>{isPrimary ? "Primary style" : "Use this style"}</button>
    {#if recorded}
      <button class="ac-record ac-open-decision" onclick={() => onopenadr(recorded.fileName)}>Open decision {recorded.id}</button>
    {:else}
      <button class="ac-record" disabled={recording} onclick={record}>Record as decision</button>
    {/if}
  </div>
  <div class="ac-actions">
    <span class="ac-badge {style.topology === 'distributed' ? 'ac-badge-purple' : 'ac-badge-blue'}">{topologyLabel(style)}</span>
    <span class="ac-badge ac-badge-plain">{style.partitioning === "domain" ? "Domain" : "Technical"} partitioning</span>
    <span class="ac-badge ac-badge-green ac-badge-plain">Cost {costLabel(style.costTier)}</span>
  </div>
  <p>{style.summary}</p>
  <StyleTopology styleId={style.id} styleName={style.name} {pattern} />
  {#if style.id === "microservices"}
    <div class="ac-field">
      <FieldLabel label="Integration pattern" help="style.integrationPattern" />
      <select class="dropdown" name="integrationPattern" aria-label="Integration pattern" value={pattern || "none"} onchange={onPattern}>
        <option value="none">Not chosen</option>
        {#each INTEGRATION_PATTERNS as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
      </select>
      {#if selectedPattern}
        <span class="ac-muted">{selectedPattern.description}</span>
        <span class="ac-hint">{selectedPattern.effect} Fit profile scores below reflect this choice.</span>
      {/if}
    </div>
  {/if}
  <div class="ac-field">
    <strong>When to use it</strong>
    <span class="ac-muted">{style.when}</span>
  </div>
  <div class="ac-field">
    <strong>Watch for</strong>
    <ul class="ac-pitfalls">
      {#each style.pitfalls as pitfall (pitfall)}<li>{pitfall}</li>{/each}
    </ul>
  </div>
  <div class="ac-field ac-fit-profile">
    <strong>Fit profile</strong>
    {#each rated as item (item.id)}
      <div class="ac-rating-row">
        <span class="ac-muted" title={item.definition}>{item.name}</span>
        <RatingDots value={ratings[item.id] ?? 0} />
      </div>
    {/each}
  </div>
</div>

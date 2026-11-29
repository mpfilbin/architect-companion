<script lang="ts">
  import StyleTopology from "./StyleTopology.svelte";
  import FieldLabel from "../components/FieldLabel.svelte";
  import { onDestroy, untrack } from "svelte";
  import { today } from "../../domain/adr";
  import { provenanceNote, styleDecision, topologyLabel } from "../../domain/architecture";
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
  let rationale = $state(doc.rationale);
  // svelte-ignore state_referenced_locally -- seeded once; later disk changes apply only when no save is pending
  let pattern = $state(doc.integrationPattern);
  let recording = $state(false);

  // Saves that have left the debounce but not finished writing. A reload that lands meanwhile
  // still carries the old text, so adoption waits for them too.
  let rationaleWriting = 0;
  let patternWriting = 0;
  const rationaleSave = new Debounced(SAVE_DELAY, () => {
    rationaleWriting++;
    void project.run((store) => store.setRationale(rationale)).finally(() => rationaleWriting--);
  });
  const patternSave = new Debounced(SAVE_DELAY, () => {
    patternWriting++;
    void project.run((store) => store.setIntegrationPattern(pattern)).finally(() => patternWriting--);
  });

  // Adopt disk changes only when the document changes; typing must not re-run these.
  $effect(() => {
    const incoming = doc.rationale;
    untrack(() => {
      if (!rationaleSave.pending && rationaleWriting === 0 && incoming !== rationale) rationale = incoming;
    });
  });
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

  function onRationale(event: Event): void {
    rationale = (event.currentTarget as HTMLTextAreaElement).value;
    rationaleSave.schedule();
  }

  function usePrimary(): void {
    void project.run((store) => store.setPrimaryStyle(style.id));
  }

  async function record(): Promise<void> {
    if (recording) return;
    recording = true;
    try {
      rationaleSave.flush();
      const result = await project.run((store) => store.saveAdr(styleDecision(style, rationale, today())));
      if (result.ok) onopenadr(result.value.fileName);
    } finally {
      recording = false;
    }
  }

  onDestroy(() => {
    rationaleSave.flush();
    patternSave.flush();
  });
</script>

<div class="ac-style-detail">
  <div class="ac-actions">
    <button class="mod-cta ac-use-style" disabled={isPrimary} onclick={usePrimary}>{isPrimary ? "Primary style" : "Use this style"}</button>
    <button class="ac-record" disabled={recording} onclick={record}>Record as decision</button>
  </div>
  <p>{style.summary}</p>
  <StyleTopology styleId={style.id} styleName={style.name} {pattern} />
  <div class="ac-actions">
    <span class="ac-badge {style.topology === 'distributed' ? 'ac-badge-purple' : 'ac-badge-blue'}">{topologyLabel(style)}</span>
    <span class="ac-badge ac-badge-plain">{style.partitioning === "domain" ? "Domain" : "Technical"} partitioning</span>
    <span class="ac-badge ac-badge-green ac-badge-plain">Cost {costLabel(style.costTier)}</span>
  </div>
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
    {#each style.pitfalls as pitfall (pitfall)}<span class="ac-muted">{pitfall}</span>{/each}
  </div>
  <div class="ac-field">
    <strong>Fit profile</strong>
    <span class="ac-hint">{provenanceNote(style)}</span>
    {#each rated as item (item.id)}
      <div class="ac-rating-row">
        <span class="ac-muted" title={item.definition}>{item.name}</span>
        <RatingDots value={ratings[item.id] ?? 0} />
      </div>
    {/each}
  </div>
  <label class="ac-field">
    <FieldLabel label="Why this style" help="style.rationale" />
    <textarea
      name="rationale"
      placeholder="What in the domain or constraints makes this style the right bet?"
      value={rationale}
      oninput={onRationale}
    ></textarea>
  </label>
</div>

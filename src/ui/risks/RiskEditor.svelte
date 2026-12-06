<script lang="ts">
  import FieldLabel from "../components/FieldLabel.svelte";
  import { Notice } from "obsidian";
  import { onDestroy, onMount } from "svelte";
  import { get } from "svelte/store";
  import { warningsFor } from "../../domain/risk-rules";
  import { ADM_PHASES } from "../../domain/adm";
  import { CATEGORIES, EFFECTS, FREQUENCIES, RISK_STATUSES, blankRisk, classificationMeta, residualClass } from "../../domain/risks";
  import type { ArchitectureRisk } from "../../domain/types";
  import AdrLinksField from "../components/AdrLinksField.svelte";
  import ChoiceField from "../components/ChoiceField.svelte";
  import { ItemEditor } from "../components/item-editor";
  import type { WorkspaceHost } from "../host";
  import { ConfirmModal } from "../modals/ConfirmModal";
  import type { ProjectState } from "../state";
  import ImpactBadge from "./ImpactBadge.svelte";

  let {
    host,
    project,
    id,
    onclose,
    onsaved,
  }: { host: WorkspaceHost; project: ProjectState; id: string; onclose: () => void; onsaved: (id: string) => void } = $props();

  const opts = <T extends string>(list: { id: T; label: string; detail?: string }[]) =>
    list.map((entry) => ({ id: entry.id, label: entry.label, detail: entry.detail }));

  // svelte-ignore state_referenced_locally -- the editor is remounted per item via {#key}
  const current = project.current;
  // svelte-ignore state_referenced_locally -- one-time read at mount
  const items = get(current)?.snapshot.risks.items ?? [];
  // svelte-ignore state_referenced_locally -- one-time read at mount
  const initial = id ? items.find((item) => item.id === id) ?? null : null;
  // svelte-ignore state_referenced_locally -- one-time read at mount
  const editor = new ItemEditor<ArchitectureRisk>({
    project,
    initial,
    blank: () => blankRisk(items),
    find: (view, loaded) => view.snapshot.risks.items.find((item) => item.id === loaded.id),
    goneMessage: "That risk no longer exists",
    onclose,
    guard: host.guard,
  });
  const { draft, conflict, saving, dirty, isNew } = editor;
  let warnings = $derived(warningsFor($draft));
  let residualMeta = $derived(classificationMeta(residualClass($draft)));
  let adrs = $derived($current?.snapshot.adrs ?? []);

  onMount(() => {
    // svelte-ignore state_referenced_locally -- checked once at mount
    if (id && !initial) {
      new Notice("That risk no longer exists");
      editor.close();
      return;
    }
    editor.start();
  });
  onDestroy(() => editor.stop());

  async function save(): Promise<void> {
    const wasNew = get(isNew);
    const saved = await editor.save((store, value) => store.upsertRisk(value, { isNew: wasNew }), "Risk saved");
    if (saved && wasNew) onsaved(saved.id);
  }

  function confirmDelete(): void {
    const target = get(editor.loaded);
    if (!target) return;
    new ConfirmModal(
      host.app,
      { title: "Delete this risk?", message: `${target.id} will be removed from the risk register.`, confirmText: "Delete" },
      () => void editor.remove((store, loaded) => store.deleteRisk(loaded.id)),
    ).open();
  }
</script>

<div class="ac-module-header">
  <button class="clickable-icon" aria-label="All risks" onclick={() => editor.leave()}>←</button>
  <h2>{$isNew ? "New risk" : $draft.id}</h2>
  <span class="ac-spacer"></span>
  <div class="ac-actions">
    <button class="mod-cta ac-save" disabled={!$dirty || $saving || !$draft.name.trim()} onclick={save}>Save</button>
    {#if !$isNew}<button class="mod-warning ac-delete" onclick={confirmDelete}>Delete</button>{/if}
  </div>
</div>
<p class="ac-muted">Rate the risk before mitigation, then again after it.</p>

{#if $conflict}
  <div class="ac-banner" role="alert">
    <span>This risk changed on disk while you were editing.</span>
    <button class="ac-reload" onclick={() => editor.reloadFromDisk()}>Reload (discard my edits)</button>
    <button class="ac-keep" onclick={() => editor.keepEditing()}>Keep editing</button>
  </div>
{/if}

<div class="ac-form">
  {#each warnings as warning (warning)}<div class="ac-callout ac-callout-orange">{warning}</div>{/each}
  <div class="ac-help">
    <strong>Before you record a risk</strong>
    <p class="ac-muted"><strong>Name:</strong> one event that could happen, such as "Checkout cannot handle a 10× traffic spike", not a broad topic like "Scalability".</p>
    <p class="ac-muted"><strong>Category and ADM phase:</strong> the category is who would own the response; the phase is where the risk first matters.</p>
    <p class="ac-muted"><strong>Owner:</strong> the person who can act on the risk, not only report it.</p>
    <p class="ac-muted"><strong>Initial assessment:</strong> rate it as if nothing is done. Effect is the damage if it happens; frequency is how often it is expected.</p>
    <p class="ac-muted"><strong>Mitigation:</strong> the specific action you will take, and which rating it changes.</p>
    <p class="ac-muted"><strong>Residual assessment:</strong> rate it as it will stand once that action is in place. If nothing changes, keep the initial ratings.</p>
    <p class="ac-muted"><strong>Status:</strong> use Closed only when the risk no longer exists, not when the mitigation is planned.</p>
  </div>
  <label class="ac-field"><FieldLabel label="Name" help="risk.name" /><input name="name" type="text" placeholder="What could go wrong" class:ac-invalid={!$draft.name.trim()} aria-invalid={!$draft.name.trim()} bind:value={$draft.name} /></label>
  {#if !$draft.name.trim()}<div class="ac-hint ac-required">Risk name is required</div>{/if}
  <div class="ac-form-row">
    <ChoiceField label="Category" name="category" help="risk.category" bind:value={$draft.category} options={opts(CATEGORIES)} />
    <ChoiceField label="ADM phase" name="admPhase" help="risk.admPhase" bind:value={$draft.admPhase} options={opts(ADM_PHASES)} />
  </div>
  <label class="ac-field"><FieldLabel label="Description" help="risk.description" /><textarea name="description" placeholder="Where it comes from, and what it threatens" bind:value={$draft.description}></textarea></label>
  <div class="ac-form-row">
    <label class="ac-field"><FieldLabel label="Owner" help="risk.owner" /><input name="owner" type="text" placeholder="Who carries this risk" bind:value={$draft.owner} /></label>
    <ChoiceField label="Status" name="status" help="risk.status" bind:value={$draft.status} options={opts(RISK_STATUSES)} />
  </div>
  <h3>Initial assessment</h3>
  <div class="ac-form-row">
    <ChoiceField label="Effect" name="initialEffect" help="risk.initialEffect" bind:value={$draft.initialEffect} options={opts(EFFECTS)} />
    <ChoiceField label="Frequency" name="initialFrequency" help="risk.initialFrequency" bind:value={$draft.initialFrequency} options={opts(FREQUENCIES)} />
  </div>
  <div class="ac-impact-row"><span class="ac-muted">Initial impact</span><ImpactBadge effect={$draft.initialEffect} frequency={$draft.initialFrequency} /></div>
  <label class="ac-field"><FieldLabel label="Mitigation" help="risk.mitigation" /><textarea name="mitigation" placeholder="The action that reduces the effect, the frequency, or both" bind:value={$draft.mitigation}></textarea></label>
  <h3>Residual assessment</h3>
  <div class="ac-form-row">
    <ChoiceField label="Effect" name="residualEffect" help="risk.residualEffect" bind:value={$draft.residualEffect} options={opts(EFFECTS)} />
    <ChoiceField label="Frequency" name="residualFrequency" help="risk.residualFrequency" bind:value={$draft.residualFrequency} options={opts(FREQUENCIES)} />
  </div>
  <div class="ac-impact-row">
    <span class="ac-muted">Residual impact</span>
    <ImpactBadge effect={$draft.residualEffect} frequency={$draft.residualFrequency} />
    <span class="ac-badge ac-badge-{residualMeta.color} ac-residual-class">{residualMeta.label}</span>
  </div>
  <AdrLinksField {adrs} value={$draft.adrIds} onchange={(ids) => ($draft.adrIds = ids)} description="Decisions that mitigate this risk or accept it" help="risk.adrIds" />
  <label class="ac-field"><FieldLabel label="Notes" help="risk.notes" /><textarea name="notes" bind:value={$draft.notes}></textarea></label>
</div>

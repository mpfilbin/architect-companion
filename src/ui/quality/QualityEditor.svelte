<script lang="ts">
  import { Notice } from "obsidian";
  import { onDestroy, onMount } from "svelte";
  import { get } from "svelte/store";
  import { QUALITY_PRIORITIES, newQualityItem } from "../../domain/quality";
  import type { QualityItem } from "../../domain/types";
  import AdrLinksField from "../components/AdrLinksField.svelte";
  import ChoiceField from "../components/ChoiceField.svelte";
  import { ItemEditor } from "../components/item-editor";
  import type { WorkspaceHost } from "../host";
  import { ConfirmModal } from "../modals/ConfirmModal";
  import type { ProjectState } from "../state";

  let { host, project, id, onclose }: { host: WorkspaceHost; project: ProjectState; id: string; onclose: () => void } = $props();

  // Scenario fields, labels and tips verbatim from $APP/renderer/views/quality-view.tsx.
  const SCENARIO: { key: "source" | "stimulus" | "environment" | "response" | "measure"; label: string; tip: string; description?: string; placeholder?: string }[] = [
    { key: "source", label: "Source", tip: "Who or what generates the stimulus, such as a customer, an operator, or a scheduled job.", description: "Who or what generates the stimulus" },
    { key: "stimulus", label: "Stimulus", tip: "The event or condition that triggers the response, such as a spike in orders." },
    { key: "environment", label: "Environment", tip: "The conditions when the stimulus happens, such as normal operation, peak load, or a deployment." },
    { key: "response", label: "Response", tip: "What the system should do in reaction to the stimulus." },
    { key: "measure", label: "Measure", tip: "How you will know the response is good enough, as a number you can test, such as p95 under 200 ms.", description: "A number you can test", placeholder: "p95 under 200 ms" },
  ];

  // svelte-ignore state_referenced_locally -- the editor is remounted per item via {#key}
  const current = project.current;
  // svelte-ignore state_referenced_locally -- one-time read at mount
  const initial = get(current)?.snapshot.quality.items.find((item) => item.id === id) ?? null;
  // svelte-ignore state_referenced_locally -- one-time read at mount
  const editor = new ItemEditor<QualityItem>({
    project,
    initial,
    // Never shown: quality items are only created from the catalog; a missing item closes the editor at mount.
    blank: () => newQualityItem("performance", id),
    find: (view, loaded) => view.snapshot.quality.items.find((item) => item.id === loaded.id),
    goneMessage: "That characteristic no longer exists",
    onclose,
    guard: host.guard,
  });
  const { draft, conflict, saving, dirty } = editor;
  let adrs = $derived($current?.snapshot.adrs ?? []);

  onMount(() => {
    if (!initial) {
      new Notice("That characteristic no longer exists");
      editor.close();
      return;
    }
    editor.start();
  });
  onDestroy(() => editor.stop());

  function confirmRemove(): void {
    new ConfirmModal(
      host.app,
      { title: "Remove this characteristic?", message: `${$draft.name} will be removed from this project.`, confirmText: "Remove" },
      () => void editor.remove((store, loaded) => store.deleteQualityItem(loaded.id)),
    ).open();
  }
</script>

{#if initial}
  <div class="ac-module-header">
    <button class="clickable-icon" aria-label="All characteristics" onclick={() => editor.leave()}>←</button>
    <h2>{$draft.name}</h2>
    <span class="ac-spacer"></span>
    <div class="ac-actions">
      <button class="mod-cta ac-save" disabled={!$dirty || $saving} onclick={() => editor.save((store, value) => store.upsertQualityItem(value), "Characteristic saved")}>Save</button>
      <button class="mod-warning ac-delete" onclick={confirmRemove}>Remove</button>
    </div>
  </div>
  <p class="ac-muted">{$draft.definition}</p>

  {#if $conflict}
    <div class="ac-banner" role="alert">
      <span>This characteristic changed on disk while you were editing.</span>
      <button class="ac-reload" onclick={() => editor.reloadFromDisk()}>Reload (discard my edits)</button>
      <button class="ac-keep" onclick={() => editor.keepEditing()}>Keep editing</button>
    </div>
  {/if}

  <div class="ac-form">
    <div class="ac-form-row">
      <ChoiceField
        label="Priority"
        name="priority"
        hint="How much this characteristic matters to the system's success. High means it shapes the architecture."
        bind:value={$draft.priority}
        options={QUALITY_PRIORITIES.map((p) => ({ id: p.value, label: p.label }))}
      />
      <div class="ac-field">
        <span>Driving</span>
        <button class="ac-driving" class:mod-cta={$draft.driving} onclick={() => ($draft.driving = !$draft.driving)}>
          {$draft.driving ? "Driving characteristic" : "Mark as driving"}
        </button>
      </div>
    </div>
    {#each SCENARIO as field (field.key)}
      <label class="ac-field" title={field.tip}>
        <span>{field.label}</span>
        <input name={field.key} type="text" placeholder={field.placeholder ?? ""} bind:value={$draft.scenario[field.key]} />
        {#if field.description}<span class="ac-hint">{field.description}</span>{/if}
      </label>
    {/each}
    <AdrLinksField {adrs} value={$draft.adrIds} onchange={(ids) => ($draft.adrIds = ids)} description="Decisions that address this characteristic" />
    <label class="ac-field" title="Context, trade-offs, or open questions about this characteristic.">
      <span>Notes</span>
      <textarea name="notes" bind:value={$draft.notes}></textarea>
    </label>
  </div>
{/if}

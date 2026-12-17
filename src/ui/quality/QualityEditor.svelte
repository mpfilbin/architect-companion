<script lang="ts">
  import { useWorkspace } from "../workspace";
  import FieldLabel from "../components/FieldLabel.svelte";
  import { onDestroy, onMount } from "svelte";
  import { get } from "svelte/store";
  import { QUALITY_PRIORITIES, newQualityItem } from "../../domain/quality";
  import type { QualityItem } from "../../domain/types";
  import AdrLinksField from "../components/AdrLinksField.svelte";
  import ChoiceField from "../components/ChoiceField.svelte";
  import { ItemEditor } from "../components/item-editor";
  import { useDialogs, useNotifier } from "../ports";
  import type { ProjectState } from "../state";

  let { project, id, onclose }: { project: ProjectState; id: string; onclose: () => void } = $props();
  const workspace = useWorkspace();

  // Scenario fields and labels verbatim from $APP/renderer/views/quality-view.tsx; their help text is in field-help.ts.
  const SCENARIO: { key: "source" | "stimulus" | "environment" | "response" | "measure"; label: string; description?: string; placeholder?: string }[] = [
    { key: "source", label: "Source", description: "Who or what generates the stimulus" },
    { key: "stimulus", label: "Stimulus" },
    { key: "environment", label: "Environment" },
    { key: "response", label: "Response" },
    { key: "measure", label: "Measure", description: "A number you can test", placeholder: "p95 under 200 ms" },
  ];

  const notifier = useNotifier();
  const dialogs = useDialogs();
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
    guard: workspace.guard,
  });
  const { draft, conflict, saving, dirty } = editor;
  let adrs = $derived($current?.snapshot.adrs ?? []);

  onMount(() => {
    if (!initial) {
      notifier.notify("That characteristic no longer exists");
      editor.close();
      return;
    }
    editor.start();
  });
  onDestroy(() => editor.stop());

  async function confirmRemove(): Promise<void> {
    const confirmed = await dialogs.confirm({ title: "Remove this characteristic?", message: `${$draft.name} will be removed from this project.`, confirmText: "Remove" });
    if (confirmed) void editor.remove((store, loaded) => store.deleteQualityItem(loaded.id));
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
        help="quality.priority"
        bind:value={$draft.priority}
        options={QUALITY_PRIORITIES.map((p) => ({ id: p.value, label: p.label }))}
      />
      <div class="ac-field">
        <FieldLabel label="Driving" help="quality.driving" />
        <button class="ac-driving" class:mod-cta={$draft.driving} onclick={() => ($draft.driving = !$draft.driving)}>
          {$draft.driving ? "Driving characteristic" : "Mark as driving"}
        </button>
      </div>
    </div>
    {#each SCENARIO as field (field.key)}
      <label class="ac-field">
        <FieldLabel label={field.label} help={`quality.${field.key}`} />
        <input name={field.key} type="text" placeholder={field.placeholder ?? ""} bind:value={$draft.scenario[field.key]} />
        {#if field.description}<span class="ac-hint">{field.description}</span>{/if}
      </label>
    {/each}
    <AdrLinksField {adrs} value={$draft.adrIds} onchange={(ids) => ($draft.adrIds = ids)} description="Decisions that address this characteristic" help="quality.adrIds" />
    <label class="ac-field">
      <FieldLabel label="Notes" help="quality.notes" />
      <textarea name="notes" bind:value={$draft.notes}></textarea>
    </label>
  </div>
{/if}

<!-- src/ui/requirements/RequirementEditor.svelte -->
<script lang="ts">
  import { useWorkspace } from "../workspace";
  import { useNavigation } from "../navigation";
  import FieldLabel from "../components/FieldLabel.svelte";
  import { onDestroy, onMount } from "svelte";
  import { get } from "svelte/store";
  import { qualifyRequirement } from "../../domain/checks";
  import {
    REQUIREMENT_PRIORITIES,
    REQUIREMENT_STATUSES,
    REQUIREMENT_TYPES,
    blankRequirement,
    promoteIfQualified,
  } from "../../domain/requirements";
  import type { Requirement, RequirementType } from "../../domain/types";
  import AdrLinksField from "../components/AdrLinksField.svelte";
  import ChoiceField from "../components/ChoiceField.svelte";
  import { ItemEditor } from "../components/item-editor";
  import { useDialogs, useNotifier } from "../ports";
  import type { ProjectState } from "../state";

  let {
    project,
    id,
    seed = null,
    onclose,
    onsaved,
  }: {
    project: ProjectState;
    id: string;
    seed?: { type: RequirementType; notes: string } | null;
    onclose: () => void;
    onsaved: (id: string) => void;
  } = $props();
  const workspace = useWorkspace();

  const notifier = useNotifier();
  const dialogs = useDialogs();
  // svelte-ignore state_referenced_locally -- the editor is remounted per item via {#key}
  const current = project.current;
  // svelte-ignore state_referenced_locally -- one-time read at mount; the editor is remounted per item
  const items = get(current)?.snapshot.requirements.items ?? [];
  // svelte-ignore state_referenced_locally -- one-time read at mount; the editor is remounted per item
  const initial = id ? items.find((item) => item.id === id) ?? null : null;
  // svelte-ignore state_referenced_locally -- one-time read at mount; the editor is remounted per item
  const editor = new ItemEditor<Requirement>({
    project,
    initial,
    blank: () => blankRequirement(seed?.type ?? "functional", items, seed?.notes ?? ""),
    find: (view, loaded) => view.snapshot.requirements.items.find((item) => item.id === loaded.id),
    goneMessage: "That requirement no longer exists",
    onclose,
    guard: workspace.guard,
  });
  const { draft, conflict, saving, dirty, isNew } = editor;

  let issues = $derived(qualifyRequirement($draft));
  let characteristics = $derived($current?.snapshot.quality.items ?? []);
  let adrs = $derived($current?.snapshot.adrs ?? []);

  onMount(() => {
    // svelte-ignore state_referenced_locally -- checked once at mount
    if (id && !initial) {
      notifier.notify("That requirement no longer exists");
      editor.close();
      return;
    }
    editor.start();
  });
  onDestroy(() => editor.stop());

  async function save(): Promise<void> {
    const wasNew = get(isNew);
    // A captured requirement with nothing flagged becomes qualified, unless the user chose the status in this edit.
    const started = get(editor.loaded)?.status ?? "captured";
    const saved = await editor.save(
      (store, value) => store.upsertRequirement(value.status === started ? promoteIfQualified(value) : value, { isNew: wasNew }),
      "Requirement saved",
    );
    if (saved && wasNew) onsaved(saved.id);
  }

  async function confirmDelete(): Promise<void> {
    const target = get(editor.loaded);
    if (!target) return;
    const confirmed = await dialogs.confirm({ title: "Delete this requirement?", message: `${target.id} will be removed from requirements.json.`, confirmText: "Delete" });
    if (confirmed) void editor.remove((store, loaded) => store.deleteRequirement(loaded.id));
  }

  function setLinked(event: Event): void {
    const value = (event.currentTarget as HTMLSelectElement).value;
    // Only the first is chosen here; others a hand-edited or imported file holds are kept, not replaced.
    const others = $draft.linkedCharacteristics.slice(1);
    $draft.linkedCharacteristics = value ? [value, ...others] : others;
  }

  const navigate = useNavigation();
  let linkedCharacteristic = $derived(characteristics.find((item) => item.id === $draft.linkedCharacteristics[0]));
  let alsoLinked = $derived($draft.linkedCharacteristics.slice(1).map((linked) => characteristics.find((item) => item.id === linked)?.name ?? linked));
</script>

<div class="ac-module-header">
  <button class="clickable-icon" aria-label="All requirements" onclick={() => editor.leave()}>←</button>
  <h2>{$isNew ? "New requirement" : $draft.id}</h2>
  <span class="ac-spacer"></span>
  <div class="ac-actions">
    <button class="mod-cta ac-save" disabled={!$dirty || $saving || !$draft.statement.trim()} onclick={save}>Save</button>
    {#if !$isNew}<button class="mod-warning ac-delete" onclick={confirmDelete}>Delete</button>{/if}
  </div>
</div>

{#if $conflict}
  <div class="ac-banner" role="alert">
    <span>This requirement changed on disk while you were editing.</span>
    <button class="ac-reload" onclick={() => editor.reloadFromDisk()}>Reload (discard my edits)</button>
    <button class="ac-keep" onclick={() => editor.keepEditing()}>Keep editing</button>
  </div>
{/if}

<div class="ac-form">
  {#if issues.length > 0}<div class="ac-callout ac-callout-orange">{issues[0]}</div>{/if}
  <label class="ac-field">
    <FieldLabel label="Statement" help="requirement.statement" />
    <textarea name="statement" class:ac-invalid={!$draft.statement.trim()} aria-invalid={!$draft.statement.trim()} bind:value={$draft.statement}></textarea>
  </label>
  <div class="ac-form-row">
    <ChoiceField label="Type" name="type" help="requirement.type" bind:value={$draft.type} options={REQUIREMENT_TYPES.map((t) => ({ id: t.value, label: t.label }))} />
    <ChoiceField label="Priority" name="priority" help="requirement.priority" bind:value={$draft.priority} options={REQUIREMENT_PRIORITIES.map((p) => ({ id: p.value, label: p.label }))} />
    <ChoiceField label="Status" name="status" help="requirement.status" bind:value={$draft.status} options={REQUIREMENT_STATUSES.map((s) => ({ id: s.value, label: s.label }))} />
  </div>
  <label class="ac-field">
    <FieldLabel label="Source" help="requirement.source" />
    <input name="source" type="text" placeholder="Stakeholder, regulation, or system" bind:value={$draft.source} />
  </label>
  <label class="ac-field">
    <FieldLabel label="Acceptance criteria" help="requirement.acceptanceCriteria" />
    <textarea name="acceptanceCriteria" bind:value={$draft.acceptanceCriteria}></textarea>
  </label>
  <label class="ac-field">
    <FieldLabel label="Linked characteristic" help="requirement.linkedCharacteristic" />
    <div class="ac-select-row">
      <select class="dropdown" name="linkedCharacteristic" value={$draft.linkedCharacteristics[0] ?? ""} onchange={setLinked}>
        <option value="">None</option>
        {#each characteristics as item (item.id)}
          <option value={item.id}>{item.name}</option>
        {/each}
      </select>
      {#if navigate && linkedCharacteristic}
        <button class="ac-link ac-open-link" onclick={() => navigate("quality", linkedCharacteristic.id)}>Open</button>
      {/if}
    </div>
    {#if alsoLinked.length > 0}
      <span class="ac-muted ac-also-linked">Also linked: {alsoLinked.join(", ")}</span>
    {/if}
  </label>
  <AdrLinksField
    {adrs}
    value={$draft.adrIds}
    onchange={(ids) => ($draft.adrIds = ids)}
    description="Decisions that satisfy or constrain this requirement"
    help="requirement.adrIds"
  />
  <label class="ac-field">
    <FieldLabel label="Notes" help="requirement.notes" />
    <textarea name="notes" bind:value={$draft.notes}></textarea>
  </label>
</div>

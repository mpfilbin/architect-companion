<script lang="ts">
  import { Notice } from "obsidian";
  import { onDestroy, onMount } from "svelte";
  import { get } from "svelte/store";
  import { LEVELS, blankStakeholder, isUnheard } from "../../domain/stakeholders";
  import type { Stakeholder } from "../../domain/types";
  import ChoiceField from "../components/ChoiceField.svelte";
  import FieldLabel from "../components/FieldLabel.svelte";
  import LinksField from "../components/LinksField.svelte";
  import { ItemEditor } from "../components/item-editor";
  import type { WorkspaceHost } from "../host";
  import { ConfirmModal } from "../modals/ConfirmModal";
  import type { ProjectState } from "../state";

  let {
    host,
    project,
    id,
    onclose,
    onsaved,
  }: { host: WorkspaceHost; project: ProjectState; id: string; onclose: () => void; onsaved: (id: string) => void } = $props();

  // svelte-ignore state_referenced_locally -- the editor is remounted per item via {#key}
  const current = project.current;
  // svelte-ignore state_referenced_locally -- one-time read at mount; the editor is remounted per item
  const items = get(current)?.snapshot.stakeholders.items ?? [];
  // svelte-ignore state_referenced_locally -- one-time read at mount; the editor is remounted per item
  const initial = id ? items.find((item) => item.id === id) ?? null : null;
  // svelte-ignore state_referenced_locally -- one-time read at mount; the editor is remounted per item
  const editor = new ItemEditor<Stakeholder>({
    project,
    initial,
    blank: () => blankStakeholder(items),
    find: (view, loaded) => view.snapshot.stakeholders.items.find((item) => item.id === loaded.id),
    goneMessage: "That stakeholder no longer exists",
    onclose,
    guard: host.guard,
  });
  const { draft, conflict, saving, dirty, isNew } = editor;

  let linkData = $derived({
    adrs: $current?.snapshot.adrs ?? [],
    requirements: $current?.snapshot.requirements ?? { items: [] },
    quality: $current?.snapshot.quality ?? { items: [], tradeoffs: [] },
  });
  let complete = $derived($draft.name.trim() !== "");
  const levels = LEVELS.map((level) => ({ id: level.value, label: level.label }));

  onMount(() => {
    // svelte-ignore state_referenced_locally -- checked once at mount
    if (id && !initial) {
      new Notice("That stakeholder no longer exists");
      editor.close();
      return;
    }
    editor.start();
  });
  onDestroy(() => editor.stop());

  async function save(): Promise<void> {
    const wasNew = get(isNew);
    const saved = await editor.save((store, value) => store.upsertStakeholder(value, { isNew: wasNew }), "Stakeholder saved");
    if (saved && wasNew) onsaved(saved.id);
  }

  function confirmDelete(): void {
    const target = get(editor.loaded);
    if (!target) return;
    new ConfirmModal(
      host.app,
      { title: "Delete this stakeholder?", message: `${target.id} will be removed from stakeholders.json.`, confirmText: "Delete" },
      () => void editor.remove((store, loaded) => store.deleteStakeholder(loaded.id)),
    ).open();
  }
</script>

<div class="ac-module-header">
  <button class="clickable-icon" aria-label="All stakeholders" onclick={() => editor.leave()}>←</button>
  <h2>{$isNew ? "New stakeholder" : $draft.id}</h2>
  <span class="ac-spacer"></span>
  <div class="ac-actions">
    <button class="mod-cta ac-save" disabled={!$dirty || $saving || !complete} onclick={save}>Save</button>
    {#if !$isNew}<button class="mod-warning ac-delete" onclick={confirmDelete}>Delete</button>{/if}
  </div>
</div>

{#if $conflict}
  <div class="ac-banner" role="alert">
    <span>This stakeholder changed on disk while you were editing.</span>
    <button class="ac-reload" onclick={() => editor.reloadFromDisk()}>Reload (discard my edits)</button>
    <button class="ac-keep" onclick={() => editor.keepEditing()}>Keep editing</button>
  </div>
{/if}

<div class="ac-form">
  {#if isUnheard($draft)}<div class="ac-callout ac-callout-orange">A high-influence stakeholder should have their concerns written down.</div>{/if}
  <label class="ac-field">
    <FieldLabel label="Name" help="stakeholder.name" />
    <input name="name" type="text" placeholder="Head of Finance" class:ac-invalid={!$draft.name.trim()} aria-invalid={!$draft.name.trim()} bind:value={$draft.name} />
  </label>
  {#if !$draft.name.trim()}<div class="ac-hint ac-required">Stakeholder name is required</div>{/if}
  <label class="ac-field">
    <FieldLabel label="Role" help="stakeholder.role" />
    <input name="role" type="text" bind:value={$draft.role} />
  </label>
  <div class="ac-form-row">
    <ChoiceField label="Influence" name="influence" help="stakeholder.influence" bind:value={$draft.influence} options={levels} />
    <ChoiceField label="Interest" name="interest" help="stakeholder.interest" bind:value={$draft.interest} options={levels} />
  </div>
  <label class="ac-field">
    <FieldLabel label="Concerns" help="stakeholder.concerns" />
    <textarea name="concerns" bind:value={$draft.concerns}></textarea>
  </label>
  <LinksField
    data={linkData}
    kinds={["requirement", "quality"]}
    value={$draft.links}
    onchange={(links) => ($draft.links = links)}
    label="Linked requirements and qualities"
    help="stakeholder.links"
    description="What answers this stakeholder's concerns"
  />
  <label class="ac-field">
    <FieldLabel label="Notes" help="stakeholder.notes" />
    <textarea name="notes" bind:value={$draft.notes}></textarea>
  </label>
</div>

<script lang="ts">
  import { Notice } from "obsidian";
  import { onDestroy, onMount } from "svelte";
  import { get } from "svelte/store";
  import { PRINCIPLE_CATEGORIES, PRINCIPLE_STATUSES, blankPrinciple, isUnexplained } from "../../domain/principles";
  import type { Principle } from "../../domain/types";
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
  const items = get(current)?.snapshot.principles.items ?? [];
  // svelte-ignore state_referenced_locally -- one-time read at mount; the editor is remounted per item
  const initial = id ? items.find((item) => item.id === id) ?? null : null;
  // svelte-ignore state_referenced_locally -- one-time read at mount; the editor is remounted per item
  const editor = new ItemEditor<Principle>({
    project,
    initial,
    blank: () => blankPrinciple(items),
    find: (view, loaded) => view.snapshot.principles.items.find((item) => item.id === loaded.id),
    goneMessage: "That principle no longer exists",
    onclose,
    guard: host.guard,
  });
  const { draft, conflict, saving, dirty, isNew } = editor;

  let linkData = $derived({
    adrs: $current?.snapshot.adrs ?? [],
    requirements: $current?.snapshot.requirements ?? { items: [] },
    quality: $current?.snapshot.quality ?? { items: [], tradeoffs: [] },
  });
  let complete = $derived($draft.name.trim() !== "" && $draft.statement.trim() !== "");

  onMount(() => {
    // svelte-ignore state_referenced_locally -- checked once at mount
    if (id && !initial) {
      new Notice("That principle no longer exists");
      editor.close();
      return;
    }
    editor.start();
  });
  onDestroy(() => editor.stop());

  async function save(): Promise<void> {
    const wasNew = get(isNew);
    const saved = await editor.save((store, value) => store.upsertPrinciple(value, { isNew: wasNew }), "Principle saved");
    if (saved && wasNew) onsaved(saved.id);
  }

  function confirmDelete(): void {
    const target = get(editor.loaded);
    if (!target) return;
    new ConfirmModal(
      host.app,
      { title: "Delete this principle?", message: `${target.id} will be removed from principles.json.`, confirmText: "Delete" },
      () => void editor.remove((store, loaded) => store.deletePrinciple(loaded.id)),
    ).open();
  }
</script>

<div class="ac-module-header">
  <button class="clickable-icon" aria-label="All principles" onclick={() => editor.leave()}>←</button>
  <h2>{$isNew ? "New principle" : $draft.id}</h2>
  <span class="ac-spacer"></span>
  <div class="ac-actions">
    <button class="mod-cta ac-save" disabled={!$dirty || $saving || !complete} onclick={save}>Save</button>
    {#if !$isNew}<button class="mod-warning ac-delete" onclick={confirmDelete}>Delete</button>{/if}
  </div>
</div>

{#if $conflict}
  <div class="ac-banner" role="alert">
    <span>This principle changed on disk while you were editing.</span>
    <button class="ac-reload" onclick={() => editor.reloadFromDisk()}>Reload (discard my edits)</button>
    <button class="ac-keep" onclick={() => editor.keepEditing()}>Keep editing</button>
  </div>
{/if}

<div class="ac-form">
  {#if isUnexplained($draft)}<div class="ac-callout ac-callout-orange">An accepted principle should say why it holds and what it asks.</div>{/if}
  <label class="ac-field">
    <FieldLabel label="Name" help="principle.name" />
    <input name="name" type="text" placeholder="Buy before build" class:ac-invalid={!$draft.name.trim()} aria-invalid={!$draft.name.trim()} bind:value={$draft.name} />
  </label>
  {#if !$draft.name.trim()}<div class="ac-hint ac-required">Principle name is required</div>{/if}
  <div class="ac-form-row">
    <ChoiceField label="Category" name="category" help="principle.category" bind:value={$draft.category} options={PRINCIPLE_CATEGORIES.map((c) => ({ id: c.value, label: c.label }))} />
    <ChoiceField label="Status" name="status" help="principle.status" bind:value={$draft.status} options={PRINCIPLE_STATUSES.map((s) => ({ id: s.value, label: s.label }))} />
  </div>
  <label class="ac-field">
    <FieldLabel label="Statement" help="principle.statement" />
    <textarea name="statement" class:ac-invalid={!$draft.statement.trim()} aria-invalid={!$draft.statement.trim()} bind:value={$draft.statement}></textarea>
  </label>
  {#if !$draft.statement.trim()}<div class="ac-hint ac-required">Principle statement is required</div>{/if}
  <label class="ac-field">
    <FieldLabel label="Rationale" help="principle.rationale" />
    <textarea name="rationale" bind:value={$draft.rationale}></textarea>
  </label>
  <label class="ac-field">
    <FieldLabel label="Implications" help="principle.implications" />
    <textarea name="implications" bind:value={$draft.implications}></textarea>
  </label>
  <label class="ac-field">
    <FieldLabel label="Owner" help="principle.owner" />
    <input name="owner" type="text" bind:value={$draft.owner} />
  </label>
  <LinksField
    data={linkData}
    kinds={["decision"]}
    value={$draft.links}
    onchange={(links) => ($draft.links = links)}
    label="Linked decisions"
    help="principle.links"
    description="Decisions that apply this principle"
  />
  <label class="ac-field">
    <FieldLabel label="Notes" help="principle.notes" />
    <textarea name="notes" bind:value={$draft.notes}></textarea>
  </label>
</div>

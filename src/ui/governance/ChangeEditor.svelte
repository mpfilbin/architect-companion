<script lang="ts">
  import { Notice } from "obsidian";
  import { onDestroy, onMount } from "svelte";
  import { get } from "svelte/store";
  import { CHANGE_ASSESSMENTS, CHANGE_STATUSES, blankChangeRequest, isUnassessed } from "../../domain/change-requests";
  import type { ChangeRequest } from "../../domain/types";
  import ChoiceField from "../components/ChoiceField.svelte";
  import DateField from "../components/DateField.svelte";
  import FieldLabel from "../components/FieldLabel.svelte";
  import LinksField from "../components/LinksField.svelte";
  import ToggleListField from "../components/ToggleListField.svelte";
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
  const items = get(current)?.snapshot.changeRequests.items ?? [];
  // svelte-ignore state_referenced_locally -- one-time read at mount; the editor is remounted per item
  const initial = id ? items.find((item) => item.id === id) ?? null : null;
  // svelte-ignore state_referenced_locally -- one-time read at mount; the editor is remounted per item
  const editor = new ItemEditor<ChangeRequest>({
    project,
    initial,
    blank: () => blankChangeRequest(items),
    find: (view, loaded) => view.snapshot.changeRequests.items.find((item) => item.id === loaded.id),
    goneMessage: "That change request no longer exists",
    onclose,
    guard: host.guard,
  });
  const { draft, conflict, saving, dirty, isNew } = editor;

  let reviews = $derived($current?.snapshot.reviews.items ?? []);
  let workPackages = $derived($current?.snapshot.roadmap.workPackages ?? []);
  let blocks = $derived($current?.snapshot.architecture.blocks ?? []);
  let linkData = $derived({
    adrs: $current?.snapshot.adrs ?? [],
    requirements: $current?.snapshot.requirements ?? { items: [] },
    quality: $current?.snapshot.quality ?? { items: [], tradeoffs: [] },
  });
  let complete = $derived($draft.name.trim() !== "");

  const statuses = CHANGE_STATUSES.map((status) => ({ id: status.value, label: status.label }));
  const assessments = CHANGE_ASSESSMENTS.map((assessment) => ({ id: assessment.value, label: `${assessment.label}: ${assessment.detail}` }));
  // Everything that can be named, plus any id the request already holds, including one that has since gone.
  let reviewOptions = $derived([
    ...reviews.map((item) => ({ id: item.id, label: `${item.id} ${item.name}` })),
    ...$draft.reviewIds.filter((entry) => !reviews.some((item) => item.id === entry)).map((entry) => ({ id: entry, label: `${entry} (missing review)` })),
  ]);
  let packageOptions = $derived([
    ...workPackages.map((item) => ({ id: item.id, label: `${item.id} ${item.name}` })),
    ...$draft.workPackageIds.filter((entry) => !workPackages.some((item) => item.id === entry)).map((entry) => ({ id: entry, label: `${entry} (missing work package)` })),
  ]);
  let blockOptions = $derived([
    ...blocks.map((block) => ({ id: block.id, label: block.name })),
    ...$draft.blockIds.filter((entry) => !blocks.some((block) => block.id === entry)).map((entry) => ({ id: entry, label: `${entry} (missing block)` })),
  ]);

  onMount(() => {
    // svelte-ignore state_referenced_locally -- checked once at mount
    if (id && !initial) {
      new Notice("That change request no longer exists");
      editor.close();
      return;
    }
    editor.start();
  });
  onDestroy(() => editor.stop());

  async function save(): Promise<void> {
    const wasNew = get(isNew);
    const saved = await editor.save((store, value) => store.upsertChangeRequest(value, { isNew: wasNew }), "Change request saved");
    if (saved && wasNew) onsaved(saved.id);
  }

  function confirmDelete(): void {
    const target = get(editor.loaded);
    if (!target) return;
    new ConfirmModal(
      host.app,
      { title: "Delete this change request?", message: `${target.id} will be removed from change-requests.json.`, confirmText: "Delete" },
      () => void editor.remove((store, loaded) => store.deleteChangeRequest(loaded.id)),
    ).open();
  }
</script>

<div class="ac-module-header">
  <button class="clickable-icon" aria-label="All change requests" onclick={() => editor.leave()}>←</button>
  <h2>{$isNew ? "New change request" : $draft.id}</h2>
  <span class="ac-spacer"></span>
  <div class="ac-actions">
    <button class="mod-cta ac-save" disabled={!$dirty || $saving || !complete} onclick={save}>Save</button>
    {#if !$isNew}<button class="mod-warning ac-delete" onclick={confirmDelete}>Delete</button>{/if}
  </div>
</div>

{#if $conflict}
  <div class="ac-banner" role="alert">
    <span>This change request changed on disk while you were editing.</span>
    <button class="ac-reload" onclick={() => editor.reloadFromDisk()}>Reload (discard my edits)</button>
    <button class="ac-keep" onclick={() => editor.keepEditing()}>Keep editing</button>
  </div>
{/if}

<div class="ac-form">
  {#if isUnassessed($draft)}<div class="ac-callout ac-callout-orange">A request that has been assessed or decided should say how big the change is: choose an assessment.</div>{/if}
  <label class="ac-field">
    <FieldLabel label="Name" help="change.name" />
    <input name="name" type="text" placeholder="Add a second payment provider" class:ac-invalid={!$draft.name.trim()} aria-invalid={!$draft.name.trim()} bind:value={$draft.name} />
  </label>
  {#if !$draft.name.trim()}<div class="ac-hint ac-required">Change request name is required</div>{/if}
  <div class="ac-form-row">
    <ChoiceField label="Status" name="status" help="change.status" bind:value={$draft.status} options={statuses} />
    <ChoiceField label="Assessment" name="assessment" help="change.assessment" bind:value={$draft.assessment} options={assessments} />
  </div>
  <div class="ac-form-row">
    <label class="ac-field">
      <FieldLabel label="Source" help="change.source" />
      <input name="source" type="text" bind:value={$draft.source} />
    </label>
    <DateField label="Raised on" name="raisedOn" help="change.raisedOn" bind:value={$draft.raisedOn} />
  </div>
  <label class="ac-field">
    <FieldLabel label="Description" help="change.description" />
    <textarea name="description" bind:value={$draft.description}></textarea>
  </label>
  <label class="ac-field">
    <FieldLabel label="Impact" help="change.impact" />
    <textarea name="impact" bind:value={$draft.impact}></textarea>
  </label>
  <ToggleListField
    label="Prompted by reviews"
    help="change.reviews"
    options={reviewOptions}
    value={$draft.reviewIds}
    onchange={(ids) => ($draft.reviewIds = ids)}
    empty="There are no compliance reviews yet. Add them on the Compliance reviews tab."
  />
  <ToggleListField
    label="Work packages affected"
    help="change.workPackages"
    options={packageOptions}
    value={$draft.workPackageIds}
    onchange={(ids) => ($draft.workPackageIds = ids)}
    empty="There are no work packages yet. Add them on the Roadmap module."
  />
  <ToggleListField
    label="Building blocks affected"
    help="change.blocks"
    options={blockOptions}
    value={$draft.blockIds}
    onchange={(ids) => ($draft.blockIds = ids)}
    empty="There are no building blocks yet. Add them on the Architecture module."
  />
  <LinksField
    data={linkData}
    kinds={["decision", "requirement"]}
    value={$draft.links}
    onchange={(links) => ($draft.links = links)}
    label="Linked decisions and requirements"
    help="change.links"
    description="What it touches, and the decisions and requirements it produces"
  />
  <label class="ac-field">
    <FieldLabel label="Notes" help="change.notes" />
    <textarea name="notes" bind:value={$draft.notes}></textarea>
  </label>
</div>

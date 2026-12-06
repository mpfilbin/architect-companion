<script lang="ts">
  import { Notice } from "obsidian";
  import { onDestroy, onMount } from "svelte";
  import { get } from "svelte/store";
  import { REVIEW_OUTCOMES, REVIEW_STATUSES, blankReview, isUnjudged } from "../../domain/reviews";
  import type { ComplianceReview } from "../../domain/types";
  import ChoiceField from "../components/ChoiceField.svelte";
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
  const items = get(current)?.snapshot.reviews.items ?? [];
  // svelte-ignore state_referenced_locally -- one-time read at mount; the editor is remounted per item
  const initial = id ? items.find((item) => item.id === id) ?? null : null;
  // svelte-ignore state_referenced_locally -- one-time read at mount; the editor is remounted per item
  const editor = new ItemEditor<ComplianceReview>({
    project,
    initial,
    blank: () => blankReview(items),
    find: (view, loaded) => view.snapshot.reviews.items.find((item) => item.id === loaded.id),
    goneMessage: "That review no longer exists",
    onclose,
    guard: host.guard,
  });
  const { draft, conflict, saving, dirty, isNew } = editor;

  let workPackages = $derived($current?.snapshot.roadmap.workPackages ?? []);
  let blocks = $derived($current?.snapshot.architecture.blocks ?? []);
  let linkData = $derived({
    adrs: $current?.snapshot.adrs ?? [],
    requirements: $current?.snapshot.requirements ?? { items: [] },
    quality: $current?.snapshot.quality ?? { items: [], tradeoffs: [] },
  });
  let complete = $derived($draft.name.trim() !== "");
  let done = $derived($draft.status === "done");

  const statuses = REVIEW_STATUSES.map((status) => ({ id: status.value, label: status.label }));
  const outcomes = REVIEW_OUTCOMES.map((outcome) => ({ id: outcome.value, label: outcome.label }));
  // Everything that can be reviewed, plus any id the review already holds, including one that has since gone.
  let packageOptions = $derived([
    ...workPackages.map((item) => ({ id: item.id, label: `${item.id} ${item.name}` })),
    ...$draft.workPackageIds.filter((entry) => !workPackages.some((item) => item.id === entry)).map((entry) => ({ id: entry, label: `${entry} (missing work package)` })),
  ]);
  let blockOptions = $derived([
    ...blocks.map((block) => ({ id: block.id, label: block.name })),
    ...$draft.blockIds.filter((entry) => !blocks.some((block) => block.id === entry)).map((entry) => ({ id: entry, label: `${entry} (missing block)` })),
  ]);

  /** Opens the calendar as soon as the field is entered; the browser closes it again when the field is left. */
  function openPicker(event: FocusEvent): void {
    const input = event.currentTarget as HTMLInputElement;
    try {
      input.showPicker?.();
    } catch {
      // The browser only opens it for a click or a key press; Tab can still use the field by typing.
    }
  }

  onMount(() => {
    // svelte-ignore state_referenced_locally -- checked once at mount
    if (id && !initial) {
      new Notice("That review no longer exists");
      editor.close();
      return;
    }
    editor.start();
  });
  onDestroy(() => editor.stop());

  async function save(): Promise<void> {
    const wasNew = get(isNew);
    const saved = await editor.save((store, value) => store.upsertReview(value, { isNew: wasNew }), "Review saved");
    if (saved && wasNew) onsaved(saved.id);
  }

  function confirmDelete(): void {
    const target = get(editor.loaded);
    if (!target) return;
    new ConfirmModal(
      host.app,
      { title: "Delete this review?", message: `${target.id} will be removed from reviews.json.`, confirmText: "Delete" },
      () => void editor.remove((store, loaded) => store.deleteReview(loaded.id)),
    ).open();
  }
</script>

<div class="ac-module-header">
  <button class="clickable-icon" aria-label="All reviews" onclick={() => editor.leave()}>←</button>
  <h2>{$isNew ? "New compliance review" : $draft.id}</h2>
  <span class="ac-spacer"></span>
  <div class="ac-actions">
    <button class="mod-cta ac-save" disabled={!$dirty || $saving || !complete} onclick={save}>Save</button>
    {#if !$isNew}<button class="mod-warning ac-delete" onclick={confirmDelete}>Delete</button>{/if}
  </div>
</div>

{#if $conflict}
  <div class="ac-banner" role="alert">
    <span>This review changed on disk while you were editing.</span>
    <button class="ac-reload" onclick={() => editor.reloadFromDisk()}>Reload (discard my edits)</button>
    <button class="ac-keep" onclick={() => editor.keepEditing()}>Keep editing</button>
  </div>
{/if}

<div class="ac-form">
  {#if isUnjudged($draft)}<div class="ac-callout ac-callout-orange">A review that is done should say what it found: choose an outcome.</div>{/if}
  <label class="ac-field">
    <FieldLabel label="Name" help="review.name" />
    <input name="name" type="text" placeholder="Payments split, release 1" bind:value={$draft.name} />
  </label>
  {#if !$draft.name.trim()}<div class="ac-hint ac-required">Review name is required</div>{/if}
  <div class="ac-form-row">
    <ChoiceField label="Status" name="status" help="review.status" bind:value={$draft.status} options={statuses} />
    {#if done}<ChoiceField label="Outcome" name="outcome" help="review.outcome" bind:value={$draft.outcome} options={outcomes} />{/if}
  </div>
  <div class="ac-form-row">
    <label class="ac-field">
      <FieldLabel label="Date" help="review.date" />
      <input name="date" type="date" bind:value={$draft.date} onfocus={openPicker} />
    </label>
    <label class="ac-field">
      <FieldLabel label="Reviewer" help="review.reviewer" />
      <input name="reviewer" type="text" bind:value={$draft.reviewer} />
    </label>
  </div>
  <ToggleListField
    label="Work packages reviewed"
    help="review.workPackages"
    options={packageOptions}
    value={$draft.workPackageIds}
    onchange={(ids) => ($draft.workPackageIds = ids)}
    empty="There are no work packages yet. Add them on the Roadmap module."
  />
  <ToggleListField
    label="Building blocks reviewed"
    help="review.blocks"
    options={blockOptions}
    value={$draft.blockIds}
    onchange={(ids) => ($draft.blockIds = ids)}
    empty="There are no building blocks yet. Add them on the Architecture module."
  />
  <label class="ac-field">
    <FieldLabel label="Findings" help="review.findings" />
    <textarea name="findings" bind:value={$draft.findings}></textarea>
  </label>
  {#if $draft.outcome === "departure" || $draft.departure.trim()}
    <label class="ac-field">
      <FieldLabel label="Departure" help="review.departure" />
      <textarea name="departure" bind:value={$draft.departure}></textarea>
    </label>
  {/if}
  <LinksField
    data={linkData}
    kinds={["decision", "requirement"]}
    value={$draft.links}
    onchange={(links) => ($draft.links = links)}
    label="Linked decisions and requirements"
    help="review.links"
    description="What it was judged against, and the decision that records a departure"
  />
  <label class="ac-field">
    <FieldLabel label="Notes" help="review.notes" />
    <textarea name="notes" bind:value={$draft.notes}></textarea>
  </label>
</div>

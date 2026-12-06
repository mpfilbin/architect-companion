<script lang="ts">
  import { Notice } from "obsidian";
  import { onDestroy, onMount } from "svelte";
  import { get } from "svelte/store";
  import { stateLabel } from "../../domain/gaps";
  import { RATINGS, WORK_PACKAGE_STATUSES, blankWorkPackage, plannedTooEarly } from "../../domain/roadmap";
  import type { RoadmapDoc, WorkPackage } from "../../domain/types";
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
  const items = get(current)?.snapshot.roadmap.workPackages ?? [];
  // svelte-ignore state_referenced_locally -- one-time read at mount; the editor is remounted per item
  const initial = id ? items.find((item) => item.id === id) ?? null : null;
  // svelte-ignore state_referenced_locally -- one-time read at mount; the editor is remounted per item
  const editor = new ItemEditor<WorkPackage>({
    project,
    initial,
    blank: () => blankWorkPackage(items),
    find: (view, loaded) => view.snapshot.roadmap.workPackages.find((item) => item.id === loaded.id),
    goneMessage: "That work package no longer exists",
    onclose,
    guard: host.guard,
  });
  const { draft, conflict, saving, dirty, isNew } = editor;

  let roadmap = $derived<RoadmapDoc>($current?.snapshot.roadmap ?? { transitions: [], workPackages: [] });
  let blocks = $derived($current?.snapshot.architecture.blocks ?? []);
  let linkData = $derived({
    adrs: $current?.snapshot.adrs ?? [],
    requirements: $current?.snapshot.requirements ?? { items: [] },
    quality: $current?.snapshot.quality ?? { items: [], tradeoffs: [] },
  });
  let complete = $derived($draft.name.trim() !== "");

  const statuses = WORK_PACKAGE_STATUSES.map((status) => ({ id: status.value, label: status.label }));
  const ratings = RATINGS.map((rating) => ({ id: rating.value as string, label: rating.label }));
  let stages = $derived([
    { id: "", label: "Unscheduled" },
    ...roadmap.transitions.map((transition) => ({ id: transition.id, label: transition.name || transition.id })),
    ...($draft.transitionId && !roadmap.transitions.some((transition) => transition.id === $draft.transitionId)
      ? [{ id: $draft.transitionId, label: `${$draft.transitionId} (missing transition)` }]
      : []),
  ]);
  // The gaps, plus any block the package already holds, including one that has since gone.
  let blockOptions = $derived([
    ...blocks.filter((block) => block.state !== "retained" || $draft.blockIds.includes(block.id)).map((block) => ({
      id: block.id,
      label: block.name,
      detail: stateLabel(block.state),
    })),
    ...$draft.blockIds.filter((blockId) => !blocks.some((block) => block.id === blockId)).map((blockId) => ({ id: blockId, label: `${blockId} (missing block)` })),
  ]);
  let dependencyOptions = $derived([
    ...roadmap.workPackages.filter((item) => item.id !== $draft.id).map((item) => ({ id: item.id, label: `${item.id} ${item.name}` })),
    ...$draft.dependsOn
      .filter((dependency) => !roadmap.workPackages.some((item) => item.id === dependency))
      .map((dependency) => ({ id: dependency, label: `${dependency} (missing work package)` })),
  ]);
  let tooEarly = $derived(
    plannedTooEarly({
      ...roadmap,
      workPackages: roadmap.workPackages.some((item) => item.id === $draft.id)
        ? roadmap.workPackages.map((item) => (item.id === $draft.id ? $draft : item))
        : [...roadmap.workPackages, $draft],
    }).find((entry) => entry.item.id === $draft.id),
  );

  onMount(() => {
    // svelte-ignore state_referenced_locally -- checked once at mount
    if (id && !initial) {
      new Notice("That work package no longer exists");
      editor.close();
      return;
    }
    editor.start();
  });
  onDestroy(() => editor.stop());

  async function save(): Promise<void> {
    const wasNew = get(isNew);
    const saved = await editor.save((store, value) => store.upsertWorkPackage(value, { isNew: wasNew }), "Work package saved");
    if (saved && wasNew) onsaved(saved.id);
  }

  function confirmDelete(): void {
    const target = get(editor.loaded);
    if (!target) return;
    new ConfirmModal(
      host.app,
      { title: "Delete this work package?", message: `${target.id} will be removed from roadmap.json.`, confirmText: "Delete" },
      () => void editor.remove((store, loaded) => store.deleteWorkPackage(loaded.id)),
    ).open();
  }
</script>

<div class="ac-module-header">
  <button class="clickable-icon" aria-label="All work packages" onclick={() => editor.leave()}>←</button>
  <h2>{$isNew ? "New work package" : $draft.id}</h2>
  <span class="ac-spacer"></span>
  <div class="ac-actions">
    <button class="mod-cta ac-save" disabled={!$dirty || $saving || !complete} onclick={save}>Save</button>
    {#if !$isNew}<button class="mod-warning ac-delete" onclick={confirmDelete}>Delete</button>{/if}
  </div>
</div>

{#if $conflict}
  <div class="ac-banner" role="alert">
    <span>This work package changed on disk while you were editing.</span>
    <button class="ac-reload" onclick={() => editor.reloadFromDisk()}>Reload (discard my edits)</button>
    <button class="ac-keep" onclick={() => editor.keepEditing()}>Keep editing</button>
  </div>
{/if}

<div class="ac-form">
  {#if tooEarly}
    <div class="ac-callout ac-callout-orange">
      This is planned before {tooEarly.after.map((other) => other.name).join(", ")}, which it depends on.
    </div>
  {/if}
  <label class="ac-field">
    <FieldLabel label="Name" help="workPackage.name" />
    <input name="name" type="text" placeholder="Move orders to their own database" class:ac-invalid={!$draft.name.trim()} aria-invalid={!$draft.name.trim()} bind:value={$draft.name} />
  </label>
  {#if !$draft.name.trim()}<div class="ac-hint ac-required">Work package name is required</div>{/if}
  <div class="ac-form-row">
    <ChoiceField label="Status" name="status" help="workPackage.status" bind:value={$draft.status} options={statuses} />
    <ChoiceField label="Transition" name="transitionId" help="workPackage.transition" bind:value={$draft.transitionId} options={stages} />
  </div>
  <label class="ac-field">
    <FieldLabel label="Description" help="workPackage.description" />
    <textarea name="description" bind:value={$draft.description}></textarea>
  </label>
  <ToggleListField
    label="Building blocks"
    help="workPackage.blocks"
    options={blockOptions}
    value={$draft.blockIds}
    onchange={(ids) => ($draft.blockIds = ids)}
    empty="No gaps yet. Mark building blocks as changed, retired or new on the Architecture module first."
  />
  <ToggleListField
    label="Depends on"
    help="workPackage.dependsOn"
    options={dependencyOptions}
    value={$draft.dependsOn}
    onchange={(ids) => ($draft.dependsOn = ids)}
    empty="There are no other work packages."
  />
  <div class="ac-form-row">
    <ChoiceField label="Value" name="value" help="workPackage.value" bind:value={$draft.value} options={ratings} />
    <ChoiceField label="Effort" name="effort" help="workPackage.effort" bind:value={$draft.effort} options={ratings} />
    <ChoiceField label="Risk" name="risk" help="workPackage.risk" bind:value={$draft.risk} options={ratings} />
  </div>
  <label class="ac-field">
    <FieldLabel label="Owner" help="workPackage.owner" />
    <input name="owner" type="text" bind:value={$draft.owner} />
  </label>
  <LinksField
    data={linkData}
    kinds={["decision", "requirement"]}
    value={$draft.links}
    onchange={(links) => ($draft.links = links)}
    label="Linked decisions and requirements"
    help="workPackage.links"
    description="What shapes this work, and what it satisfies"
  />
  <label class="ac-field">
    <FieldLabel label="Notes" help="workPackage.notes" />
    <textarea name="notes" bind:value={$draft.notes}></textarea>
  </label>
</div>

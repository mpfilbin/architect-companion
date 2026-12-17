<script lang="ts">
  import { useWorkspace } from "../workspace";
  import { onDestroy, onMount } from "svelte";
  import { today } from "../../domain/adr";
  import { VISION_STATUSES, blankVision, hasVisionContent, visionNeedsApprover } from "../../domain/vision";
  import type { VisionDoc } from "../../domain/types";
  import ChoiceField from "../components/ChoiceField.svelte";
  import FieldLabel from "../components/FieldLabel.svelte";
  import ListField from "../components/ListField.svelte";
  import { ItemEditor } from "../components/item-editor";
  import type { ProjectState } from "../state";
  import VisionView from "./VisionView.svelte";
  import { get } from "svelte/store";

  let { project }: { project: ProjectState } = $props();
  const workspace = useWorkspace();

  // svelte-ignore state_referenced_locally -- the tab is remounted when the project changes
  const current = project.current;
  // svelte-ignore state_referenced_locally -- one-time read at mount
  const editor = new ItemEditor<VisionDoc>({
    project,
    initial: get(current)?.snapshot.vision ?? blankVision(),
    blank: blankVision,
    find: (view) => view.snapshot.vision,
    goneMessage: "The vision no longer exists",
    onclose: () => {},
    guard: workspace.guard,
  });
  const { draft, conflict, saving, dirty } = editor;
  let needsApprover = $derived(visionNeedsApprover($draft));

  // A vision that has been written opens to read; an empty one opens ready to write.
  let mode = $state<"view" | "edit">(hasVisionContent(get(editor.draft)) ? "view" : "edit");

  onMount(() => editor.start());
  onDestroy(() => editor.stop());

  /** Writes the changes, if any, and goes back to reading. A failed save stays in the form. */
  async function save(): Promise<void> {
    if (!get(dirty)) {
      mode = "view";
      return;
    }
    // Approving without saying when records today.
    const saved = await editor.save(
      (store, value) => store.saveVision(value.status === "approved" && !value.approvedOn ? { ...value, approvedOn: today() } : value),
      "Vision saved",
    );
    if (saved) mode = "view";
  }
</script>

<div class="ac-actions ac-vision-actions">
  {#if mode === "edit"}
    <button class="mod-cta ac-save" disabled={$saving || ($dirty && needsApprover)} onclick={save}>Save</button>
  {:else}
    <button class="ac-edit" onclick={() => (mode = "edit")}>Edit</button>
  {/if}
</div>

{#if $conflict}
  <div class="ac-banner" role="alert">
    <span>The vision changed on disk while you were editing.</span>
    <button class="ac-reload" onclick={() => editor.reloadFromDisk()}>Reload (discard my edits)</button>
    <button class="ac-keep" onclick={() => editor.keepEditing()}>Keep editing</button>
  </div>
{/if}

{#if mode === "view"}
  <VisionView doc={$draft} />
{:else}
  <div class="ac-form">
    <ChoiceField label="Status" name="status" help="vision.status" bind:value={$draft.status} options={VISION_STATUSES.map((s) => ({ id: s.value, label: s.label }))} />
    {#if $draft.status === "approved"}
      <div class="ac-form-row">
        <label class="ac-field">
          <FieldLabel label="Approved by" help="vision.approvedBy" />
          <input name="approvedBy" type="text" class:ac-invalid={needsApprover} aria-invalid={needsApprover} bind:value={$draft.approvedBy} />
        </label>
        <label class="ac-field">
          <FieldLabel label="Approved on" help="vision.approvedOn" />
          <input name="approvedOn" type="date" bind:value={$draft.approvedOn} />
        </label>
      </div>
    {/if}
    <label class="ac-field">
      <FieldLabel label="Vision" help="vision.vision" />
      <textarea name="vision" placeholder="What this architecture is meant to achieve" bind:value={$draft.vision}></textarea>
    </label>
    <ListField label="Drivers" name="drivers" noun="driver" help="vision.drivers" value={$draft.drivers} onchange={(entries) => ($draft.drivers = entries)} />
    <ListField label="Goals" name="goals" noun="goal" help="vision.goals" value={$draft.goals} onchange={(entries) => ($draft.goals = entries)} />
    <div class="ac-form-row ac-scope-row">
      <ListField label="In scope" name="inScope" noun="in-scope item" help="vision.inScope" value={$draft.inScope} onchange={(entries) => ($draft.inScope = entries)} />
      <ListField label="Out of scope" name="outOfScope" noun="out-of-scope item" help="vision.outOfScope" value={$draft.outOfScope} onchange={(entries) => ($draft.outOfScope = entries)} />
    </div>
  </div>
{/if}

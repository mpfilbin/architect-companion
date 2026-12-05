<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { today } from "../../domain/adr";
  import { VISION_STATUSES, blankVision } from "../../domain/vision";
  import type { VisionDoc } from "../../domain/types";
  import ChoiceField from "../components/ChoiceField.svelte";
  import FieldLabel from "../components/FieldLabel.svelte";
  import ListField from "../components/ListField.svelte";
  import { ItemEditor } from "../components/item-editor";
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  import { get } from "svelte/store";

  let { host, project }: { host: WorkspaceHost; project: ProjectState } = $props();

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
    guard: host.guard,
  });
  const { draft, conflict, saving, dirty } = editor;

  onMount(() => editor.start());
  onDestroy(() => editor.stop());

  function save(): void {
    // Approving without saying when records today.
    void editor.save(
      (store, value) => store.saveVision(value.status === "approved" && !value.approvedOn ? { ...value, approvedOn: today() } : value),
      "Vision saved",
    );
  }
</script>

<div class="ac-actions ac-vision-actions">
  <button class="mod-cta ac-save" disabled={!$dirty || $saving} onclick={save}>Save</button>
</div>

{#if $conflict}
  <div class="ac-banner" role="alert">
    <span>The vision changed on disk while you were editing.</span>
    <button class="ac-reload" onclick={() => editor.reloadFromDisk()}>Reload (discard my edits)</button>
    <button class="ac-keep" onclick={() => editor.keepEditing()}>Keep editing</button>
  </div>
{/if}

<div class="ac-form">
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
  <ChoiceField label="Status" name="status" help="vision.status" bind:value={$draft.status} options={VISION_STATUSES.map((s) => ({ id: s.value, label: s.label }))} />
  {#if $draft.status === "approved"}
    <div class="ac-form-row">
      <label class="ac-field">
        <FieldLabel label="Approved by" help="vision.approvedBy" />
        <input name="approvedBy" type="text" bind:value={$draft.approvedBy} />
      </label>
      <label class="ac-field">
        <FieldLabel label="Approved on" help="vision.approvedOn" />
        <input name="approvedOn" type="date" bind:value={$draft.approvedOn} />
      </label>
    </div>
  {/if}
</div>

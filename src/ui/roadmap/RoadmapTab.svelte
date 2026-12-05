<script lang="ts">
  import { styleById } from "../../domain/catalog";
  import { roadmapColumns, statusLabel, statusTone } from "../../domain/roadmap";
  import type { Transition, WorkPackage } from "../../domain/types";
  import type { WorkspaceHost } from "../host";
  import { ConfirmModal } from "../modals/ConfirmModal";
  import type { ProjectState } from "../state";
  import { editTransition } from "./transition-editor";

  let { host, project, onopen }: { host: WorkspaceHost; project: ProjectState; onopen: (id: string) => void } = $props();

  // svelte-ignore state_referenced_locally -- the tab is remounted when the project changes
  const current = project.current;
  let roadmap = $derived($current?.snapshot.roadmap ?? { transitions: [], workPackages: [] });
  let blocks = $derived($current?.snapshot.architecture.blocks ?? []);
  let architecture = $derived($current?.snapshot.architecture);
  let columns = $derived(roadmapColumns(roadmap));
  let staged = $derived(columns.filter((column) => column.transition));
  let unscheduled = $derived(columns.find((column) => !column.transition)?.packages ?? []);
  let today = $derived(styleById(architecture?.baselineStyleId ?? "")?.name ?? "Not recorded");
  let target = $derived(styleById(architecture?.primaryStyleId ?? "")?.name ?? "Not chosen");

  const blockNames = (item: WorkPackage): string =>
    item.blockIds.map((id) => blocks.find((block) => block.id === id)?.name ?? "(missing block)").join(", ");

  function move(transition: Transition, by: number): void {
    const index = roadmap.transitions.findIndex((entry) => entry.id === transition.id);
    void project.run((store) => store.moveTransition(transition.id, index + by));
  }

  function remove(transition: Transition): void {
    const count = roadmap.workPackages.filter((item) => item.transitionId === transition.id).length;
    const message = count
      ? `${transition.name} will be removed, and its ${count} ${count === 1 ? "work package" : "work packages"} will become unscheduled.`
      : `${transition.name} will be removed.`;
    new ConfirmModal(host.app, { title: "Remove this transition?", message, confirmText: "Remove" }, () => void project.run((store) => store.deleteTransition(transition.id))).open();
  }
</script>

{#snippet card(item: WorkPackage)}
  <button class="ac-wp-card" onclick={() => onopen(item.id)}>
    <span class="ac-wp-title"><strong>{item.name}</strong></span>
    <span class="ac-badge ac-badge-{statusTone(item.status)} ac-badge-plain ac-wp-status">{statusLabel(item.status)}</span>
    {#if item.blockIds.length}<span class="ac-muted ac-wp-blocks">{blockNames(item)}</span>{/if}
  </button>
{/snippet}

{#if roadmap.transitions.length === 0 && roadmap.workPackages.length === 0}
  <div class="ac-empty">
    <p><strong>Nothing planned yet</strong></p>
    <p>
      A work package is a piece of work that closes a gap, and a transition is a stage on the way from today to the target. Add
      work packages for the gaps on the Architecture module's Gap analysis tab, then group them into transitions.
    </p>
  </div>
{:else}
  <div class="ac-roadmap">
    <section class="ac-roadmap-end">
      <h3>Baseline</h3>
      <span class="ac-muted">{today}</span>
    </section>
    {#each staged as column, index (column.transition!.id)}
      {@const transition = column.transition!}
      <section class="ac-roadmap-column">
        <header>
          <h3>{transition.name}</h3>
          {#if transition.timing}<span class="ac-muted">{transition.timing}</span>{/if}
          <div class="ac-roadmap-tools">
            <button class="ac-edit-transition" aria-label="Edit {transition.name}" onclick={() => editTransition(host, project, transition)}>Edit</button>
            <button class="ac-move-earlier" aria-label="Move {transition.name} earlier" disabled={index === 0} onclick={() => move(transition, -1)}>←</button>
            <button class="ac-move-later" aria-label="Move {transition.name} later" disabled={index === staged.length - 1} onclick={() => move(transition, 1)}>→</button>
            <button class="ac-remove-transition" aria-label="Remove {transition.name}" onclick={() => remove(transition)}>Remove</button>
          </div>
        </header>
        {#if transition.description}<p class="ac-muted">{transition.description}</p>{/if}
        {#each column.packages as item (item.id)}{@render card(item)}{:else}<p class="ac-muted ac-roadmap-none">No work packages.</p>{/each}
      </section>
    {/each}
    <section class="ac-roadmap-end">
      <h3>Target</h3>
      <span class="ac-muted">{target}</span>
    </section>
  </div>
  <section class="ac-roadmap-unscheduled">
    <h3>Unscheduled</h3>
    {#each unscheduled as item (item.id)}{@render card(item)}{:else}<p class="ac-muted">Every work package belongs to a transition.</p>{/each}
  </section>
{/if}

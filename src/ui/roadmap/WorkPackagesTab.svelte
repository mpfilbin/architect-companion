<script lang="ts">
  import { uncoveredGaps, ratingLabel, statusLabel, statusTone, WORK_PACKAGE_STATUSES } from "../../domain/roadmap";
  import type { WorkPackageStatus } from "../../domain/types";
  import type { ProjectState } from "../state";

  let { project, onopen }: { project: ProjectState; onopen: (id: string) => void } = $props();

  // svelte-ignore state_referenced_locally -- the tab is remounted when the project changes
  const current = project.current;
  let roadmap = $derived($current?.snapshot.roadmap ?? { transitions: [], workPackages: [] });
  let blocks = $derived($current?.snapshot.architecture.blocks ?? []);
  let status = $state<WorkPackageStatus | "all">("all");
  let listed = $derived(roadmap.workPackages.filter((item) => status === "all" || item.status === status));
  let uncovered = $derived(uncoveredGaps(blocks, roadmap));
  let gaps = $derived(blocks.filter((block) => block.state !== "retained").length);

  const transitionName = (id: string): string =>
    id ? roadmap.transitions.find((transition) => transition.id === id)?.name ?? "(missing transition)" : "Unscheduled";
  const blockNames = (ids: string[]): string => ids.map((id) => blocks.find((block) => block.id === id)?.name ?? "(missing block)").join(", ");
</script>

{#if roadmap.workPackages.length === 0}
  <div class="ac-empty">
    <p><strong>No work packages yet</strong></p>
    <p>Add a work package for each piece of work that closes a gap, then place it in a transition on the Roadmap tab.</p>
  </div>
  {#if gaps > 0}<p class="ac-muted ac-coverage">{uncovered.length} of {gaps} {gaps === 1 ? "gap has" : "gaps have"} no work package.</p>{/if}
{:else}
  <div class="ac-project-row">
    {#if gaps > 0}
      <span class="ac-muted ac-coverage">
        {uncovered.length === 0 ? "Every gap has a work package." : `${uncovered.length} of ${gaps} ${gaps === 1 ? "gap has" : "gaps have"} no work package.`}
      </span>
    {/if}
    <span class="ac-spacer"></span>
    <label class="ac-inline-field">
      <span class="ac-muted">Status</span>
      <select class="dropdown" name="statusFilter" bind:value={status}>
        <option value="all">All</option>
        {#each WORK_PACKAGE_STATUSES as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
      </select>
    </label>
  </div>
  {#if listed.length === 0}
    <div class="ac-empty"><p><strong>No work packages here</strong></p><p>None of them have that status.</p></div>
  {:else}
    <table class="ac-table">
      <thead><tr><th>ID</th><th>Work package</th><th>Status</th><th>Transition</th><th>Blocks</th><th>Value</th><th>Effort</th><th>Risk</th></tr></thead>
      <tbody>
        {#each listed as item, index (`${index}-${item.id}`)}
          <tr onclick={() => onopen(item.id)}>
            <td class="ac-adr-id">{item.id}</td>
            <td><button class="ac-link">{item.name}</button>{#if item.owner}<div class="ac-muted">{item.owner}</div>{/if}</td>
            <td><span class="ac-badge ac-badge-{statusTone(item.status)} ac-badge-plain">{statusLabel(item.status)}</span></td>
            <td>{transitionName(item.transitionId)}</td>
            <td>{blockNames(item.blockIds)}</td>
            <td>{ratingLabel(item.value)}</td>
            <td>{ratingLabel(item.effort)}</td>
            <td>{ratingLabel(item.risk)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
{/if}

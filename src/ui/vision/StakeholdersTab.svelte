<script lang="ts">
  import { LEVELS, matchesGrid, sortedStakeholders, type GridFilter } from "../../domain/stakeholders";
  import type { Level } from "../../domain/types";
  import type { ProjectState } from "../state";
  import StakeholderGrid from "./StakeholderGrid.svelte";

  let { project, onopen }: { project: ProjectState; onopen: (id: string) => void } = $props();

  // svelte-ignore state_referenced_locally -- the tab is remounted when the project changes
  const current = project.current;
  let filter = $state<GridFilter | null>(null);
  let items = $derived($current?.snapshot.stakeholders.items ?? []);
  let listed = $derived(sortedStakeholders(items).filter((item) => !filter || matchesGrid(item, filter)));

  const label = (level: Level) => LEVELS.find((entry) => entry.value === level)?.label ?? level;

  /** Picking the cell already chosen shows everyone again. */
  function pick(influence: Level, interest: Level): void {
    filter = filter?.influence === influence && filter.interest === interest ? null : { influence, interest };
  }
</script>

{#if items.length === 0}
  <div class="ac-empty">
    <p><strong>No stakeholders yet</strong></p>
    <p>List the people and groups with a stake in the architecture, what each cares about, and how much influence and interest they have.</p>
  </div>
{:else}
  <StakeholderGrid {items} {filter} onpick={pick} />
  {#if filter}
    <div class="ac-project-row">
      <span class="ac-muted">Showing stakeholders with {label(filter.influence)} influence and {label(filter.interest)} interest.</span>
      <button class="ac-clear-filter" onclick={() => (filter = null)}>Clear</button>
    </div>
  {/if}
  {#if listed.length === 0}
    <div class="ac-empty"><p><strong>No stakeholders match</strong></p><p>Nobody has that influence and interest now. Clear the filter to see everyone.</p></div>
  {/if}
  <table class="ac-table">
    <thead><tr><th>ID</th><th>Stakeholder</th><th>Influence</th><th>Interest</th></tr></thead>
    <tbody>
      {#each listed as item, index (`${index}-${item.id}`)}
        <tr onclick={() => onopen(item.id)}>
          <td class="ac-adr-id">{item.id}</td>
          <td><button class="ac-link">{item.name}</button>{#if item.role}<div class="ac-muted">{item.role}</div>{/if}</td>
          <td>{label(item.influence)}</td>
          <td>{label(item.interest)}</td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

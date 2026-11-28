<script lang="ts">
  import { ADR_STATUSES } from "../../domain/adr";
  import type { Adr } from "../../domain/types";
  import StatusBadge from "../components/StatusBadge.svelte";
  import { filterAdrs, type StatusFilter } from "./filter";

  let { adrs, onopen, onnew }: { adrs: Adr[]; onopen: (fileName: string) => void; onnew: () => void } = $props();

  let status = $state<StatusFilter>("all");
  let query = $state("");
  let visible = $derived(filterAdrs(adrs, status, query));
</script>

<div class="ac-module-header">
  <h2>Decisions</h2>
  <span class="ac-muted">{adrs.length} records</span>
  <span class="ac-spacer"></span>
  <button class="mod-cta" onclick={onnew}>New decision</button>
</div>

<div class="ac-toolbar">
  <select class="dropdown" aria-label="Status" bind:value={status}>
    <option value="all">All</option>
    {#each ADR_STATUSES as option (option)}
      <option value={option}>{option.charAt(0).toUpperCase() + option.slice(1)}</option>
    {/each}
  </select>
  <input type="search" placeholder="Search decisions" aria-label="Search decisions" bind:value={query} />
</div>

{#if visible.length === 0}
  <p class="ac-empty">{adrs.length ? "No decisions match." : "No decisions yet."}</p>
{:else}
  <ul class="ac-list">
    {#each visible as adr (adr.fileName)}
      <li>
        <button class="ac-list-row" onclick={() => onopen(adr.fileName)}>
          <span class="ac-adr-id">{adr.id}</span>
          <span>{adr.title}</span>
          <StatusBadge status={adr.status} />
          <span class="ac-muted">{adr.date}</span>
        </button>
      </li>
    {/each}
  </ul>
{/if}

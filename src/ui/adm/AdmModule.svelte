<script lang="ts">
  import { ADM_GUIDE } from "../../domain/adm";
  import { admRows, blocksWithoutDomain } from "../../domain/adm-view";
  import AdmCycle from "../components/AdmCycle.svelte";
  import type { ModuleId } from "../host";
  import type { ProjectState } from "../state";

  let { project, onnavigate }: { project: ProjectState; onnavigate: (module: ModuleId, item: null, tab: string | null) => void } = $props();

  // svelte-ignore state_referenced_locally -- the module is remounted when the project changes
  const current = project.current;
  let rows = $derived($current ? admRows($current.snapshot) : []);
  let undomained = $derived($current ? blocksWithoutDomain($current.snapshot) : 0);
  const purpose = (id: string): string => ADM_GUIDE.find((guide) => guide.id === id)?.purpose ?? "";
</script>

<div class="ac-module-header">
  <h2>ADM</h2>
  <span class="ac-muted">Where the project stands against the TOGAF cycle</span>
</div>

<AdmCycle />

<ul class="ac-adm-rows">
  {#each rows as row (row.id)}
    <li class="ac-adm-row" class:is-uncovered={!row.covered} data-phase={row.id}>
      <div class="ac-adm-row-text">
        <strong>{row.label}</strong>
        <span class="ac-adm-line" class:ac-muted={!row.covered}>{row.line}</span>
        <span class="ac-hint">{purpose(row.id)}</span>
      </div>
      <div class="ac-adm-row-actions">
        {#if row.openRisks > 0}
          <button class="ac-adm-risks" onclick={() => onnavigate("risks", null, null)}>
            {row.openRisks} open {row.openRisks === 1 ? "risk" : "risks"}
          </button>
        {/if}
        {#if row.target}
          {@const target = row.target}
          <button class="ac-adm-open" aria-label="Open {row.label}" onclick={() => onnavigate(target.module, null, target.tab)}>Open</button>
        {/if}
      </div>
    </li>
  {/each}
</ul>
{#if undomained > 0}
  <p class="ac-hint ac-adm-note">
    {undomained} {undomained === 1 ? "building block has" : "building blocks have"} no domain, so {undomained === 1 ? "it is" : "they are"} in neither C nor D. Set a domain in the block's dialog.
  </p>
{/if}

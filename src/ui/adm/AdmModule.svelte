<script lang="ts">
  import { ADM_GUIDE, ADM_PHASES } from "../../domain/adm";
  import { admRows, blocksWithoutDomain } from "../../domain/adm-view";
  import AdmCycle from "../components/AdmCycle.svelte";
  import type { ModuleId } from "../routes";
  import type { ProjectState } from "../state";

  let { project, onnavigate }: { project: ProjectState; onnavigate: (module: ModuleId, item: null, tab: string | null) => void } = $props();

  // svelte-ignore state_referenced_locally -- the module is remounted when the project changes
  const current = project.current;
  let rows = $derived($current ? admRows($current.snapshot) : []);
  let undomained = $derived($current ? blocksWithoutDomain($current.snapshot) : 0);
  const purpose = (id: string): string => ADM_GUIDE.find((guide) => guide.id === id)?.purpose ?? "";

  // The phase chosen in the diagram. Choosing it again puts it away.
  let selected = $state<string | null>(null);
  const choose = (id: string): void => void (selected = selected === id ? null : id);
  let phase = $derived(ADM_PHASES.find((item) => item.id === selected) ?? null);
  let guide = $derived(ADM_GUIDE.find((item) => item.id === selected) ?? null);
  let chosen = $derived(rows.find((row) => row.id === selected) ?? null);
</script>

<div class="ac-module-header">
  <h2>ADM</h2>
  <span class="ac-muted">Where the project stands against the TOGAF cycle</span>
</div>

<div class="ac-adm-overview">
  <AdmCycle {selected} onselect={choose} />
  <!-- Only the choice is announced; reading the whole panel out again on each selection would be noise. -->
  <div class="ac-visually-hidden" aria-live="polite">{phase ? `${phase.label} selected` : ""}</div>
  <section class="ac-adm-detail" aria-label="Phase details">
    {#if phase && guide}
      <div class="ac-adm-detail-head">
        <h3>{phase.label}</h3>
        <button class="ac-adm-detail-close" onclick={() => (selected = null)}>Close</button>
      </div>
      <p class="ac-muted ac-adm-detail-summary">{phase.detail}</p>
      <h4>What it is for</h4>
      <p>{guide.purpose}</p>
      <h4>Key activities</h4>
      <ul class="ac-adm-activities">
        {#each guide.activities as activity (activity)}
          <li>{activity}</li>
        {/each}
      </ul>
      <h4>What it produces</h4>
      <p>{guide.outputs}</p>
      {#if chosen}
        <h4>In this project</h4>
        <p class="ac-adm-detail-line" class:ac-muted={!chosen.covered}>{chosen.line}</p>
        <div class="ac-adm-row-actions">
          {#if chosen.openRisks > 0}
            <button class="ac-adm-detail-risks" onclick={() => onnavigate("risks", null, null)}>
              {chosen.openRisks} open {chosen.openRisks === 1 ? "risk" : "risks"}
            </button>
          {/if}
          {#if chosen.target}
            {@const target = chosen.target}
            <button class="ac-adm-detail-open" aria-label="Open {chosen.label}" onclick={() => onnavigate(target.module, null, target.tab)}>Open</button>
          {/if}
        </div>
      {/if}
    {:else}
      <p class="ac-hint">Select a phase in the diagram to see what it is for and what is done in it.</p>
    {/if}
  </section>
</div>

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
    {undomained} {undomained === 1 ? "building block has" : "building blocks have"} no domain, so {undomained === 1 ? "it is" : "they are"} in none of B, C or D. Set a domain in the block's dialog.
  </p>
{/if}

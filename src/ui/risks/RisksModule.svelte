<script lang="ts">
  import { matchesCell, riskSubtitle, type CellFilter } from "../../domain/risk-rules";
  import { ADM_PHASES } from "../../domain/adm";
  import { EFFECTS, FREQUENCIES, RISK_STATUSES, classificationMeta, isOpen, labelOf, residualClass, sortedRisks } from "../../domain/risks";
  import Tabs from "../components/Tabs.svelte";
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  import HeatMap from "./HeatMap.svelte";
  import ImpactBadge from "./ImpactBadge.svelte";
  import ProcessTab from "./ProcessTab.svelte";
  import RiskEditor from "./RiskEditor.svelte";

  let {
    host,
    project,
    item,
    tab,
    onroute,
    initialFilter = null,
  }: {
    host: WorkspaceHost;
    project: ProjectState;
    item: string | null;
    tab: string | null;
    onroute: (item: string | null, tab: string | null) => void;
    initialFilter?: CellFilter | null;
  } = $props();

  const TABS = [
    { id: "register", label: "Register" },
    { id: "heatmap", label: "Heat map" },
    { id: "process", label: "Process" },
  ];

  // svelte-ignore state_referenced_locally -- the component is remounted when the project changes
  const current = project.current;
  // svelte-ignore state_referenced_locally -- seed for the session-only filter
  let filter = $state<CellFilter | null>(initialFilter);
  let active = $derived(tab && TABS.some((t) => t.id === tab) ? tab : "register");
  let items = $derived($current?.snapshot.risks.items ?? []);
  let open = $derived(items.filter(isOpen));
  let unacceptable = $derived(open.filter((risk) => residualClass(risk) === "unacceptable"));
  let listed = $derived(sortedRisks(items).filter((risk) => !filter || matchesCell(risk, filter)));

  function pick(stage: "initial" | "residual", effect: CellFilter["effect"], frequency: CellFilter["frequency"]): void {
    filter = { stage, effect, frequency };
    onroute(null, "register");
  }
</script>

{#if item !== null}
  {#key item}
    <RiskEditor {host} {project} id={item} onclose={() => onroute(null, active)} onsaved={(id) => onroute(id, active)} />
  {/key}
{:else}
  <div class="ac-module-header">
    <h2>Risks</h2>
    <span class="ac-muted">{riskSubtitle(items)}</span>
    <span class="ac-spacer"></span>
    <button class="mod-cta ac-add" onclick={() => onroute("", active)}>Add</button>
  </div>
  {#if unacceptable.length > 0}
    <div class="ac-callout ac-callout-red">
      {unacceptable.length === 1
        ? "1 open risk still has an unacceptable residual impact."
        : `${unacceptable.length} open risks still have an unacceptable residual impact.`}{" "}Each needs a further mitigation, or an explicit decision to proceed.
    </div>
  {/if}
  <Tabs tabs={TABS} {active} onselect={(id) => onroute(null, id)}>

  {#if active === "register"}
    {#if filter}
      <div class="ac-project-row">
        <span class="ac-muted">Showing {filter.stage} risks rated {labelOf(EFFECTS, filter.effect)} × {labelOf(FREQUENCIES, filter.frequency)}.</span>
        <button class="ac-clear-filter" onclick={() => (filter = null)}>Clear</button>
      </div>
    {/if}
    {#if items.length === 0}
      <div class="ac-empty">
        <p><strong>No architecture risks yet</strong></p>
        <p>Name a risk, rate its effect and frequency, then record what remains after mitigation.</p>
      </div>
    {:else if listed.length === 0}
      <div class="ac-empty"><p><strong>No risks in this cell</strong></p><p>Nothing open matches that effect and frequency.</p></div>
    {:else}
      <table class="ac-table">
        <thead><tr><th>ID</th><th>Risk</th><th>Phase</th><th>Initial</th><th>Residual</th><th>Class</th><th>Status</th></tr></thead>
        <tbody>
          {#each listed as risk, index (`${index}-${risk.id}`)}
            {@const cls = classificationMeta(residualClass(risk))}
            <tr onclick={() => onroute(risk.id, active)}>
              <td class="ac-adr-id">{risk.id}</td>
              <!-- A button, so the register can be opened from the keyboard; its click reaches the row's handler. -->
              <td><button class="ac-link">{risk.name || "Untitled"}</button></td>
              <td>{labelOf(ADM_PHASES, risk.admPhase)}</td>
              <td><ImpactBadge effect={risk.initialEffect} frequency={risk.initialFrequency} /></td>
              <td><ImpactBadge effect={risk.residualEffect} frequency={risk.residualFrequency} /></td>
              <td><span class="ac-badge ac-badge-{cls.color}">{cls.label}</span></td>
              <td>{labelOf(RISK_STATUSES, risk.status)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {:else if active === "heatmap"}
    <div class="ac-heatmaps">
      <HeatMap title="Initial" stage="initial" items={open} onpick={(effect, frequency) => pick("initial", effect, frequency)} />
      <HeatMap title="Residual" stage="residual" items={open} onpick={(effect, frequency) => pick("residual", effect, frequency)} />
    </div>
  {:else}
    <ProcessTab />
  {/if}
  </Tabs>
{/if}

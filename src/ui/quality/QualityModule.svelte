<script lang="ts">
  import { tradeoffKey, withTradeoffCollapsed } from "../../settings";
  import { availableCharacteristics, drivingCount, newQualityItem, relevantTensions } from "../../domain/quality";
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  import Tabs from "../components/Tabs.svelte";
  import { AddCharacteristicModal } from "./AddCharacteristicModal";
  import QualityEditor from "./QualityEditor.svelte";
  import TradeoffCard from "./TradeoffCard.svelte";

  let {
    host,
    project,
    item,
    tab,
    onroute,
    onopenadr,
  }: {
    host: WorkspaceHost;
    project: ProjectState;
    item: string | null;
    tab: string | null;
    onroute: (item: string | null, tab: string | null) => void;
    onopenadr: (fileName: string) => void;
  } = $props();

  const TABS = [
    { id: "attributes", label: "Attributes" },
    { id: "tradeoffs", label: "Trade-offs" },
  ];

  // svelte-ignore state_referenced_locally -- the component is remounted when the project changes
  const current = project.current;
  let active = $derived(tab && TABS.some((t) => t.id === tab) ? tab : "attributes");
  let doc = $derived($current?.snapshot.quality ?? { items: [], tradeoffs: [] });
  let driving = $derived(drivingCount(doc.items));
  let available = $derived(availableCharacteristics(doc.items));
  let tensions = $derived(relevantTensions(doc.items));
  let adrs = $derived($current?.snapshot.adrs ?? []);

  // Seeded from the saved list; the settings object is not reactive, so the open state is tracked here too.
  // svelte-ignore state_referenced_locally -- the component is remounted when the project changes
  let collapsed = $state([...host.plugin.settings.collapsedTradeoffs]);

  function setOpen(key: string, open: boolean): void {
    const next = withTradeoffCollapsed(collapsed, key, !open);
    if (next === collapsed) return;
    collapsed = next;
    host.plugin.settings.collapsedTradeoffs = next;
    void host.plugin.saveSettings();
  }

  export function openAdd(): void {
    new AddCharacteristicModal(host.app, available, (catalogId) => {
      void project.run((store) => store.upsertQualityItem(newQualityItem(catalogId, crypto.randomUUID())));
    }).open();
  }
</script>

{#if item}
  {#key item}
    <QualityEditor {host} {project} id={item} onclose={() => onroute(null, tab)} />
  {/key}
{:else}
  <div class="ac-module-header">
    <h2>Quality attributes</h2>
    <span class="ac-muted">{driving ? `${driving} driving` : "Choose up to three drivers"}</span>
    <span class="ac-spacer"></span>
    <button class="mod-cta ac-add" disabled={available.length === 0} onclick={openAdd}>Add characteristic</button>
  </div>
  <Tabs tabs={TABS} {active} onselect={(id) => onroute(null, id)} />
  {#if active === "attributes"}
    {#if driving > 3}
      <div class="ac-callout ac-callout-orange">
        {driving} characteristics are marked driving. An architecture can only optimize a few. Keep the top three.
      </div>
    {/if}
    {#if doc.items.length === 0}
      <div class="ac-empty">
        <p><strong>No characteristics yet</strong></p>
        <p>Add the qualities this system must exhibit, then mark the few that should drive the style.</p>
      </div>
    {:else}
      <ul class="ac-list">
        {#each doc.items as entry, index (`${index}-${entry.id}`)}
          <li>
            <button class="ac-list-row ac-quality-row" onclick={() => onroute(entry.id, tab)}>
              <span class="ac-quality-name">{entry.name}</span>
              <span class="ac-muted ac-quality-measure">{entry.scenario.measure}</span>
              <span class="ac-quality-badges">
                <span class="ac-badge ac-quality-category">{entry.category}</span>
                <span class="ac-badge ac-quality-priority">{entry.priority}</span>
                <span class="ac-quality-driving">
                  {#if entry.driving}<span class="ac-badge ac-badge-blue">Driving</span>{/if}
                </span>
              </span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  {:else}
    <p class="ac-muted">Tensions appear when a related characteristic is in this project. Record how you will lean, and link the decision.</p>
    {#if tensions.length === 0}
      <p class="ac-empty">Add characteristics to see known tensions.</p>
    {:else}
      {#each tensions as entry (`${entry.tension.leftId}-${entry.tension.rightId}`)}
        {@const key = tradeoffKey(project.store.root, entry.tension.leftId, entry.tension.rightId)}
        <TradeoffCard
          open={!collapsed.includes(key)}
          ontoggle={(open) => setOpen(key, open)}
          {project}
          tension={entry.tension}
          bothPresent={entry.bothPresent}
          note={doc.tradeoffs.find((t) => t.leftId === entry.tension.leftId && t.rightId === entry.tension.rightId)}
          {adrs}
          {onopenadr}
        />
      {/each}
    {/if}
  {/if}
{/if}

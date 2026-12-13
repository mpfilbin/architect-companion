<script lang="ts">
  import { tick } from "svelte";
  import { tradeoffKey, withTradeoffCollapsed } from "../../settings";
  import { availableCharacteristics, drivingCount, indexAfterDrop, newQualityItem, relevantTensions } from "../../domain/quality";
  import { errorText } from "../../domain/errors";
  import type { WorkspaceHost } from "../host";
  import { useDialogs, useNotifier, useSettings } from "../ports";
  import type { ProjectState } from "../state";
  import Tabs from "../components/Tabs.svelte";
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

  const notifier = useNotifier();
  const dialogs = useDialogs();
  const settings = useSettings();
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
  let collapsed = $state([...settings.settings.collapsedTradeoffs]);

  function setOpen(key: string, open: boolean): void {
    const next = withTradeoffCollapsed(collapsed, key, !open);
    if (next === collapsed) return;
    collapsed = next;
    settings.settings.collapsedTradeoffs = next;
    settings.saveSettings().catch((error) => notifier.notify(`Could not save the setting: ${errorText(error)}`));
  }

  // Ranking: the list order is the rank. A row is dragged by the row itself or moved with Alt+Up / Alt+Down on its handle.
  let listEl: HTMLUListElement | undefined = $state();
  let dragId: string | null = $state(null);
  /** The gap a drop would land in (0 is above the first row), or null when dropping here would change nothing. */
  let dropSlot: number | null = $state(null);
  let announcement = $state("");
  let moving = false;

  async function move(id: string, to: number, refocus = false): Promise<void> {
    const from = doc.items.findIndex((entry) => entry.id === id);
    if (moving || from === -1 || to < 0 || to >= doc.items.length || to === from) return;
    moving = true;
    try {
      const result = await project.run((store) => store.moveQualityItem(id, to));
      if (!result.ok) return;
      announcement = `${doc.items[to]?.name ?? "Characteristic"} moved to rank ${to + 1} of ${doc.items.length}`;
      if (refocus) {
        await tick();
        [...(listEl?.querySelectorAll<HTMLElement>("[data-handle]") ?? [])].find((el) => el.dataset.handle === id)?.focus();
      }
    } finally {
      moving = false;
    }
  }

  function startDrag(event: DragEvent, id: string): void {
    dragId = id;
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", id);
    }
  }

  function dragOver(event: DragEvent, index: number): void {
    if (dragId === null) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const slot = index + (event.clientY > rect.top + rect.height / 2 ? 1 : 0);
    const from = doc.items.findIndex((entry) => entry.id === dragId);
    dropSlot = indexAfterDrop(from, slot) === from ? null : slot;
  }

  function drop(event: DragEvent): void {
    if (dragId === null) return;
    event.preventDefault();
    const id = dragId;
    const slot = dropSlot;
    endDrag();
    if (slot === null) return;
    void move(id, indexAfterDrop(doc.items.findIndex((entry) => entry.id === id), slot));
  }

  function endDrag(): void {
    dragId = null;
    dropSlot = null;
  }

  function handleKey(event: KeyboardEvent, id: string, index: number): void {
    if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
    event.preventDefault();
    void move(id, index + (event.key === "ArrowDown" ? 1 : -1), true);
  }

  export async function openAdd(): Promise<void> {
    const catalogId = await dialogs.pickCharacteristic(available);
    if (catalogId) void project.run((store) => store.upsertQualityItem(newQualityItem(catalogId, crypto.randomUUID())));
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
  <Tabs tabs={TABS} {active} onselect={(id) => onroute(null, id)}>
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
      <ul class="ac-list" bind:this={listEl}>
        {#each doc.items as entry, index (`${index}-${entry.id}`)}
          <!-- svelte-ignore a11y_no_noninteractive_element_interactions -- the drag target; the handle button is the keyboard route -->
          <li
            class="ac-quality-item"
            class:is-dragging={dragId === entry.id}
            class:ac-drop-before={dropSlot === index}
            class:ac-drop-end={dropSlot === doc.items.length && index === doc.items.length - 1}
            draggable="true"
            ondragstart={(event) => startDrag(event, entry.id)}
            ondragover={(event) => dragOver(event, index)}
            ondrop={drop}
            ondragend={endDrag}
          >
            <button
              class="ac-drag-handle"
              data-handle={entry.id}
              aria-label="Reorder {entry.name}, rank {index + 1} of {doc.items.length}"
              title="Drag to reorder, or press Alt+Up or Alt+Down"
              onkeydown={(event) => handleKey(event, entry.id, index)}
            >⋮⋮</button>
            <button class="ac-list-row ac-quality-row" onclick={() => onroute(entry.id, tab)}>
              <span class="ac-muted ac-quality-rank">{index + 1}</span>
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
      <div class="ac-visually-hidden" aria-live="polite">{announcement}</div>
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
  </Tabs>
{/if}

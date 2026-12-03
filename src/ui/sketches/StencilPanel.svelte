<script lang="ts">
  import { Notice, type App } from "obsidian";
  import { onDestroy, onMount } from "svelte";
  import { errorText } from "../../domain/errors";
  import { searchGroups, type StencilGroup, type StencilItem } from "../../domain/stencils";
  import type { StencilStore } from "../../storage/StencilStore";
  import Icon from "../components/Icon.svelte";
  import { confirmAction } from "../modals/ConfirmModal";
  import { placeStencil, STENCIL_DRAG_TYPE, thumbnailUrl } from "./place-stencil";
  import type { SketchIsland } from "./react/mountSketch";
  import { StencilNameModal } from "./StencilNameModal";

  let { app, store, island, hasSelection }: { app: App; store: StencilStore; island: SketchIsland | null; hasSelection: boolean } = $props();

  /** A group with more stencils than this starts collapsed. */
  const BIG_GROUP = 100;
  const REFRESH_DELAY = 250;

  let groups = $state<StencilGroup[] | null>(null);
  let query = $state("");
  let overrides = $state<Record<string, boolean>>({});
  let ticket = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let unsubscribe: (() => void) | null = null;

  let searching = $derived(query.trim() !== "");
  let visible = $derived(searchGroups(groups ?? [], query));

  const isOpen = (group: StencilGroup): boolean => searching || (overrides[group.name] ?? group.items.length <= BIG_GROUP);

  async function refresh(): Promise<void> {
    const mine = ++ticket;
    try {
      const next = await store.groups();
      if (mine === ticket) groups = next;
    } catch (error) {
      if (mine !== ticket) return;
      groups = [];
      new Notice(errorText(error));
    }
  }

  /** Runs a store change, then reloads. Shows the store's message and returns false when it refuses. */
  async function run(change: () => Promise<void>): Promise<boolean> {
    try {
      await change();
      await refresh();
      return true;
    } catch (error) {
      new Notice(errorText(error));
      return false;
    }
  }

  function toggle(group: StencilGroup): void {
    overrides = { ...overrides, [group.name]: !isOpen(group) };
  }

  function place(item: StencilItem): void {
    placeStencil(island, item);
  }

  function dragStart(event: DragEvent, group: StencilGroup, item: StencilItem): void {
    if (!event.dataTransfer) return;
    event.dataTransfer.setData(STENCIL_DRAG_TYPE, JSON.stringify({ group: group.name, id: item.id }));
    event.dataTransfer.effectAllowed = "copy";
  }

  function renameItem(group: StencilGroup, item: StencilItem): void {
    new StencilNameModal(app, {
      title: "Rename stencil",
      label: "Name",
      value: item.name,
      submitText: "Rename",
      onsubmit: (name) => run(() => store.renameItem(group.name, item.id, name)),
    }).open();
  }

  function renameGroup(group: StencilGroup): void {
    new StencilNameModal(app, {
      title: "Rename group",
      label: "Name",
      value: group.name,
      submitText: "Rename",
      onsubmit: (name) => run(() => store.renameGroup(group.name, name)),
    }).open();
  }

  async function deleteGroup(group: StencilGroup): Promise<void> {
    const count = group.items.length;
    const confirmed = await confirmAction(app, {
      title: "Delete this group?",
      message: `“${group.name}” and its ${count} ${count === 1 ? "stencil" : "stencils"} will be deleted.`,
      confirmText: "Delete",
    });
    if (confirmed) await run(() => store.deleteGroup(group.name));
  }

  onMount(() => {
    void refresh();
    unsubscribe = store.onChange(() => {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => void refresh(), REFRESH_DELAY);
    });
  });

  onDestroy(() => {
    unsubscribe?.();
    if (timer !== null) clearTimeout(timer);
    ticket += 1;
  });
</script>

<aside class="ac-stencil-panel" aria-label="Stencils" data-has-selection={hasSelection}>
  <input class="ac-stencil-search" type="search" placeholder="Search stencils" aria-label="Search stencils" bind:value={query} />
  <div class="ac-stencil-groups">
    {#if groups === null}
      <p class="ac-muted">Loading…</p>
    {:else if groups.length === 0}
      <p class="ac-empty ac-stencil-empty">No stencils yet. Import an Excalidraw library, add SVG files, or save a selection from a sketch.</p>
    {:else if visible.length === 0}
      <p class="ac-empty ac-stencil-empty">No stencils match “{query.trim()}”.</p>
    {:else}
      {#each visible as group (group.name)}
        {@const open = isOpen(group)}
        <section class="ac-stencil-group">
          <div class="ac-stencil-group-header">
            <button class="ac-stencil-group-title" aria-expanded={open} onclick={() => toggle(group)}>
              <span class="ac-stencil-caret">{open ? "▾" : "▸"}</span>
              <span class="ac-stencil-group-name">{group.name}</span>
              <span class="ac-muted">{group.items.length}</span>
            </button>
            <button class="clickable-icon ac-stencil-action" aria-label="Rename group {group.name}" onclick={() => renameGroup(group)}><Icon name="pencil" /></button>
            <button class="clickable-icon ac-stencil-action" aria-label="Delete group {group.name}" onclick={() => void deleteGroup(group)}><Icon name="trash-2" /></button>
          </div>
          {#if open}
            <div class="ac-stencil-grid">
              {#each group.items as item (item.id)}
                <div class="ac-stencil-cell">
                  <button
                    class="ac-stencil-item"
                    draggable="true"
                    aria-label={item.name}
                    title={item.name}
                    disabled={island === null}
                    onclick={() => place(item)}
                    ondragstart={(event) => dragStart(event, group, item)}
                  >
                    <img src={thumbnailUrl(item)} alt="" draggable="false" />
                    <span class="ac-stencil-name">{item.name}</span>
                  </button>
                  <span class="ac-stencil-cell-actions">
                    <button class="clickable-icon ac-stencil-action" aria-label="Rename {item.name}" onclick={() => renameItem(group, item)}><Icon name="pencil" /></button>
                    <button class="clickable-icon ac-stencil-action" aria-label="Delete {item.name}" onclick={() => void run(() => store.deleteItem(group.name, item.id))}><Icon name="trash-2" /></button>
                  </span>
                </div>
              {/each}
            </div>
          {/if}
        </section>
      {/each}
    {/if}
  </div>
  <div class="ac-stencil-actions"></div>
</aside>

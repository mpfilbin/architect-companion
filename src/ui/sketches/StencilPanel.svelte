<script lang="ts">
  import { Notice, type App } from "obsidian";
  import { onDestroy, onMount } from "svelte";
  import { errorText } from "../../domain/errors";
  import { readLibraryItems } from "../../domain/excalidraw-library";
  import { suggestImportMode } from "../../domain/excalidraw-shapes";
  import { DEFAULT_SVG_GROUP, MAX_NAME_LENGTH, MY_STENCILS, cleanName, listGroups, type StencilGroup, type StencilItem } from "../../domain/stencils";
  import { importLibraryBoth, importLibraryShapes, importLibraryText, importSvgFiles, pickFiles, readLibraryFile } from "../../services/stencil-import";
  import type { NewStencil, StencilStore } from "../../storage/StencilStore";
  import Icon from "../components/Icon.svelte";
  import { confirmAction } from "../modals/ConfirmModal";
  import { placeStencil, STENCIL_DRAG_TYPE, thumbnailUrl } from "./place-stencil";
  import type { SketchIsland } from "../../kernel/ports/SketchCanvas";
  import { chooseImportMode } from "./ImportModeModal";
  import { StencilGroupModal } from "./StencilGroupModal";
  import { StencilNameModal } from "./StencilNameModal";

  let { app, store, island, hasSelection }: { app: App; store: StencilStore; island: SketchIsland | null; hasSelection: boolean } = $props();

  /** A group with more stencils than this starts collapsed. */
  const BIG_GROUP = 100;
  const REFRESH_DELAY = 250;

  // Raw, not deeply reactive: items go to tldraw, which clones and mutates them, and a reactive proxy cannot be cloned.
  let groups = $state.raw<StencilGroup[] | null>(null);
  let query = $state("");
  let overrides = $state<Record<string, boolean>>({});
  let ticket = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let unsubscribe: (() => void) | null = null;

  let searching = $derived(query.trim() !== "");
  let listings = $derived(listGroups(groups ?? [], query));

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

  async function place(item: StencilItem): Promise<void> {
    if (!(await placeStencil(island, item))) new Notice("Could not place that stencil.");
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

  const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

  /** Imports a whole Excalidraw library as one group named after the file, asking before it replaces a group. */
  async function importLibrary(): Promise<void> {
    const [file] = await pickFiles(".excalidrawlib,.json", false);
    if (!file) return;
    try {
      // Read once: the suggestion and the import both use the same parsed library.
      const library = readLibraryItems(await readLibraryFile(file));
      const suggestion = suggestImportMode(library);
      const mode = await chooseImportMode(app, { suggestion, shapesAvailable: island !== null && island.isReady() });
      if (mode === null) return;
      // The editor can go away while the dialog is open.
      if (mode !== "pictures" && !(island !== null && island.isReady())) throw new Error("The sketch editor is not ready. Try again in a moment.");
      let items: NewStencil[];
      let imported: number;
      let skipped: number;
      let pairs = 0;
      if (mode === "both" && island !== null) {
        const both = importLibraryBoth(library, island);
        [items, imported, skipped, pairs] = [both.items, both.stencils, both.skipped, both.pairs];
      } else {
        const single = mode === "shapes" && island !== null ? importLibraryShapes(library, island) : importLibraryText(library);
        [items, imported, skipped] = [single.items, single.items.length, single.skipped];
      }
      const group = cleanName(file.name.replace(/\.[^.]*$/, "").slice(0, MAX_NAME_LENGTH)) ?? "Imported library";
      if (await store.hasGroup(group)) {
        const replace = await confirmAction(app, {
          title: "Replace this group?",
          message: `A group named “${group}” already exists. Importing replaces it and everything in it.`,
          confirmText: "Replace",
        });
        if (!replace) return;
      }
      // A group only gets a view, and the notice only says both, when the import made at least one pair.
      await store.importGroup(group, items, mode === "both" && pairs > 0 ? { view: suggestion.mode } : {});
      await refresh();
      const total = imported + skipped;
      let versions = "";
      if (mode === "both") {
        if (pairs > 0) versions = " (pictures and editable shapes)";
        else versions = items[0]?.kind === "shapes" ? " (editable shapes only; pictures could not be built)" : " (pictures only; editable shapes could not be built)";
      }
      new Notice(skipped > 0 ? `Imported ${imported} of ${plural(total, "stencil", "stencils")} into ${group}${versions}; ${skipped} skipped` : `Imported ${plural(imported, "stencil", "stencils")} into ${group}${versions}`);
    } catch (error) {
      new Notice(errorText(error));
    }
  }

  /** Adds picked SVG files to a group the user names. */
  async function addSvg(): Promise<void> {
    const files = await pickFiles(".svg", true);
    if (files.length === 0) return;
    try {
      const { items, skipped } = await importSvgFiles(files);
      if (items.length === 0) {
        new Notice(`None of those files could be added: ${skipped.map((entry) => `${entry.name} is ${entry.reason}`).join("; ")}`);
        return;
      }
      new StencilGroupModal(app, {
        title: "Add SVG files",
        groups: (groups ?? []).map((group) => group.name),
        defaultGroup: DEFAULT_SVG_GROUP,
        askName: false,
        submitText: "Add",
        onsubmit: async ({ group }) => {
          const done = await run(async () => void (await store.addItems(group, items)));
          if (done) new Notice(`Added ${plural(items.length, "SVG file", "SVG files")} to ${group}${skipped.length > 0 ? `; ${skipped.length} skipped` : ""}`);
          return done;
        },
      }).open();
    } catch (error) {
      new Notice(errorText(error));
    }
  }

  /** Saves the selected shapes as a stencil, as editable shapes. */
  async function saveSelection(): Promise<void> {
    if (!island) return;
    const selection = await island.captureSelection();
    if (!selection) {
      new Notice("Select something on the canvas first.");
      return;
    }
    new StencilGroupModal(app, {
      title: "Save as stencil",
      groups: (groups ?? []).map((group) => group.name),
      defaultGroup: MY_STENCILS,
      askName: true,
      submitText: "Save",
      onsubmit: async ({ group, name }) => {
        const done = await run(async () => void (await store.addItems(group, [{ name, kind: "shapes", ...selection }])));
        if (done) new Notice(`Saved “${name.trim()}” to ${group}`);
        return done;
      },
    }).open();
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
    {:else if listings.length === 0}
      <p class="ac-empty ac-stencil-empty">No stencils match “{query.trim()}”.</p>
    {:else}
      {#each listings as listing (listing.group.name)}
        {@const group = { ...listing.group, items: listing.items }}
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
            {#if listing.paired}
              <span class="ac-stencil-view" role="group" aria-label="Version shown in {group.name}">
                <button class="ac-stencil-view-pictures" aria-pressed={listing.view === "pictures"} aria-label="Show pictures in {group.name}" onclick={() => void run(() => store.setView(group.name, "pictures"))}>Pictures</button>
                <button class="ac-stencil-view-shapes" aria-pressed={listing.view === "shapes"} aria-label="Show editable shapes in {group.name}" onclick={() => void run(() => store.setView(group.name, "shapes"))}>Editable</button>
              </span>
            {/if}
            <div class="ac-stencil-grid">
              {#each group.items as item (item.id)}
                <div class="ac-stencil-cell">
                  <button
                    class="ac-stencil-item"
                    draggable="true"
                    aria-label={item.name}
                    title={item.name}
                    disabled={island === null}
                    onclick={() => void place(item)}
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
  <div class="ac-stencil-actions">
    <button class="clickable-icon ac-stencil-import" aria-label="Import library…" data-tooltip-position="top" onclick={() => void importLibrary()}><Icon name="folder-input" /></button>
    <button class="clickable-icon ac-stencil-add-svg" aria-label="Add SVG files…" data-tooltip-position="top" onclick={() => void addSvg()}><Icon name="image-plus" /></button>
    <button class="clickable-icon ac-stencil-save" aria-label="Save selection…" data-tooltip-position="top" disabled={!hasSelection || island === null} onclick={() => void saveSelection()}><Icon name="bookmark-plus" /></button>
  </div>
</aside>

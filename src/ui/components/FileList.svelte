<script lang="ts">
  import { Menu, type App } from "obsidian";
  import { untrack, type Snippet } from "svelte";
  import { SvelteSet } from "svelte/reactivity";
  import { folderLabel, folderOf, folderTree, itemCount, revealFolder, type FolderNode } from "../../domain/folders";
  import { MoveItemModal } from "../modals/MoveItemModal";
  import Icon from "./Icon.svelte";

  type Item = { fileName: string; title: string; detail?: string; badge?: string; /** In the report: the icon wears a green check. */ included?: boolean };

  let {
    heading,
    noun,
    kind,
    itemIcon = "",
    items,
    folders = [],
    closed = new SvelteSet<string>(),
    active,
    empty = "",
    onopen,
    onnew,
    onnewfolder,
    onrenamefolder,
    onrenameitem,
    ondeleteitem,
    ondeletefolder,
    onmove,
    onreport,
    app,
    forceOpen = false,
    actions,
    toolbar,
    footer,
  }: {
    heading: string;
    noun: string;
    kind: string;
    /** The icon shown before each item's title, by name; none when empty. */
    itemIcon?: string;
    /** `fileName` is the item's path under the module folder; it is listed inside that folder. */
    items: Item[];
    folders?: string[];
    /** The folders shown closed; the caller keeps it to remember them. A SvelteSet, so changes redraw the list. */
    closed?: SvelteSet<string>;
    active: string | null;
    empty?: string;
    onopen: (fileName: string) => void;
    /** New item in `folder` ("" for the top level). */
    onnew: (folder: string) => void;
    /** A new folder, inside `parent` ("" for the top level): from the header button, or a folder's menu. */
    onnewfolder?: (parent: string) => void;
    /** Renaming a folder, given its path; folders can't be renamed without it. */
    onrenamefolder?: (folder: string) => void;
    /** Renaming or deleting an item, given its path; right-click an item for these. */
    onrenameitem?: (fileName: string) => void;
    ondeleteitem?: (fileName: string) => void;
    /** Deleting a folder, with everything in it, given its path; right-click a folder for this. */
    ondeletefolder?: (folder: string) => void;
    /** Moving an item by dragging it; items can't be dragged without it. */
    onmove?: (fileName: string, folder: string) => void;
    /** Putting an item in the report, or taking it out; right-click an item for this. The list shows which are in. */
    onreport?: (fileName: string, include: boolean) => void;
    /** With `onmove`, gives each item a "Move to…" entry in its menu: moving without dragging, for the keyboard. */
    app?: App;
    /** Shows every folder open, whatever was closed: for a list narrowed by a search. */
    forceOpen?: boolean;
    /** Extra icon buttons in the header, before the collapse button. */
    actions?: Snippet;
    /** Below the header, above the tree: a search box. */
    toolbar?: Snippet;
    /** Below the tree: other lists that belong with this one. */
    footer?: Snippet;
  } = $props();
  let collapsed = $state(false);
  /** The item of this list being dragged. Drags from anywhere else are ignored. */
  let dragging = $state<string | null>(null);
  /** The folder a drop would move it to ("" for the top level). */
  let dropTarget = $state<string | null>(null);
  let tree = $derived(folderTree(folders, items));

  // Opening or creating an item shows where it is; closing its folder afterwards sticks.
  $effect(() => {
    const path = active;
    if (path) untrack(() => revealFolder(closed, folderOf(path)));
  });

  function toggle(folder: string): void {
    if (closed.has(folder)) closed.delete(folder);
    else closed.add(folder);
  }

  /** Shows Obsidian's menu where the mouse is, or where the context-menu key was pressed. */
  function showMenu(event: MouseEvent, entries: (false | undefined | { label: string; icon: string; warning?: boolean; run?: () => void })[]): void {
    const available = entries.filter((entry): entry is { label: string; icon: string; warning?: boolean; run: () => void } => !!entry && !!entry.run);
    if (available.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    const menu = new Menu();
    for (const entry of available) {
      menu.addItem((item) => {
        item.setTitle(entry.label).setIcon(entry.icon);
        if (entry.warning) item.setWarning(true);
        item.onClick(() => entry.run?.());
      });
    }
    menu.showAtPosition({ x: event.clientX, y: event.clientY });
  }

  function itemMenu(event: MouseEvent, fileName: string, included: boolean): void {
    showMenu(event, [
      onreport && {
        label: included ? "Remove from report" : "Include in report",
        icon: included ? "file-minus" : "file-check",
        run: () => onreport(fileName, !included),
      },
      { label: "Rename…", icon: "pencil", run: onrenameitem && (() => onrenameitem(fileName)) },
      { label: "Move to…", icon: "folder-input", run: app && onmove && folders.length > 0 ? () => moveTo(app, fileName) : undefined },
      { label: `Delete ${noun}…`, icon: "trash-2", warning: true, run: ondeleteitem && (() => ondeleteitem(fileName)) },
    ]);
  }

  function moveTo(host: App, fileName: string): void {
    new MoveItemModal(host, {
      title: `Move ${noun}`,
      fileName,
      folders,
      onsubmit: (folder) => {
        revealFolder(closed, folder);
        onmove?.(fileName, folder);
      },
    }).open();
  }

  function folderMenu(event: MouseEvent, folder: string): void {
    showMenu(event, [
      { label: "New folder…", icon: "folder-plus", run: onnewfolder && (() => onnewfolder(folder)) },
      { label: "Rename…", icon: "pencil", run: onrenamefolder && (() => onrenamefolder(folder)) },
      { label: "Delete folder…", icon: "trash-2", warning: true, run: ondeletefolder && (() => ondeletefolder(folder)) },
    ]);
  }

  function dragStart(event: DragEvent, fileName: string): void {
    dragging = fileName;
    if (!event.dataTransfer) return;
    event.dataTransfer.setData(`application/x-ac-${kind}`, fileName);
    event.dataTransfer.effectAllowed = "move";
  }

  function dragEnd(): void {
    dragging = null;
    dropTarget = null;
  }

  // A folder claims the drag from the folders and list around it, even when it can't take the item.
  function dragOver(event: DragEvent, folder: string): void {
    if (dragging === null) return;
    event.stopPropagation();
    if (folderOf(dragging) === folder) {
      dropTarget = null;
      return;
    }
    event.preventDefault();
    dropTarget = folder;
  }

  function drop(event: DragEvent, folder: string): void {
    if (dragging === null) return;
    event.preventDefault();
    event.stopPropagation();
    const fileName = dragging;
    dragEnd();
    if (folderOf(fileName) === folder) return;
    revealFolder(closed, folder);
    onmove?.(fileName, folder);
  }

  function dragLeave(event: DragEvent): void {
    const list = event.currentTarget as HTMLElement;
    if (!(event.relatedTarget instanceof Node) || !list.contains(event.relatedTarget)) dropTarget = null;
  }
</script>

{#snippet branch(node: FolderNode<Item>)}
  {#each node.folders as folder (folder.path)}
    {@const open = forceOpen || !closed.has(folder.path)}
    <div
      class="ac-folder"
      class:is-drop-target={dropTarget === folder.path}
      role="group"
      aria-label={folderLabel(folder.path)}
      ondragover={(event) => dragOver(event, folder.path)}
      ondrop={(event) => drop(event, folder.path)}
    >
      <div class="ac-folder-header" role="presentation" oncontextmenu={(event) => folderMenu(event, folder.path)}>
        <button class="ac-folder-toggle" aria-expanded={open} title={folderLabel(folder.path)} onclick={() => toggle(folder.path)}>
          <Icon name={open ? "chevron-down" : "chevron-right"} />
          <span class="ac-folder-icon"><Icon name={open ? "folder-open" : "folder"} /></span>
          <span class="ac-folder-name">{folder.name}</span>
          <span class="ac-muted">{itemCount(folder)}</span>
        </button>
        {#if onrenamefolder}
          <button class="clickable-icon ac-folder-rename" aria-label="Rename {folderLabel(folder.path)}" title="Rename {folderLabel(folder.path)}" onclick={() => onrenamefolder(folder.path)}>
            <Icon name="pencil" />
          </button>
        {/if}
        {#if ondeletefolder}
          <button class="clickable-icon ac-folder-delete" aria-label="Delete {folderLabel(folder.path)}" title="Delete {folderLabel(folder.path)}" onclick={() => ondeletefolder(folder.path)}>
            <Icon name="trash-2" />
          </button>
        {/if}
        <button class="clickable-icon ac-folder-new" aria-label="New {noun} in {folderLabel(folder.path)}" title="New {noun} in {folderLabel(folder.path)}" onclick={() => onnew(folder.path)}>
          <Icon name="plus" />
        </button>
      </div>
      {#if open}
        <div class="ac-folder-contents">
          {@render branch(folder)}
          {#if folder.folders.length === 0 && folder.items.length === 0}<p class="ac-muted ac-folder-empty">Empty</p>{/if}
        </div>
      {/if}
    </div>
  {/each}
  {#each node.items as item, index (`${index}-${item.fileName}`)}
    <button
      class="ac-style-row ac-{kind}-row"
      class:is-active={item.fileName === active}
      class:is-dragging={item.fileName === dragging}
      title={item.detail ? `${item.title} (${item.detail})` : item.title}
      draggable={onmove ? "true" : undefined}
      ondragstart={onmove ? (event) => dragStart(event, item.fileName) : undefined}
      ondragend={dragEnd}
      onclick={() => onopen(item.fileName)}
      oncontextmenu={(event) => itemMenu(event, item.fileName, item.included === true)}
    >
      {#if itemIcon}
        <span class="ac-item-icon" class:is-included={item.included}>
          <Icon name={itemIcon} />
          {#if item.included}<span class="ac-included-mark" aria-hidden="true"><Icon name="check" /></span><span class="ac-visually-hidden">In report: </span>{/if}
        </span>
      {/if}
      <span class="ac-style-text">
        <span class="ac-file-title"><strong>{item.title}</strong>{#if item.badge}<span class="ac-badge ac-badge-blue ac-file-badge">{item.badge}</span>{/if}</span>
        {#if item.detail}<span class="ac-muted">{item.detail}</span>{/if}
      </span>
    </button>
  {/each}
{/snippet}

<aside
  class="ac-file-list ac-explorer ac-{kind}-list"
  class:is-collapsed={collapsed}
  class:is-drop-target={dropTarget === ""}
  ondragover={(event) => dragOver(event, "")}
  ondragleave={dragLeave}
  ondrop={(event) => drop(event, "")}
>
  {#if collapsed}
    <button class="clickable-icon" aria-label="Expand {noun} list" title="Expand {noun} list" onclick={() => (collapsed = false)}><Icon name="chevrons-right" /></button>
  {:else}
    <div class="ac-file-list-header ac-{kind}-list-header">
      <strong>{heading}</strong>
      <span class="ac-spacer"></span>
      <button class="clickable-icon ac-new-{kind}" aria-label="New {noun}" title="New {noun}" onclick={() => onnew("")}><Icon name="file-plus" /></button>
      {#if onnewfolder}
        <button class="clickable-icon ac-new-folder" aria-label="New folder" title="New folder" onclick={() => onnewfolder("")}><Icon name="folder-plus" /></button>
      {/if}
      {@render actions?.()}
      <button class="clickable-icon" aria-label="Collapse {noun} list" title="Collapse {noun} list" onclick={() => (collapsed = true)}><Icon name="chevrons-left" /></button>
    </div>
    {@render toolbar?.()}
    {#if items.length === 0 && folders.length === 0 && empty}<p class="ac-muted">{empty}</p>{/if}
    {@render branch(tree)}
    {@render footer?.()}
    <!-- Below the items, so showing it doesn't shift the one being dragged. -->
    {#if dragging !== null && folderOf(dragging) !== ""}<div class="ac-drop-top">Move to top level</div>{/if}
  {/if}
</aside>

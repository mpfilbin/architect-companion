<script lang="ts">
  import { Menu, type App } from "obsidian";
  import type { SvelteSet } from "svelte/reactivity";
  import { folderOf } from "../../domain/folders";
  import { filterNotes, type MissingNote, type NoteInfo } from "../../domain/notes";
  import FileList from "../components/FileList.svelte";
  import Icon from "../components/Icon.svelte";

  let {
    notes,
    missing,
    folders,
    closed,
    prefix,
    active,
    onopen,
    onnew,
    onnewfolder,
    onlink,
    onrenamefolder,
    onrenameitem,
    ondeleteitem,
    ondeletefolder,
    onmove,
    onreport,
    app,
  }: {
    notes: NoteInfo[];
    missing: MissingNote[];
    /** The notes' own folders, as paths under the notes folder. */
    folders: string[];
    closed: SvelteSet<string>;
    /** The vault path of the notes folder with a trailing slash: what a note's path has before its path under it. */
    prefix: string;
    /** The open note's vault path (or a missing entry's), if any. */
    active: string | null;
    /** A note's vault path, or a missing entry. */
    onopen: (key: string) => void;
    onnew: (folder: string) => void;
    onnewfolder: (parent: string) => void;
    onlink: () => void;
    /** These take a path under the notes folder, as the folder actions do. */
    onrenamefolder: (folder: string) => void;
    onrenameitem: (fileName: string) => void;
    ondeleteitem: (fileName: string) => void;
    ondeletefolder: (folder: string) => void;
    onmove: (fileName: string, folder: string) => void;
    /** Putting a note in the report or taking it out, given its vault path. */
    onreport: (path: string, include: boolean) => void;
    app?: App;
  } = $props();
  let query = $state("");
  let searching = $derived(query.trim() !== "");
  let project = $derived(filterNotes(notes.filter((n) => n.source === "project"), query));
  let linked = $derived(filterNotes(notes.filter((n) => n.source === "linked"), query));
  let gone = $derived(missing.filter((m) => m.linkpath.toLowerCase().includes(query.trim().toLowerCase())));
  let items = $derived(
    project.map((note) => ({ fileName: note.path.slice(prefix.length), title: note.title, included: note.inReport })),
  );

  function linkedMenu(event: MouseEvent, note: NoteInfo): void {
    event.preventDefault();
    event.stopPropagation();
    const menu = new Menu();
    menu.addItem((entry) =>
      entry
        .setTitle(note.inReport ? "Remove from report" : "Include in report")
        .setIcon(note.inReport ? "file-minus" : "file-check")
        .onClick(() => onreport(note.path, !note.inReport)),
    );
    menu.showAtPosition({ x: event.clientX, y: event.clientY });
  }
  /** While searching, only the folders that hold a match. */
  let shown = $derived.by(() => {
    if (!searching) return folders;
    const keep = new Set<string>();
    for (const item of items) for (let path = folderOf(item.fileName); path; path = folderOf(path)) keep.add(path);
    return folders.filter((path) => keep.has(path));
  });
  let activeName = $derived(active !== null && active.startsWith(prefix) ? active.slice(prefix.length) : null);
</script>

{#snippet linkButton()}
  <button class="clickable-icon ac-link-note" aria-label="Link existing note" title="Link existing note" onclick={onlink}><Icon name="link" /></button>
{/snippet}

{#snippet search()}
  <input class="ac-notes-search" type="search" placeholder="Search notes" aria-label="Search notes" bind:value={query} />
{/snippet}

{#snippet others()}
  <section class="ac-notes-group">
    <h4>Linked from the vault</h4>
    {#if linked.length === 0 && gone.length === 0}<p class="ac-muted">No linked notes.</p>{/if}
    {#each linked as note (note.path)}
      <button class="ac-style-row ac-note-row" class:is-active={note.path === active} title={note.path} onclick={() => onopen(note.path)} oncontextmenu={(event) => linkedMenu(event, note)}>
        <span class="ac-item-icon" class:is-included={note.inReport}>
          <Icon name="file-text" />
          {#if note.inReport}<span class="ac-included-mark" aria-hidden="true"><Icon name="check" /></span><span class="ac-visually-hidden">In report: </span>{/if}
        </span>
        <span class="ac-style-text">
          <span class="ac-file-title"><strong>{note.title}</strong></span>
          <span class="ac-muted">{note.folder || "Vault root"}</span>
        </span>
      </button>
    {/each}
    {#each gone as item (item.entry)}
      <button class="ac-style-row ac-note-row" class:is-active={item.entry === active} onclick={() => onopen(item.entry)}>
        <span class="ac-style-text">
          <span class="ac-file-title"><strong>{item.linkpath.split("/").pop()}</strong><span class="ac-badge ac-badge-red ac-file-badge">Missing</span></span>
        </span>
      </button>
    {/each}
  </section>
{/snippet}

<FileList
  heading="Notes"
  noun="note"
  kind="note"
  itemIcon="file-text"
  {items}
  folders={shown}
  {closed}
  active={activeName}
  empty={searching ? "No notes match." : "No notes in this project yet."}
  forceOpen={searching}
  onopen={(fileName) => onopen(prefix + fileName)}
  {onnew}
  {onnewfolder}
  {onrenamefolder}
  {onrenameitem}
  {ondeleteitem}
  {ondeletefolder}
  {onmove}
  onreport={(fileName, include) => onreport(prefix + fileName, include)}
  {app}
  actions={linkButton}
  toolbar={search}
  footer={others}
/>

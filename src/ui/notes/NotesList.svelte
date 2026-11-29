<script lang="ts">
  import { filterNotes, type MissingNote, type NoteInfo } from "../../domain/notes";

  let {
    notes,
    missing,
    active,
    onopen,
    onnew,
    onlink,
  }: {
    notes: NoteInfo[];
    missing: MissingNote[];
    active: string | null;
    onopen: (key: string) => void;
    onnew: () => void;
    onlink: () => void;
  } = $props();
  let query = $state("");
  let project = $derived(filterNotes(notes.filter((n) => n.source === "project"), query));
  let linked = $derived(filterNotes(notes.filter((n) => n.source === "linked"), query));
  let gone = $derived(missing.filter((m) => m.linkpath.toLowerCase().includes(query.trim().toLowerCase())));
</script>

<aside class="ac-file-list ac-notes-list">
  <div class="ac-file-list-header">
    <strong>Notes</strong>
    <span class="ac-spacer"></span>
    <button class="ac-new-note" onclick={onnew}>New note</button>
    <button class="ac-link-note" onclick={onlink}>Link existing note</button>
  </div>
  <input class="ac-notes-search" type="search" placeholder="Search notes" aria-label="Search notes" bind:value={query} />
  <section class="ac-notes-group">
    <h4>In this project</h4>
    {#if project.length === 0}<p class="ac-muted">No notes in this project yet.</p>{/if}
    {#each project as note (note.path)}
      <button class="ac-style-row ac-note-row" class:is-active={note.path === active} onclick={() => onopen(note.path)}>
        <span class="ac-style-text">
          <span class="ac-file-title"><strong>{note.title}</strong>{#if note.inReport}<span class="ac-badge ac-badge-blue ac-file-badge">In report</span>{/if}</span>
          {#if note.folder}<span class="ac-muted">{note.folder}</span>{/if}
        </span>
      </button>
    {/each}
  </section>
  <section class="ac-notes-group">
    <h4>Linked from the vault</h4>
    {#if linked.length === 0 && gone.length === 0}<p class="ac-muted">No linked notes.</p>{/if}
    {#each linked as note (note.path)}
      <button class="ac-style-row ac-note-row" class:is-active={note.path === active} onclick={() => onopen(note.path)}>
        <span class="ac-style-text">
          <span class="ac-file-title"><strong>{note.title}</strong>{#if note.inReport}<span class="ac-badge ac-badge-blue ac-file-badge">In report</span>{/if}</span>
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
</aside>

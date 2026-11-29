<script lang="ts">
  import { onMount } from "svelte";
  import type { MissingNote, NoteInfo } from "../../domain/notes";
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  import { LinkNoteModal } from "./LinkNoteModal";
  import { NewNoteModal } from "./NewNoteModal";
  import NotePreview from "./NotePreview.svelte";
  import NotesList from "./NotesList.svelte";

  let {
    host,
    project,
    item,
    tab,
    onroute,
  }: { host: WorkspaceHost; project: ProjectState; item: string | null; tab: string | null; onroute: (item: string | null, tab: string | null) => void } =
    $props();

  // svelte-ignore state_referenced_locally -- the component is remounted when the project changes
  const current = project.current;
  let notes = $state<NoteInfo[]>([]);
  let missing = $state<MissingNote[]>([]);

  $effect(() => {
    void $current;
    void project.store.listNotes().then((result) => {
      notes = result.notes;
      missing = result.missing;
    });
  });

  let selected = $derived(item ? notes.find((note) => note.path === item) ?? null : null);
  let selectedMissing = $derived(item ? missing.find((entry) => entry.entry === item) ?? null : null);

  function openNew(): void {
    new NewNoteModal(host.app, async (title, templateId) => {
      const result = await project.run((store) => store.createNote(title, templateId));
      if (result.ok) onroute(result.value.path, null);
      return result.ok;
    }).open();
  }

  async function openLink(): Promise<void> {
    await project.store.listNotes();
    new LinkNoteModal(host.app, project.store.linkCandidates(), (file) => {
      void project.run((store) => store.linkNote(file.path)).then((result) => {
        if (result.ok) onroute(file.path, null);
      });
    }).open();
  }

  async function removeMissing(entry: string): Promise<void> {
    const result = await project.run((store) => store.unlinkNote(entry));
    if (result.ok) onroute(null, null);
  }

  onMount(() => {
    // svelte-ignore state_referenced_locally -- the "" item and "link" tab routes (from commands) are handled once
    if (item === "") {
      onroute(null, null);
      openNew();
    } else if (tab === "link") {
      onroute(null, null);
      void openLink();
    }
  });
</script>

<div class="ac-split">
  <NotesList {notes} {missing} active={item} onopen={(key) => onroute(key, null)} onnew={openNew} onlink={() => void openLink()} />
  <div class="ac-note-main">
    {#if selected}
      {#key selected.path}
        <NotePreview {host} {project} note={selected} onclosed={() => onroute(null, null)} />
      {/key}
    {:else if selectedMissing}
      <div class="ac-empty">
        <p><strong>This note can no longer be found</strong></p>
        <p class="ac-muted">{selectedMissing.entry}</p>
        <button class="ac-note-remove-missing" onclick={() => void removeMissing(selectedMissing.entry)}>Remove</button>
      </div>
    {:else}
      <div class="ac-empty">
        <p><strong>No note open</strong></p>
        <p>Keep meeting notes, interviews and research with the project, or link notes from elsewhere in the vault.</p>
      </div>
    {/if}
  </div>
</div>

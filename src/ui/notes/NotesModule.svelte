<script lang="ts">
  import { useDialogs } from "../ports";
  import { onMount } from "svelte";
  import { accepts } from "../components/required";
  import { isUnder } from "../../domain/folders";
  import { noteFileName, type MissingNote, type NoteInfo } from "../../domain/notes";
  import { deleteFolder, deleteItem, moveToFolder, openNewFolder, openRenameFolder, openRenameItem } from "../components/folder-actions";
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

  const ui = { dialogs: useDialogs(), confirmLeave: () => host.confirmLeave() };
  // svelte-ignore state_referenced_locally -- the component is remounted when the project changes
  const current = project.current;
  let notes = $state<NoteInfo[]>([]);
  let missing = $state<MissingNote[]>([]);
  let folders = $derived($current ? project.store.listFolders("notes") : []);
  /** The notes folder's vault path with a trailing slash. */
  let prefix = $derived(`${project.store.folderPath("notes")}/`);

  /** The open note while its file moves or goes; its preview is hidden until the route follows. */
  let moving = $state<string | null>(null);
  $effect(() => {
    if (item !== moving) moving = null;
  });

  // Each change of the project lists the notes again; a slower, older list must not replace a newer one.
  let listings = 0;
  $effect(() => {
    void $current;
    const mine = ++listings;
    void project.store
      .listNotes()
      .then((result) => {
        if (mine !== listings) return;
        notes = result.notes;
        missing = result.missing;
      })
      .catch(() => {
        // Keep the list that is shown; an unreadable notes index is reported by the project.
      });
  });

  let selected = $derived(item ? notes.find((note) => note.path === item) ?? null : null);
  let selectedMissing = $derived(item ? missing.find((entry) => entry.entry === item) ?? null : null);

  // The folder actions speak in paths under the notes folder; the routes in vault paths.
  const under = (path: string): string => path.slice(prefix.length);
  const vaultPath = (name: string): string => prefix + name;
  const opening = () => ({
    ui,
    project,
    active: () => (item !== null && item.startsWith(prefix) ? under(item) : null),
    setMoving: (name: string | null) => (moving = name === null ? null : vaultPath(name)),
    onroute: (name: string | null) => onroute(name === null ? null : vaultPath(name), null),
  });
  const titleOf = (name: string) => notes.find((note) => note.path === vaultPath(name))?.title ?? name;

  function move(name: string, folder: string): void {
    void moveToFolder({
      ...opening(),
      fileName: name,
      folder,
      move: async (store) => under(await store.moveNote(vaultPath(name), folder)),
      onroute: (next) => onroute(vaultPath(next), null),
    });
  }

  function renameFolder(folder: string): void {
    openRenameFolder({ ...opening(), module: "notes", folder, onroute: (next) => onroute(vaultPath(next), null) });
  }

  function renameNote(name: string): void {
    openRenameItem({
      ...opening(),
      noun: "note",
      fileName: name,
      title: titleOf(name),
      isValid: (value) => accepts(() => noteFileName(value, () => false)),
      rename: async (store, title) => under(await store.renameNote(vaultPath(name), title)),
    });
  }

  function moveNoteTo(name: string): void {
    ui.dialogs.moveItem({ title: "Move note", fileName: name, folders, onsubmit: (folder) => move(name, folder) });
  }

  function deleteNote(name: string): void {
    void deleteItem({ ...opening(), noun: "note", fileName: name, title: titleOf(name), remove: (store) => store.deleteNote(vaultPath(name)) });
  }

  function deleteNoteFolder(folder: string): void {
    const count = notes.filter((note) => note.source === "project" && isUnder(under(note.path), folder)).length;
    void deleteFolder({ ...opening(), module: "notes", noun: "note", folder, count });
  }

  function openNew(folder = ""): void {
    new NewNoteModal(
      host.app,
      async (title, templateId, chosen) => {
        const result = await project.run((store) => store.createNote(title, templateId, chosen));
        if (result.ok) onroute(result.value.path, null);
        return result.ok;
      },
      { folders: project.store.listFolders("notes"), folder },
    ).open();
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

<div class="ac-split ac-notes">
  <NotesList
    {notes}
    {missing}
    {folders}
    closed={project.closedFolders.notes}
    {prefix}
    active={item}
    onopen={(key) => onroute(key, null)}
    onnew={openNew}
    onnewfolder={(parent) => openNewFolder(ui.dialogs, project, "notes", parent)}
    onlink={() => void openLink()}
    onrenamefolder={renameFolder}
    onrenameitem={renameNote}
    ondeleteitem={deleteNote}
    ondeletefolder={deleteNoteFolder}
    onmove={move}
    onreport={(path, include) => void project.run((store) => store.setInReport(path, include))}
  />
  <div class="ac-note-main">
    {#if selected && selected.path !== moving}
      {#key selected.path}
        <NotePreview
          {host}
          {project}
          note={selected}
          onclosed={() => onroute(null, null)}
          onrename={() => renameNote(under(selected.path))}
          onmove={folders.length > 0 ? () => moveNoteTo(under(selected.path)) : undefined}
        />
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

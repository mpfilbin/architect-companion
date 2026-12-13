<script lang="ts">
  import { useDialogs } from "../ports";
  import { onMount } from "svelte";
  import { isValidSketchPath } from "../../domain/sketches";
  import FileList from "../components/FileList.svelte";
  import { deleteFolder, deleteItem, moveToFolder, openNewFolder, openRenameFolder, openRenameItem } from "../components/folder-actions";
  import { isUnder } from "../../domain/folders";
  import { isInReport } from "../../domain/report-inclusion";
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  import { NewSketchModal } from "./NewSketchModal";
  import SketchEditor from "./SketchEditor.svelte";

  let { host, project, item, onroute }: { host: WorkspaceHost; project: ProjectState; item: string | null; onroute: (item: string | null) => void } =
    $props();

  const ui = { dialogs: useDialogs(), confirmLeave: () => host.confirmLeave() };
  // svelte-ignore state_referenced_locally -- the component is remounted when the project changes
  const current = project.current;
  let sketches = $derived(
    $current ? project.store.listSketches().map((sketch) => ({ ...sketch, included: isInReport($current.snapshot.meta.report, "sketch", sketch.fileName) })) : [],
  );
  let folders = $derived($current ? project.store.listFolders("sketches") : []);

  /** The open item while its file moves to another folder; its editor is closed until the route follows. */
  let moving = $state<string | null>(null);
  $effect(() => {
    if (item !== moving) moving = null;
  });

  function move(fileName: string, folder: string): void {
    void moveToFolder({
      ui,
      project,
      fileName,
      folder,
      active: () => item,
      move: (store) => store.moveSketch(fileName, folder),
      setMoving: (next) => (moving = next),
      onroute,
    });
  }

  function renameFolder(folder: string): void {
    openRenameFolder({ ui, project, module: "sketches", folder, active: () => item, setMoving: (next) => (moving = next), onroute });
  }

  /** What renaming and deleting need to know about this module's open item. */
  const opening = () => ({ ui, project, active: () => item, setMoving: (next: string | null) => (moving = next), onroute });
  const titleOf = (fileName: string) => sketches.find((s) => s.fileName === fileName)?.title ?? fileName;

  function renameItem(fileName: string): void {
    openRenameItem({ ...opening(), noun: "sketch", fileName, title: titleOf(fileName), rename: (store, title) => store.renameSketch(fileName, title) });
  }

  function deleteOne(fileName: string): void {
    void deleteItem({ ...opening(), noun: "sketch", fileName, title: titleOf(fileName), remove: (store) => store.deleteSketch(fileName) });
  }

  function deleteFolderWithItems(folder: string): void {
    const count = sketches.filter((s) => isUnder(s.fileName, folder)).length;
    void deleteFolder({ ...opening(), module: "sketches", noun: "sketch", folder, count });
  }

  function openNew(folder = ""): void {
    new NewSketchModal(
      host.app,
      async (title, chosen) => {
        const result = await project.run((store) => store.createSketch(title, chosen));
        if (result.ok) onroute(result.value.fileName);
        return result.ok;
      },
      { folders: project.store.listFolders("sketches"), folder },
    ).open();
  }

  onMount(() => {
    // svelte-ignore state_referenced_locally -- the "" route (from the New sketch command) is handled once
    if (item === "") {
      onroute(null);
      openNew();
    }
  });
</script>

<div class="ac-split ac-sketches">
  <FileList
    heading="Sketches"
    noun="sketch"
    kind="sketch"
    itemIcon="pen-tool"
    items={sketches}
    {folders}
    closed={project.closedFolders.sketches}
    active={item}
    empty="No sketches"
    onopen={(fileName) => onroute(fileName)}
    onnew={openNew}
    onnewfolder={(parent) => openNewFolder(ui.dialogs, project, "sketches", parent)}
    onrenamefolder={renameFolder}
    onrenameitem={renameItem}
    ondeleteitem={deleteOne}
    ondeletefolder={deleteFolderWithItems}
    onmove={move}
    onreport={(fileName, include) => void project.run((store) => store.setReportIncluded("sketch", fileName, include))}
  />
  <div class="ac-sketch-main">
    {#if item && item !== moving}
      {#key item}
        {#await project.store.readSketch(item) then doc}
          <SketchEditor {host} {project} {doc} onclose={() => onroute(null)} />
        {:catch}
          <p class="ac-warning">{isValidSketchPath(item) ? "That sketch no longer exists" : "Only .tldr sketches can be opened here."}</p>
        {/await}
      {/key}
    {:else if !item}
      <div class="ac-empty">
        <p><strong>No sketch open</strong></p>
        <p>Freeform diagrams are saved as .tldr files in the project folder.</p>
      </div>
    {/if}
  </div>
</div>

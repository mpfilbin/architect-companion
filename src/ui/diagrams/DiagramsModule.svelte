<script lang="ts">
  import { useDialogs } from "../ports";
  import { onDestroy, onMount } from "svelte";
  import { startersFor } from "../../domain/catalog";
  import { deleteFolder, deleteItem, moveToFolder, openNewFolder, openRenameFolder, openRenameItem } from "../components/folder-actions";
  import { isUnder } from "../../domain/folders";
  import { isInReport } from "../../domain/report-inclusion";
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  import DiagramEditor from "./DiagramEditor.svelte";
  import DiagramList from "./DiagramList.svelte";
  import { NewDiagramModal } from "./NewDiagramModal";

  let { host, project, item, onroute }: { host: WorkspaceHost; project: ProjectState; item: string | null; onroute: (item: string | null) => void } =
    $props();

  const ui = { dialogs: useDialogs(), confirmLeave: () => host.confirmLeave() };
  // svelte-ignore state_referenced_locally -- the component is remounted when the project changes
  const current = project.current;
  let diagrams = $derived(
    $current ? project.store.listDiagrams().map((diagram) => ({ ...diagram, included: isInReport($current.snapshot.meta.report, "diagram", diagram.fileName) })) : [],
  );
  let folders = $derived($current ? project.store.listFolders("diagrams") : []);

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
      move: (store) => store.moveDiagram(fileName, folder),
      setMoving: (next) => (moving = next),
      onroute,
    });
  }

  function renameFolder(folder: string): void {
    openRenameFolder({ ui, project, module: "diagrams", folder, active: () => item, setMoving: (next) => (moving = next), onroute });
  }

  /** What renaming and deleting need to know about this module's open item. */
  const opening = () => ({ ui, project, active: () => item, setMoving: (next: string | null) => (moving = next), onroute });
  const titleOf = (fileName: string) => diagrams.find((d) => d.fileName === fileName)?.title ?? fileName;

  function renameItem(fileName: string): void {
    openRenameItem({ ...opening(), noun: "diagram", fileName, title: titleOf(fileName), rename: (store, title) => store.renameDiagram(fileName, title) });
  }

  function deleteOne(fileName: string): void {
    void deleteItem({ ...opening(), noun: "diagram", fileName, title: titleOf(fileName), remove: (store) => store.deleteDiagram(fileName) });
  }

  function deleteFolderWithItems(folder: string): void {
    const count = diagrams.filter((d) => isUnder(d.fileName, folder)).length;
    void deleteFolder({ ...opening(), module: "diagrams", noun: "diagram", folder, count });
  }

  // The setting is a plain getter, not reactive; re-read it when the window regains focus (after settings).
  // svelte-ignore state_referenced_locally -- refreshed on window focus
  let krokiEnabled = $state(host.plugin.kroki.enabled);

  function onFocus(): void {
    krokiEnabled = host.plugin.kroki.enabled;
  }

  function openNew(folder = ""): void {
    new NewDiagramModal(
      host.app,
      async (title, type, starterId, chosen) => {
        const starters = startersFor(type);
        const starter = starters.find((entry) => entry.id === starterId) ?? starters[0];
        if (!starter) return false;
        const result = await project.run((store) => store.createDiagram(title, starter.type, starter.source, chosen));
        if (result.ok) onroute(result.value.fileName);
        return result.ok;
      },
      { folders: project.store.listFolders("diagrams"), folder },
    ).open();
  }

  let root: HTMLElement;
  // The window this module is in, which is not the main one when its tab has been moved to its own window.
  let ownWindow: Window | null = null;

  onMount(() => {
    ownWindow = root.ownerDocument.defaultView;
    ownWindow?.addEventListener("focus", onFocus);
    // svelte-ignore state_referenced_locally -- the "" route (from the New diagram command) is handled once
    if (item === "") {
      onroute(null);
      openNew();
    }
  });

  onDestroy(() => ownWindow?.removeEventListener("focus", onFocus));
</script>

<div class="ac-split ac-diagrams" bind:this={root}>
  <DiagramList
    {diagrams}
    {folders}
    closed={project.closedFolders.diagrams}
    active={item}
    onopen={(fileName) => onroute(fileName)}
    onnew={openNew}
    onnewfolder={(parent) => openNewFolder(ui.dialogs, project, "diagrams", parent)}
    onrenamefolder={renameFolder}
    onrenameitem={renameItem}
    ondeleteitem={deleteOne}
    ondeletefolder={deleteFolderWithItems}
    onmove={move}
    onreport={(fileName, include) => void project.run((store) => store.setReportIncluded("diagram", fileName, include))}
  />
  <div class="ac-diagram-main">
    {#if item && item !== moving}
      {#key item}
        {#await project.store.readDiagram(item) then doc}
          <DiagramEditor {host} {project} {doc} onclose={() => onroute(null)} />
        {:catch}
          <p class="ac-warning">That diagram no longer exists</p>
        {/await}
      {/key}
    {:else if !item}
      <div class="ac-empty">
        <p><strong>No diagram open</strong></p>
        <p>
          {krokiEnabled
            ? "Text diagrams render through Kroki. The source file in the project folder is what you keep."
            : "Mermaid renders here. Other diagram types render through Kroki, which is off; enable it in settings."}
        </p>
      </div>
    {/if}
  </div>
</div>

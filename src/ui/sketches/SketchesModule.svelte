<script lang="ts">
  import { Notice } from "obsidian";
  import { onDestroy, onMount } from "svelte";
  import { errorText } from "../../domain/errors";
  import { baseName, joinPath } from "../../domain/folders";
  import { sketchEngine, uniqueSketchBase, type SketchEngine } from "../../domain/sketches";
  import { excalidrawApi, type ExcalidrawApi } from "../../services/excalidraw";
  import FileList from "../components/FileList.svelte";
  import { moveToFolder, openNewFolder } from "../components/folder-actions";
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  import ExcalidrawSketch from "./ExcalidrawSketch.svelte";
  import { NewSketchModal } from "./NewSketchModal";
  import SketchEditor from "./SketchEditor.svelte";

  let { host, project, item, onroute }: { host: WorkspaceHost; project: ProjectState; item: string | null; onroute: (item: string | null) => void } =
    $props();

  // svelte-ignore state_referenced_locally -- the component is remounted when the project changes
  const current = project.current;
  let sketches = $derived($current ? project.store.listSketches() : []);
  let items = $derived(sketches.map((sketch) => ({ ...sketch, badge: sketch.engine === "excalidraw" ? "Excalidraw" : undefined })));
  let folders = $derived($current ? project.store.listFolders("sketches") : []);

  /** The open item while its file moves to another folder; its editor is closed until the route follows. */
  let moving = $state<string | null>(null);
  $effect(() => {
    if (item !== moving) moving = null;
  });

  function move(fileName: string, folder: string): void {
    void moveToFolder({
      host,
      project,
      fileName,
      folder,
      active: () => item,
      move: (store) => store.moveSketch(fileName, folder),
      setMoving: (next) => (moving = next),
      onroute,
    });
  }

  // Excalidraw can be enabled or disabled in settings; re-check when the window regains focus.
  // svelte-ignore state_referenced_locally -- refreshed on window focus
  let excalidraw = $state<ExcalidrawApi | null>(excalidrawApi(host.app));
  function onFocus(): void {
    excalidraw = excalidrawApi(host.app);
  }

  async function createExcalidraw(title: string, folder: string): Promise<boolean> {
    // The plugin may have been disabled since the dialog opened.
    excalidraw = excalidrawApi(host.app);
    if (!excalidraw?.canCreate) {
      new Notice("Excalidraw isn't available. Enable the Excalidraw plugin and try again.");
      return false;
    }
    let base: string;
    try {
      project.store.requireFolder("sketches", folder);
      base = uniqueSketchBase(title, (name) => project.store.sketchFile(joinPath(folder, name)) !== null);
    } catch (error) {
      new Notice(errorText(error));
      return false;
    }
    try {
      const path = await excalidraw.create(project.store.sketchFolder(folder), base);
      await project.run((store) => store.touchSketches());
      onroute(joinPath(folder, baseName(path)));
      return true;
    } catch (error) {
      new Notice(`Excalidraw couldn't create the sketch: ${errorText(error)}`);
      return false;
    }
  }

  function openNew(folder = ""): void {
    excalidraw = excalidrawApi(host.app);
    new NewSketchModal(
      host.app,
      async (title, engine: SketchEngine, chosen) => {
        if (engine === "excalidraw") return createExcalidraw(title, chosen);
        const result = await project.run((store) => store.createSketch(title, chosen));
        if (result.ok) onroute(result.value.fileName);
        return result.ok;
      },
      { excalidraw: excalidraw?.canCreate ?? false, folders: project.store.listFolders("sketches"), folder },
    ).open();
  }

  onMount(() => {
    window.addEventListener("focus", onFocus);
    // svelte-ignore state_referenced_locally -- the "" route (from the New sketch command) is handled once
    if (item === "") {
      onroute(null);
      openNew();
    }
  });

  onDestroy(() => window.removeEventListener("focus", onFocus));
</script>

<div class="ac-split ac-sketches">
  <FileList
    heading="Sketches"
    noun="sketch"
    kind="sketch"
    {items}
    {folders}
    closed={project.closedFolders.sketches}
    active={item}
    empty="No sketches"
    onopen={(fileName) => onroute(fileName)}
    onnew={openNew}
    onnewfolder={() => openNewFolder(host, project, "sketches")}
    onmove={move}
  />
  <div class="ac-sketch-main">
    {#if item && item !== moving}
      {#key item}
        {#if sketchEngine(item) === "excalidraw"}
          {#if project.store.sketchFile(item)}
            <ExcalidrawSketch {host} {project} fileName={item} {excalidraw} onclose={() => onroute(null)} />
          {:else}
            <p class="ac-warning">That sketch no longer exists</p>
          {/if}
        {:else}
          {#await project.store.readSketch(item) then doc}
            <SketchEditor {host} {project} {doc} onclose={() => onroute(null)} />
          {:catch}
            <p class="ac-warning">That sketch no longer exists</p>
          {/await}
        {/if}
      {/key}
    {:else if !item}
      <div class="ac-empty">
        <p><strong>No sketch open</strong></p>
        <p>Freeform diagrams are saved as .tldr files in the project folder.{excalidraw?.canCreate ? " With the Excalidraw plugin, you can also create Excalidraw drawings." : ""}</p>
      </div>
    {/if}
  </div>
</div>

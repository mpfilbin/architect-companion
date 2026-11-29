<script lang="ts">
  import { Notice } from "obsidian";
  import { onDestroy, onMount } from "svelte";
  import { errorText } from "../../domain/errors";
  import { sketchEngine, uniqueSketchBase, type SketchEngine } from "../../domain/sketches";
  import { excalidrawApi, type ExcalidrawApi } from "../../services/excalidraw";
  import FileList from "../components/FileList.svelte";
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

  // Excalidraw can be enabled or disabled in settings; re-check when the window regains focus.
  // svelte-ignore state_referenced_locally -- refreshed on window focus
  let excalidraw = $state<ExcalidrawApi | null>(excalidrawApi(host.app));
  function onFocus(): void {
    excalidraw = excalidrawApi(host.app);
  }

  async function createExcalidraw(title: string): Promise<boolean> {
    // The plugin may have been disabled since the dialog opened.
    excalidraw = excalidrawApi(host.app);
    if (!excalidraw?.canCreate) {
      new Notice("Excalidraw isn't available. Enable the Excalidraw plugin and try again.");
      return false;
    }
    let base: string;
    try {
      base = uniqueSketchBase(title, (name) => project.store.sketchFile(name) !== null);
    } catch (error) {
      new Notice(errorText(error));
      return false;
    }
    try {
      const path = await excalidraw.create(project.store.sketchFolder(), base);
      await project.run((store) => store.touchSketches());
      onroute(path.slice(path.lastIndexOf("/") + 1));
      return true;
    } catch (error) {
      new Notice(`Excalidraw couldn't create the sketch: ${errorText(error)}`);
      return false;
    }
  }

  function openNew(): void {
    excalidraw = excalidrawApi(host.app);
    new NewSketchModal(
      host.app,
      async (title, engine: SketchEngine) => {
        if (engine === "excalidraw") return createExcalidraw(title);
        const result = await project.run((store) => store.createSketch(title));
        if (result.ok) onroute(result.value.fileName);
        return result.ok;
      },
      { excalidraw: excalidraw?.canCreate ?? false },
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
  <FileList heading="Sketches" noun="sketch" kind="sketch" {items} active={item} empty="No sketches" onopen={(fileName) => onroute(fileName)} onnew={openNew} />
  <div class="ac-sketch-main">
    {#if item}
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
    {:else}
      <div class="ac-empty">
        <p><strong>No sketch open</strong></p>
        <p>Freeform diagrams are saved as .tldr files in the project folder.{excalidraw?.canCreate ? " With the Excalidraw plugin, you can also create Excalidraw drawings." : ""}</p>
      </div>
    {/if}
  </div>
</div>

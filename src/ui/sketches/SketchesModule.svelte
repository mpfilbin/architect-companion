<script lang="ts">
  import { onMount } from "svelte";
  import FileList from "../components/FileList.svelte";
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  import { NewSketchModal } from "./NewSketchModal";
  import SketchEditor from "./SketchEditor.svelte";

  let { host, project, item, onroute }: { host: WorkspaceHost; project: ProjectState; item: string | null; onroute: (item: string | null) => void } =
    $props();

  // svelte-ignore state_referenced_locally -- the component is remounted when the project changes
  const current = project.current;
  let sketches = $derived($current ? project.store.listSketches() : []);

  function openNew(): void {
    new NewSketchModal(host.app, async (title) => {
      const result = await project.run((store) => store.createSketch(title));
      if (result.ok) onroute(result.value.fileName);
      return result.ok;
    }).open();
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
  <FileList heading="Sketches" noun="sketch" kind="sketch" items={sketches} active={item} empty="No sketches" onopen={(fileName) => onroute(fileName)} onnew={openNew} />
  <div class="ac-sketch-main">
    {#if item}
      {#key item}
        {#await project.store.readSketch(item) then doc}
          <SketchEditor {host} {project} {doc} onclose={() => onroute(null)} />
        {:catch}
          <p class="ac-warning">That sketch no longer exists</p>
        {/await}
      {/key}
    {:else}
      <div class="ac-empty">
        <p><strong>No sketch open</strong></p>
        <p>Freeform diagrams are saved as .tldr files in the project folder.</p>
      </div>
    {/if}
  </div>
</div>

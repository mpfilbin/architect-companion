<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { startersFor } from "../../domain/catalog";
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  import DiagramEditor from "./DiagramEditor.svelte";
  import DiagramList from "./DiagramList.svelte";
  import { NewDiagramModal } from "./NewDiagramModal";

  let { host, project, item, onroute }: { host: WorkspaceHost; project: ProjectState; item: string | null; onroute: (item: string | null) => void } =
    $props();

  // svelte-ignore state_referenced_locally -- the component is remounted when the project changes
  const current = project.current;
  let diagrams = $derived($current ? project.store.listDiagrams() : []);

  // The setting is a plain getter, not reactive; re-read it when the window regains focus (after settings).
  // svelte-ignore state_referenced_locally -- refreshed on window focus
  let krokiEnabled = $state(host.plugin.kroki.enabled);

  function onFocus(): void {
    krokiEnabled = host.plugin.kroki.enabled;
  }

  function openNew(): void {
    new NewDiagramModal(host.app, async (title, type, starterId) => {
      const starters = startersFor(type);
      const starter = starters.find((entry) => entry.id === starterId) ?? starters[0];
      if (!starter) return false;
      const result = await project.run((store) => store.createDiagram(title, starter.type, starter.source));
      if (result.ok) onroute(result.value.fileName);
      return result.ok;
    }).open();
  }

  onMount(() => {
    window.addEventListener("focus", onFocus);
    // svelte-ignore state_referenced_locally -- the "" route (from the New diagram command) is handled once
    if (item === "") {
      onroute(null);
      openNew();
    }
  });

  onDestroy(() => window.removeEventListener("focus", onFocus));
</script>

<div class="ac-split ac-diagrams">
  <DiagramList {diagrams} active={item} onopen={(fileName) => onroute(fileName)} onnew={openNew} />
  <div class="ac-diagram-main">
    {#if item}
      {#key item}
        {#await project.store.readDiagram(item) then doc}
          <DiagramEditor {host} {project} {doc} onclose={() => onroute(null)} />
        {:catch}
          <p class="ac-warning">That diagram no longer exists</p>
        {/await}
      {/key}
    {:else}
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

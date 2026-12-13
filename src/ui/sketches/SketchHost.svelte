<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import type { MountStencilPanel, SketchIsland, SketchMenuActions } from "../../kernel/ports/SketchCanvas";
  import { useSketchCanvases } from "../ports";

  let {
    snapshot,
    licenseKey = "",
    onchange,
    onloaderror,
    onready,
    onselectionchange,
    onlicenseblocked,
    mountstencilpanel,
    menu,
  }: {
    snapshot: unknown | null;
    /** The user's tldraw license key; read once, when the editor mounts. */
    licenseKey?: string;
    onchange: (snapshot: unknown) => void;
    onloaderror: () => void;
    onready: (island: SketchIsland) => void;
    /** Called when the canvas selection becomes empty or non-empty. */
    onselectionchange?: (hasSelection: boolean) => void;
    /** Called when tldraw hides the editor for want of a valid license key. */
    onlicenseblocked?: () => void;
    /** Fills the editor's stencil panel; without it the editor has no Stencils button. */
    mountstencilpanel?: MountStencilPanel;
    /** What the editor's menu offers besides tldraw's own entries: Export and Delete. */
    menu?: SketchMenuActions;
  } = $props();

  const canvases = useSketchCanvases();

  let el: HTMLDivElement | null = null;
  let island: SketchIsland | null = null;

  onMount(() => {
    if (!el) return;
    // svelte-ignore state_referenced_locally -- the snapshot and key are read once at mount; later reloads go through island.update
    island = canvases.mount(el, { snapshot, licenseKey, onChange: onchange, onLoadError: onloaderror, onSelectionChange: (has) => onselectionchange?.(has), onLicenseBlocked: () => onlicenseblocked?.(), mountStencilPanel: mountstencilpanel, menu, layers: true });
    onready(island);
  });

  onDestroy(() => {
    island?.unmount();
    island = null;
  });
</script>

<div class="ac-sketch-host" bind:this={el}></div>

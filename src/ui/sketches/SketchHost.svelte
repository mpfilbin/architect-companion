<script lang="ts">
  import type { App, EventRef } from "obsidian";
  import { onDestroy, onMount } from "svelte";
  import { mountSketch, type ColorScheme, type SketchIsland } from "./react/mountSketch";

  let {
    app,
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
    app: App;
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
    mountstencilpanel?: (el: HTMLElement) => () => void;
    /** What the editor's menu offers besides tldraw's own entries: Export and Delete. */
    menu?: { onExport: () => void; onDelete: () => void };
  } = $props();

  let el: HTMLDivElement | null = null;
  let island: SketchIsland | null = null;
  let themeRef: EventRef | null = null;

  function scheme(): ColorScheme {
    return document.body.classList.contains("theme-dark") ? "dark" : "light";
  }

  onMount(() => {
    if (!el) return;
    // svelte-ignore state_referenced_locally -- the snapshot and key are read once at mount; later reloads go through island.update
    island = mountSketch(el, { snapshot, licenseKey, colorScheme: scheme(), onChange: onchange, onLoadError: onloaderror, onSelectionChange: (has) => onselectionchange?.(has), onLicenseBlocked: () => onlicenseblocked?.(), mountStencilPanel: mountstencilpanel, menu, layers: true });
    onready(island);
    themeRef = app.workspace.on("css-change", () => island?.update({ colorScheme: scheme() }));
  });

  onDestroy(() => {
    if (themeRef) app.workspace.offref(themeRef);
    themeRef = null;
    island?.unmount();
    island = null;
  });
</script>

<div class="ac-sketch-host" bind:this={el}></div>

<script lang="ts">
  import { Notice } from "obsidian";
  import { mount, onDestroy, onMount, unmount } from "svelte";
  import { errorText } from "../../domain/errors";
  import type { SketchDoc } from "../../domain/sketches";
  import type { WorkspaceHost } from "../host";
  import { ConfirmModal, confirmAction } from "../modals/ConfirmModal";
  import { saveOutsideVault, type ExportDestination } from "../modals/export-destination";
  import { ExportFormatModal } from "../modals/ExportFormatModal";
  import { resolveSaveOutside } from "../../services/save-outside";
  import type { ProjectState } from "../state";
  import { placeStencil, STENCIL_DRAG_TYPE } from "./place-stencil";
  import type { SketchIsland } from "./react/mountSketch";
  import { SKETCH_REPLACE_MESSAGE, SketchEditorModel } from "./sketch-editor";
  import SketchHost from "./SketchHost.svelte";
  import StencilPanel from "./StencilPanel.svelte";

  type SketchFormat = "svg" | "png" | "png-transparent";

  let { host, project, doc, onclose }: { host: WorkspaceHost; project: ProjectState; doc: SketchDoc; onclose: () => void } = $props();

  let island = $state.raw<SketchIsland | null>(null);
  let hasSelection = $state(false);
  let unlicensed = $state(false);
  // svelte-ignore state_referenced_locally -- the editor is remounted per file by its parent
  const model = new SketchEditorModel({
    project,
    doc,
    onclose,
    guard: host.guard,
    onreload: (snapshot) => island?.update({ snapshot }),
    confirmReplace: () => confirmAction(host.app, { title: "Replace this sketch?", message: SKETCH_REPLACE_MESSAGE, confirmText: "Replace" }),
  });
  const { conflict, problem, blocked } = model;

  onMount(() => model.start());
  onDestroy(() => model.stop());

  const SUFFIX: Record<SketchFormat, string> = { svg: ".svg", png: ".png", "png-transparent": ".transparent.png" };

  const saveOutside = resolveSaveOutside();

  async function exportAs(format: SketchFormat, destination: ExportDestination): Promise<boolean> {
    if (!island) return false;
    const relative = `sketches/exports/${doc.fileName}${SUFFIX[format]}`;
    const outside = destination === "outside" && saveOutside !== null;
    if (!outside && project.store.exportExists(relative)) {
      const replace = await confirmAction(host.app, { title: "Replace the existing export?", message: `${relative} already exists.`, confirmText: "Replace" });
      if (!replace) return false;
    }
    let data: string | ArrayBuffer | null;
    try {
      data = format === "svg" ? await island.exportSvg() : await island.exportPng(format === "png-transparent");
    } catch (error) {
      // tldraw can fail on a very large drawing or a missing font; say so, and keep the dialog open to try again.
      new Notice(`Could not export the sketch: ${errorText(error)}`);
      return false;
    }
    if (data === null) {
      new Notice("Draw something before exporting.");
      return false;
    }
    if (outside) return saveOutsideVault(saveOutside, { name: relative, data });
    const result = await project.run((store) => store.writeExport(relative, data));
    if (result.ok) new Notice("Sketch exported");
    return result.ok;
  }

  /** The stencil panel lives inside tldraw: the editor gives an element there, and Svelte fills it. */
  function mountStencilPanel(target: HTMLElement): () => void {
    const panel = mount(StencilPanel, {
      target,
      props: {
        app: host.app,
        store: host.plugin.stencils,
        get island() {
          return island;
        },
        get hasSelection() {
          return hasSelection;
        },
      },
    });
    return () => void unmount(panel);
  }

  const overStencilPanel = (event: DragEvent): boolean => event.target instanceof Element && event.target.closest(".ac-stencil-slot") !== null;

  /** A stencil dragged from the panel and dropped on the editor; anything else is left to tldraw. */
  async function dropStencil(event: DragEvent): Promise<void> {
    if (!event.dataTransfer?.types.includes(STENCIL_DRAG_TYPE)) return;
    event.preventDefault();
    event.stopPropagation();
    if (overStencilPanel(event)) return;
    let reference: unknown;
    try {
      reference = JSON.parse(event.dataTransfer.getData(STENCIL_DRAG_TYPE));
    } catch {
      return;
    }
    if (typeof reference !== "object" || reference === null) return;
    const { group, id } = reference as { group?: unknown; id?: unknown };
    const found = (await host.plugin.stencils.groups()).find((entry) => entry.name === group)?.items.find((entry) => entry.id === id);
    if (found && !(await placeStencil(island, found, { x: event.clientX, y: event.clientY }))) new Notice("Could not place that stencil.");
  }

  function allowStencilDrop(event: DragEvent): void {
    if (!event.dataTransfer?.types.includes(STENCIL_DRAG_TYPE)) return;
    // Stopped even over the panel, or tldraw would accept the drop and pass it to the canvas underneath.
    event.stopPropagation();
    if (!overStencilPanel(event)) event.preventDefault();
  }

  function openExport(): void {
    new ExportFormatModal<SketchFormat>(host.app, {
      title: "Export sketch",
      help: "sketch.format",
      formats: [
        { id: "svg", label: "SVG (vector)" },
        { id: "png", label: "PNG (white background)" },
        { id: "png-transparent", label: "PNG (transparent)" },
      ],
      saveOutside: saveOutside !== null,
      onsubmit: exportAs,
    }).open();
  }

  function confirmDelete(): void {
    new ConfirmModal(
      host.app,
      { title: "Delete this sketch?", message: "The sketch file will be removed from the project folder.", confirmText: "Delete" },
      () => void model.remove(),
    ).open();
  }
</script>

<div class="ac-sketch-editor">
  <div class="ac-module-header">
    <button class="clickable-icon" aria-label="All sketches" onclick={() => onclose()}>←</button>
    <h2>{doc.title}</h2>
  </div>

  {#if $problem}<div class="ac-callout ac-callout-orange ac-sketch-problem">{$problem}</div>{/if}
  {#if unlicensed}
    <div class="ac-callout ac-callout-red ac-sketch-unlicensed" role="alert">
      tldraw hid the canvas because it has no valid license key. Add one under Settings → Architect Companion → Sketches, then reopen this sketch. The sketch is still saved in its file.
    </div>
  {/if}
  {#if $blocked}
    <div class="ac-callout ac-callout-red ac-sketch-blocked">
      <span>Changes to this sketch aren't being saved.</span>
      <button class="ac-save-anyway" onclick={() => model.saveAnyway()}>Save anyway</button>
    </div>
  {/if}
  {#if $conflict !== null}
    <div class="ac-banner" role="alert">
      <span>This sketch changed on disk while you were editing.</span>
      <button class="ac-reload" onclick={() => model.reloadFromDisk()}>Reload (discard my edits)</button>
      <button class="ac-keep" onclick={() => model.keepEditing()}>Keep editing</button>
    </div>
  {/if}

  <div class="ac-sketch-canvas" ondragovercapture={allowStencilDrop} ondropcapture={dropStencil} role="presentation">
    <SketchHost
      app={host.app}
      snapshot={doc.snapshot}
      licenseKey={host.plugin.settings.tldrawLicenseKey}
      onchange={(snapshot) => model.changed(snapshot)}
      onloaderror={() => model.loadFailed()}
      onready={(ready) => (island = ready)}
      onselectionchange={(has) => (hasSelection = has)}
      onlicenseblocked={() => (unlicensed = true)}
      mountstencilpanel={mountStencilPanel}
      menu={{ onExport: openExport, onDelete: confirmDelete }}
    />
  </div>
</div>

<script lang="ts">
  import { useWorkspace } from "../workspace";
  import { getAllContexts, mount, onDestroy, onMount, unmount } from "svelte";
  import { errorText } from "../../domain/errors";
  import type { SketchDoc } from "../../domain/sketches";
  import type { SketchIsland } from "../../kernel/ports/SketchCanvas";
  import type { DiagramExportFormat, ExportDestination } from "../../kernel/ports/Dialogs";
  import { useDialogs, useNotifier, useSettings, useStencils } from "../ports";
  import { saveOutsideVault } from "../save-outside-vault";
  import { resolveSaveOutside } from "../../services/save-outside";
  import type { ProjectState } from "../state";
  import { placeStencil, STENCIL_DRAG_TYPE } from "./place-stencil";
  import { SKETCH_REPLACE_MESSAGE, SketchEditorModel } from "./sketch-editor";
  import SketchHost from "./SketchHost.svelte";
  import StencilPanel from "./StencilPanel.svelte";

  let { project, doc, onclose }: { project: ProjectState; doc: SketchDoc; onclose: () => void } = $props();
  const workspace = useWorkspace();

  const dialogs = useDialogs();
  const stencils = useStencils();
  const notifier = useNotifier();
  const settings = useSettings();
  const contexts = getAllContexts();

  let island = $state.raw<SketchIsland | null>(null);
  let hasSelection = $state(false);
  let unlicensed = $state(false);
  // svelte-ignore state_referenced_locally -- the editor is remounted per file by its parent
  const model = new SketchEditorModel({
    project,
    doc,
    onclose,
    guard: workspace.guard,
    onreload: (snapshot) => island?.update({ snapshot }),
    confirmReplace: () => dialogs.confirm({ title: "Replace this sketch?", message: SKETCH_REPLACE_MESSAGE, confirmText: "Replace" }),
    notify: (message) => notifier.notify(message),
  });
  const { conflict, problem, blocked } = model;

  onMount(() => model.start());
  onDestroy(() => model.stop());

  const SUFFIX: Record<DiagramExportFormat, string> = { svg: ".svg", png: ".png", "png-transparent": ".transparent.png" };

  const saveOutside = resolveSaveOutside();

  async function exportAs(format: DiagramExportFormat, destination: ExportDestination): Promise<boolean> {
    if (!island) return false;
    const relative = `sketches/exports/${doc.fileName}${SUFFIX[format]}`;
    const outside = destination === "outside" && saveOutside !== null;
    if (!outside && project.store.exportExists(relative)) {
      const replace = await dialogs.confirm({ title: "Replace the existing export?", message: `${relative} already exists.`, confirmText: "Replace" });
      if (!replace) return false;
    }
    let data: string | ArrayBuffer | null;
    try {
      data = format === "svg" ? await island.exportSvg() : await island.exportPng(format === "png-transparent");
    } catch (error) {
      // tldraw can fail on a very large drawing or a missing font; say so, and keep the dialog open to try again.
      notifier.notify(`Could not export the sketch: ${errorText(error)}`);
      return false;
    }
    if (data === null) {
      notifier.notify("Draw something before exporting.");
      return false;
    }
    if (outside) return saveOutsideVault(saveOutside, { name: relative, data }, notifier);
    const result = await project.run((store) => store.writeExport(relative, data));
    if (result.ok) notifier.notify("Sketch exported");
    return result.ok;
  }

  /** The stencil panel lives inside tldraw: the editor gives an element there, and Svelte fills it. */
  function mountStencilPanel(target: HTMLElement): () => void {
    const panel = mount(StencilPanel, {
      target,
      context: contexts,
      props: {
        store: stencils,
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
    const found = (await stencils.groups()).find((entry) => entry.name === group)?.items.find((entry) => entry.id === id);
    if (found && !(await placeStencil(island, found, { x: event.clientX, y: event.clientY }))) notifier.notify("Could not place that stencil.");
  }

  function allowStencilDrop(event: DragEvent): void {
    if (!event.dataTransfer?.types.includes(STENCIL_DRAG_TYPE)) return;
    // Stopped even over the panel, or tldraw would accept the drop and pass it to the canvas underneath.
    event.stopPropagation();
    if (!overStencilPanel(event)) event.preventDefault();
  }

  function openExport(): void {
    dialogs.exportSketch({ saveOutside: saveOutside !== null, onsubmit: exportAs });
  }

  async function confirmDelete(): Promise<void> {
    const confirmed = await dialogs.confirm({ title: "Delete this sketch?", message: "The sketch file will be removed from the project folder.", confirmText: "Delete" });
    if (confirmed) await model.remove();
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
      snapshot={doc.snapshot}
      licenseKey={settings.settings.tldrawLicenseKey}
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

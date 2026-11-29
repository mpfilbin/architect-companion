<script lang="ts">
  import { Notice } from "obsidian";
  import { errorText } from "../../domain/errors";
  import { sketchTitle } from "../../domain/sketches";
  import { excalidrawApi, type ExcalidrawApi } from "../../services/excalidraw";
  import type { WorkspaceHost } from "../host";
  import { ConfirmModal, confirmAction } from "../modals/ConfirmModal";
  import { ExportFormatModal } from "../modals/ExportFormatModal";
  import type { ProjectState } from "../state";

  type SketchFormat = "svg" | "png" | "png-transparent";

  /** An Excalidraw sketch: edited in Excalidraw's own tab; exported and deleted from here. */
  let {
    host,
    project,
    fileName,
    excalidraw,
    onclose,
  }: { host: WorkspaceHost; project: ProjectState; fileName: string; excalidraw: ExcalidrawApi | null; onclose: () => void } = $props();

  const SUFFIX: Record<SketchFormat, string> = { svg: ".svg", png: ".png", "png-transparent": ".transparent.png" };

  async function openInExcalidraw(): Promise<void> {
    const file = project.store.sketchFile(fileName);
    const api = excalidrawApi(host.app);
    if (!file || !api) return;
    try {
      await api.open(file);
    } catch (error) {
      new Notice(errorText(error));
    }
  }

  async function exportAs(format: SketchFormat): Promise<boolean> {
    const file = project.store.sketchFile(fileName);
    const api = excalidrawApi(host.app);
    if (!file || !api?.canExport) return false;
    const relative = `sketches/exports/${fileName}${SUFFIX[format]}`;
    if (project.store.exportExists(relative)) {
      const replace = await confirmAction(host.app, { title: "Replace the existing export?", message: `${relative} already exists.`, confirmText: "Replace" });
      if (!replace) return false;
    }
    let data: string | ArrayBuffer;
    try {
      data = format === "svg" ? await api.exportSvg(file) : await api.exportPng(file, format === "png-transparent");
    } catch (error) {
      new Notice(`Excalidraw couldn't export the sketch: ${errorText(error)}`);
      return false;
    }
    const result = await project.run((store) => store.writeExport(relative, data));
    if (result.ok) new Notice("Sketch exported");
    return result.ok;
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
      onsubmit: exportAs,
    }).open();
  }

  function confirmDelete(): void {
    new ConfirmModal(
      host.app,
      { title: "Delete this sketch?", message: "The sketch file will be removed from the project folder.", confirmText: "Delete" },
      async () => {
        const result = await project.run((store) => store.deleteSketch(fileName));
        if (result.ok) onclose();
      },
    ).open();
  }
</script>

<div class="ac-sketch-editor ac-excalidraw-sketch">
  <div class="ac-module-header">
    <button class="clickable-icon" aria-label="All sketches" onclick={() => onclose()}>←</button>
    <h2>{sketchTitle(fileName)}</h2>
    <span class="ac-badge ac-badge-purple ac-badge-plain">Excalidraw</span>
    <span class="ac-spacer"></span>
    <div class="ac-actions">
      {#if excalidraw?.canExport}<button class="ac-export" onclick={openExport}>Export</button>{/if}
      <button class="mod-warning ac-delete" onclick={confirmDelete}>Delete</button>
    </div>
  </div>
  {#if excalidraw}
    <div class="ac-excalidraw-open">
      <p>This sketch is edited in Excalidraw.</p>
      <button class="mod-cta ac-open-excalidraw" onclick={openInExcalidraw}>Open in Excalidraw</button>
    </div>
  {:else}
    <div class="ac-callout ac-callout-orange">Install or enable the Excalidraw plugin to edit or export this sketch.</div>
  {/if}
</div>

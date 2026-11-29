<script lang="ts">
  import { Notice } from "obsidian";
  import { onDestroy, onMount } from "svelte";
  import type { SketchDoc } from "../../domain/sketches";
  import type { WorkspaceHost } from "../host";
  import { ConfirmModal, confirmAction } from "../modals/ConfirmModal";
  import { ExportFormatModal } from "../modals/ExportFormatModal";
  import type { ProjectState } from "../state";
  import type { SketchIsland } from "./react/mountSketch";
  import { SKETCH_REPLACE_MESSAGE, SketchEditorModel } from "./sketch-editor";
  import SketchHost from "./SketchHost.svelte";

  type SketchFormat = "svg" | "png" | "png-transparent";

  let { host, project, doc, onclose }: { host: WorkspaceHost; project: ProjectState; doc: SketchDoc; onclose: () => void } = $props();

  let island: SketchIsland | null = null;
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

  async function exportAs(format: SketchFormat): Promise<boolean> {
    if (!island) return false;
    const relative = `sketches/exports/${doc.fileName}${SUFFIX[format]}`;
    if (project.store.exportExists(relative)) {
      const replace = await confirmAction(host.app, { title: "Replace the existing export?", message: `${relative} already exists.`, confirmText: "Replace" });
      if (!replace) return false;
    }
    const data = format === "svg" ? await island.exportSvg() : await island.exportPng(format === "png-transparent");
    if (data === null) {
      new Notice("Draw something before exporting.");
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
      () => void model.remove(),
    ).open();
  }
</script>

<div class="ac-sketch-editor">
  <div class="ac-module-header">
    <button class="clickable-icon" aria-label="All sketches" onclick={() => onclose()}>←</button>
    <h2>{doc.title}</h2>
    <span class="ac-spacer"></span>
    <div class="ac-actions">
      <button class="ac-export" onclick={openExport}>Export</button>
      <button class="mod-warning ac-delete" onclick={confirmDelete}>Delete</button>
    </div>
  </div>

  {#if $problem}<div class="ac-callout ac-callout-orange ac-sketch-problem">{$problem}</div>{/if}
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

  <SketchHost
    app={host.app}
    snapshot={doc.snapshot}
    licenseKey={host.plugin.settings.tldrawLicenseKey}
    onchange={(snapshot) => model.changed(snapshot)}
    onloaderror={() => model.loadFailed()}
    onready={(ready) => (island = ready)}
  />
</div>

<script lang="ts">
  import { Notice } from "obsidian";
  import { onDestroy, onMount } from "svelte";
  import { diagramTypeLabel } from "../../domain/catalog";
  import { errorText } from "../../domain/errors";
  import type { DiagramDoc } from "../../domain/diagrams";
  import { diagramExport, type DiagramFormat } from "../../services/diagram-export";
  import type { WorkspaceHost } from "../host";
  import { ConfirmModal, confirmAction } from "../modals/ConfirmModal";
  import { openInNewTab } from "../obsidian-actions";
  import type { ProjectState } from "../state";
  import DiagramPreview from "./DiagramPreview.svelte";
  import { DiagramEditorModel } from "./diagram-editor";
  import { ExportDiagramModal } from "./ExportDiagramModal";
  import { excalidrawPluginInstalled } from "./excalidraw";

  let { host, project, doc, onclose }: { host: WorkspaceHost; project: ProjectState; doc: DiagramDoc; onclose: () => void } = $props();

  // svelte-ignore state_referenced_locally -- the editor is remounted per file by its parent
  const model = new DiagramEditorModel({ project, doc, onclose, guard: host.guard });
  const { source, conflict } = model;
  // svelte-ignore state_referenced_locally -- fixed for the life of the editor
  const canOpenExcalidraw = doc.type === "excalidraw" && excalidrawPluginInstalled(host.app);

  onMount(() => model.start());
  onDestroy(() => model.stop());

  function onInput(event: Event): void {
    model.edit((event.currentTarget as HTMLTextAreaElement).value);
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key !== "Tab" || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    const el = event.currentTarget as HTMLTextAreaElement;
    el.setRangeText("  ", el.selectionStart, el.selectionEnd, "end");
    model.edit(el.value);
  }

  async function exportAs(format: DiagramFormat): Promise<boolean> {
    model.flush();
    const relative = `diagrams/exports/${doc.fileName.replace(/\.[^.]+$/, "")}.${format}`;
    if (project.store.exportExists(relative)) {
      const replace = await confirmAction(host.app, { title: "Replace the existing export?", message: `${relative} already exists.`, confirmText: "Replace" });
      if (!replace) return false;
    }
    let data: ArrayBuffer | string;
    try {
      data = await diagramExport(host.plugin.kroki, doc.type, $source, format);
    } catch (error) {
      new Notice(errorText(error));
      return false;
    }
    const result = await project.run((store) => store.writeExport(relative, data));
    if (result.ok) new Notice("Diagram exported");
    return result.ok;
  }

  function openExport(): void {
    new ExportDiagramModal(host.app, exportAs).open();
  }

  function confirmDelete(): void {
    new ConfirmModal(
      host.app,
      { title: "Delete this diagram?", message: "The source file will be removed from the project folder.", confirmText: "Delete" },
      () => void model.remove(),
    ).open();
  }

  function openExcalidraw(): void {
    const file = project.store.diagramFile(doc.fileName);
    if (file) void openInNewTab(host.app, file);
  }
</script>

<div class="ac-module-header">
  <button class="clickable-icon" aria-label="All diagrams" onclick={() => onclose()}>←</button>
  <h2>{doc.title}</h2>
  <span class="ac-muted">{diagramTypeLabel(doc.type)}</span>
  <span class="ac-spacer"></span>
  <div class="ac-actions">
    {#if canOpenExcalidraw}<button class="ac-open-excalidraw" onclick={openExcalidraw}>Open in Excalidraw</button>{/if}
    <button class="ac-export" onclick={openExport}>Export</button>
    <button class="mod-warning ac-delete" onclick={confirmDelete}>Delete</button>
  </div>
</div>

{#if $conflict !== null}
  <div class="ac-banner" role="alert">
    <span>This diagram changed on disk while you were editing.</span>
    <button class="ac-reload" onclick={() => model.reloadFromDisk()}>Reload (discard my edits)</button>
    <button class="ac-keep" onclick={() => model.keepEditing()}>Keep editing</button>
  </div>
{/if}

<div class="ac-diagram-editor">
  <textarea class="ac-source" spellcheck="false" aria-label="Diagram source" value={$source} oninput={onInput} onkeydown={onKeydown}></textarea>
  <DiagramPreview {host} type={doc.type} source={$source} />
</div>

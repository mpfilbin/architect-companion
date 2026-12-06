<script lang="ts">
  import { Notice } from "obsidian";
  import { onDestroy, onMount } from "svelte";
  import { get } from "svelte/store";
  import { diagramTypeLabel } from "../../domain/catalog";
  import { errorText } from "../../domain/errors";
  import type { DiagramDoc } from "../../domain/diagrams";
  import { diagramExport, diagramExportPath, type DiagramFormat } from "../../services/diagram-export";
  import type { WorkspaceHost } from "../host";
  import { ConfirmModal, confirmAction } from "../modals/ConfirmModal";
  import { saveOutsideVault, type ExportDestination } from "../modals/export-destination";
  import MenuBar from "../components/MenuBar.svelte";
  import type { MenuSpec } from "../components/menu-bar";
  import { resolveSaveOutside } from "../../services/save-outside";
  import type { ProjectState } from "../state";
  import DiagramPreview from "./DiagramPreview.svelte";
  import { DiagramEditorModel } from "./diagram-editor";
  import { ExportDiagramModal } from "./ExportDiagramModal";
  import SourceEditor from "./SourceEditor.svelte";
  import { validateAndFormat, type ValidateFormatResult } from "./validate-format";

  let { host, project, doc, onclose }: { host: WorkspaceHost; project: ProjectState; doc: DiagramDoc; onclose: () => void } = $props();

  // svelte-ignore state_referenced_locally -- the editor is remounted per file by its parent
  const model = new DiagramEditorModel({ project, doc, onclose, guard: host.guard });
  const { source, conflict } = model;

  /** How long a success message stays; warnings and errors stay until the source changes. */
  const SUCCESS_MESSAGE_MS = 4000;
  let checking = $state(false);
  let checked = $state<ValidateFormatResult | null>(null);
  let destroyed = false;

  $effect(() => {
    if (checked?.tone !== "green") return;
    const timer = setTimeout(() => (checked = null), SUCCESS_MESSAGE_MS);
    return () => clearTimeout(timer);
  });

  onMount(() => model.start());
  onDestroy(() => {
    destroyed = true;
    model.stop();
  });

  async function validate(): Promise<void> {
    const text = get(model.source);
    checking = true;
    checked = null;
    try {
      const result = await validateAndFormat(host.plugin.kroki, doc.type, text);
      // The result describes the text that was checked: drop it if the user has typed since.
      if (destroyed || get(model.source) !== text) return;
      if (result.text !== text) model.edit(result.text);
      checked = result;
    } catch (error) {
      new Notice(errorText(error));
    } finally {
      checking = false;
    }
  }

  const saveOutside = resolveSaveOutside();

  async function exportAs(format: DiagramFormat, destination: ExportDestination): Promise<boolean> {
    model.flush();
    const relative = diagramExportPath(doc.fileName, format);
    const outside = destination === "outside" && saveOutside !== null;
    if (!outside && project.store.exportExists(relative)) {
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
    if (outside) return saveOutsideVault(saveOutside, { name: relative, data });
    const result = await project.run((store) => store.writeExport(relative, data));
    if (result.ok) new Notice("Diagram exported");
    return result.ok;
  }

  function openExport(): void {
    new ExportDiagramModal(host.app, doc.type, exportAs, saveOutside !== null).open();
  }

  function confirmDelete(): void {
    new ConfirmModal(
      host.app,
      { title: "Delete this diagram?", message: "The source file will be removed from the project folder.", confirmText: "Delete" },
      () => void model.remove(),
    ).open();
  }

  let menus = $derived<MenuSpec[]>([
    {
      id: "diagram",
      label: "Diagram",
      entries: [
        { label: "Export…", icon: "download", onselect: openExport },
        "separator",
        { label: "Delete diagram…", icon: "trash-2", warning: true, onselect: confirmDelete },
      ],
    },
    {
      id: "tools",
      label: "Tools",
      entries: [{ label: "Validate & format", icon: "check", disabled: checking, onselect: () => void validate() }],
    },
  ]);
</script>

<div class="ac-module-header">
  <button class="clickable-icon" aria-label="All diagrams" onclick={() => onclose()}>←</button>
  <h2>{doc.title}</h2>
  <span class="ac-muted">{diagramTypeLabel(doc.type)}</span>
</div>

<MenuBar label="Diagram menu" {menus}>
  {#if checking}<span class="ac-muted ac-menubar-status" role="status">Validating…</span>{/if}
</MenuBar>

{#if $conflict !== null}
  <div class="ac-banner" role="alert">
    <span>This diagram changed on disk while you were editing.</span>
    <button class="ac-reload" onclick={() => model.reloadFromDisk()}>Reload (discard my edits)</button>
    <button class="ac-keep" onclick={() => model.keepEditing()}>Keep editing</button>
  </div>
{/if}

{#if checked && checked.text === $source}
  <div class="ac-callout ac-callout-{checked.tone} ac-check-result" role={checked.tone === "red" ? "alert" : "status"}>{checked.message}</div>
{/if}

<div class="ac-diagram-editor">
  <SourceEditor text={$source} type={doc.type} onchange={(text) => model.edit(text)} />
  <DiagramPreview {host} type={doc.type} source={$source} />
</div>

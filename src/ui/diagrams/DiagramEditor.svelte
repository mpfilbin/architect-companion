<script lang="ts">
  import { useWorkspace } from "../workspace";
  import { onDestroy, onMount } from "svelte";
  import { get } from "svelte/store";
  import { diagramTypeLabel } from "../../domain/catalog";
  import { errorLine } from "../../domain/diagram-errors";
  import { errorText } from "../../domain/errors";
  import type { DiagramDoc } from "../../domain/diagrams";
  import { copyDiagram, type CopyFormat } from "../../services/diagram-copy";
  import { diagramExport, diagramExportPath, type DiagramFormat } from "../../services/diagram-export";
  import { DEFAULT_SHARE, shareAfterKey, shareAtPointer } from "../../domain/diagram-layout";
  import type { DiagramEditorLayout } from "../../settings";
  import type { ExportDestination } from "../../kernel/ports/Dialogs";
  import { saveOutsideVault } from "../save-outside-vault";
  import { useDialogs, useDiagramRenderer, useNotifier, useSettings } from "../ports";
  import MenuBar from "../components/MenuBar.svelte";
  import type { MenuSpec } from "../components/menu-bar";
  import { resolveSaveOutside } from "../../services/save-outside";
  import type { ProjectState } from "../state";
  import DiagramPreview from "./DiagramPreview.svelte";
  import { DiagramEditorModel } from "./diagram-editor";
  import SourceEditor from "./SourceEditor.svelte";
  import { formatSource, validateDiagram, type DiagramToolResult } from "./validate-format";

  let { project, doc, onclose }: { project: ProjectState; doc: DiagramDoc; onclose: () => void } = $props();
  const workspace = useWorkspace();

  const dialogs = useDialogs();
  const notifier = useNotifier();
  const renderer = useDiagramRenderer();
  const settings = useSettings();
  // svelte-ignore state_referenced_locally -- the editor is remounted per file by its parent
  const model = new DiagramEditorModel({ project, doc, onclose, guard: workspace.guard, notify: (message) => notifier.notify(message) });
  const { source, conflict, reloads } = model;

  /** How long a success message stays; warnings and errors stay until the source changes. */
  const SUCCESS_MESSAGE_MS = 4000;
  let checking = $state(false);
  let outcome = $state<DiagramToolResult | null>(null);
  /** The line Validate found wrong, when it says. */
  let outcomeLine = $derived(outcome?.tone === "red" ? errorLine(outcome.message, outcome.text.split("\n").length) : null);
  let sourceEditor = $state<ReturnType<typeof SourceEditor> | null>(null);
  let destroyed = false;

  $effect(() => {
    if (outcome?.tone !== "green") return;
    const timer = setTimeout(() => (outcome = null), SUCCESS_MESSAGE_MS);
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
    outcome = null;
    try {
      const result = await validateDiagram(renderer.kroki, doc.type, text);
      // The result describes the text that was checked: drop it if the user has typed since.
      if (destroyed || get(model.source) !== text) return;
      outcome = result;
      // Valid clears the mark; an error that names no line leaves the preview's mark alone.
      if (result.tone === "green" || outcomeLine !== null) sourceEditor?.markErrorLine(outcomeLine);
    } catch (error) {
      notifier.notify(errorText(error));
    } finally {
      checking = false;
    }
  }

  /** Lays the source out again; the message shows until the source changes. */
  async function format(): Promise<void> {
    const text = get(model.source);
    checking = true;
    outcome = null;
    try {
      const result = await formatSource(renderer.kroki, doc.type, text);
      // The result is for the text that was checked: drop it if the user has typed since.
      if (destroyed || get(model.source) !== text) return;
      if (result.text !== text) model.edit(result.text);
      outcome = result;
    } catch (error) {
      notifier.notify(errorText(error));
    } finally {
      checking = false;
    }
  }

  // Seeded from the saved choice; the settings object is not reactive, so the layout is tracked here too.
  // svelte-ignore state_referenced_locally -- the editor is remounted per file by its parent
  let layout = $state<DiagramEditorLayout>(settings.settings.diagramEditorLayout);

  /** Moves the source beside or below the diagram, for every diagram from now on. */
  function setLayout(next: DiagramEditorLayout): void {
    if (next === layout) return;
    layout = next;
    settings.settings.diagramEditorLayout = next;
    keepSettings();
  }

  // How much of the editor the source takes in each layout; tracked here too, as the settings object is not reactive.
  // svelte-ignore state_referenced_locally -- the editor is remounted per file by its parent
  let split = $state({ ...settings.settings.diagramEditorSplit });
  let share = $derived(split[layout]);
  /** The diagram's share, rounded so the style does not carry floating-point tails such as 0.30000000000000004. */
  let rest = $derived(Math.round((1 - share) * 1000) / 1000);
  let dragging = $state(false);
  let area: HTMLDivElement;

  /** Saves the settings; a failure is said, not left as an unhandled rejection. */
  function keepSettings(): void {
    settings.saveSettings().catch((error) => notifier.notify(`Could not save the setting: ${errorText(error)}`));
  }

  function rememberSplit(): void {
    settings.settings.diagramEditorSplit = { ...split };
    keepSettings();
  }

  /** Where the divider was when the drag began, so a click that did not move it saves nothing. */
  let dragFrom = 0;

  function startDrag(event: PointerEvent): void {
    if (event.button !== 0) return;
    dragFrom = share;
    dragging = true;
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    event.preventDefault();
  }

  function dragDivider(event: PointerEvent): void {
    if (dragging) split[layout] = shareAtPointer(layout, { x: event.clientX, y: event.clientY }, area.getBoundingClientRect());
  }

  function endDrag(): void {
    if (!dragging) return;
    dragging = false;
    if (share !== dragFrom) rememberSplit();
  }

  /** An arrow moves the divider the way it points; Home and End give the source the least or the most. */
  function dividerKey(event: KeyboardEvent): void {
    const next = shareAfterKey(layout, share, event.key);
    if (next === null) return;
    event.preventDefault();
    if (next === share) return;
    split[layout] = next;
    rememberSplit();
  }

  /** A double-click puts the divider back in the middle. */
  function resetSplit(): void {
    if (share === DEFAULT_SHARE) return;
    split[layout] = DEFAULT_SHARE;
    rememberSplit();
  }

  const saveOutside = resolveSaveOutside();

  async function exportAs(format: DiagramFormat, destination: ExportDestination): Promise<boolean> {
    model.flush();
    const relative = diagramExportPath(doc.fileName, format);
    const outside = destination === "outside" && saveOutside !== null;
    if (!outside && project.store.exportExists(relative)) {
      const replace = await dialogs.confirm({ title: "Replace the existing export?", message: `${relative} already exists.`, confirmText: "Replace" });
      if (!replace) return false;
    }
    let data: ArrayBuffer | string;
    try {
      data = await diagramExport(renderer.kroki, doc.type, $source, format);
    } catch (error) {
      notifier.notify(errorText(error));
      return false;
    }
    if (outside) return saveOutsideVault(saveOutside, { name: relative, data }, notifier);
    const result = await project.run((store) => store.writeExport(relative, data));
    if (result.ok) notifier.notify("Diagram exported");
    return result.ok;
  }

  /** Copies the diagram as drawn from the source now: a PNG image, or SVG markup. */
  async function copyAs(format: CopyFormat): Promise<void> {
    try {
      // The clipboard of the window the editor is in: Chromium lets only a focused document write to it, so a diagram
      // in a pop-out window must not use the main window's.
      const clipboard = (area?.ownerDocument.defaultView ?? window).navigator.clipboard;
      await copyDiagram(renderer.kroki, doc.type, get(model.source), format, clipboard);
      notifier.notify(format === "png" ? "Diagram copied as an image" : "Diagram copied as SVG");
    } catch (error) {
      notifier.notify(`Could not copy the diagram: ${errorText(error)}`);
    }
  }

  function openExport(): void {
    dialogs.exportDiagram({ type: doc.type, saveOutside: saveOutside !== null, onsubmit: exportAs });
  }

  async function confirmDelete(): Promise<void> {
    const confirmed = await dialogs.confirm({ title: "Delete this diagram?", message: "The source file will be removed from the project folder.", confirmText: "Delete" });
    if (confirmed) void model.remove();
  }

  let menus = $derived<MenuSpec[]>([
    {
      id: "diagram",
      label: "Diagram",
      entries: [
        { label: "Export…", icon: "download", onselect: openExport },
        { label: "Copy image", icon: "image", onselect: () => void copyAs("png") },
        { label: "Copy SVG", icon: "code", onselect: () => void copyAs("svg") },
        "separator",
        { label: "Delete diagram…", icon: "trash-2", warning: true, onselect: confirmDelete },
      ],
    },
    {
      id: "view",
      label: "View",
      entries: [
        { label: "Editor beside diagram", checked: layout === "beside", onselect: () => setLayout("beside") },
        { label: "Editor below diagram", checked: layout === "below", onselect: () => setLayout("below") },
      ],
    },
    {
      id: "tools",
      label: "Tools",
      entries: [
        { label: "Validate", icon: "check", disabled: checking, onselect: () => void validate() },
        { label: "Format", icon: "align-left", disabled: checking, onselect: () => void format() },
      ],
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

{#if outcome && outcome.text === $source}
  <!-- No whitespace between the parts: the message keeps its own line breaks (pre-wrap), and would show a stray space. -->
  <div class="ac-callout ac-callout-{outcome.tone} ac-check-result" role={outcome.tone === "red" ? "alert" : "status"}><span class="ac-error-text"
      >{outcome.message}</span
    >{#if outcomeLine !== null}{@const line = outcomeLine}<button class="ac-goto-line" onclick={() => sourceEditor?.goToLine(line)}
        >Go to line {line}</button
      >{/if}</div>
{/if}

<div
  class="ac-diagram-editor"
  class:is-below={layout === "below"}
  class:is-resizing={dragging}
  style="--ac-source-fr: {share}fr; --ac-preview-fr: {rest}fr"
  bind:this={area}
>
  <SourceEditor bind:this={sourceEditor} text={$source} type={doc.type} reloads={$reloads} onchange={(text) => model.edit(text)} />
  <!-- A window splitter: a focusable separator that the arrow keys move. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="ac-diagram-divider"
    role="separator"
    aria-label="Resize the editor"
    aria-orientation={layout === "below" ? "horizontal" : "vertical"}
    aria-valuenow={Math.round(share * 100)}
    aria-valuemin={15}
    aria-valuemax={85}
    tabindex="0"
    onpointerdown={startDrag}
    onpointermove={dragDivider}
    onpointerup={endDrag}
    onpointercancel={endDrag}
    ondblclick={resetSplit}
    onkeydown={dividerKey}
  ></div>
  <DiagramPreview
    type={doc.type}
    source={$source}
    onerror={(line) => sourceEditor?.markErrorLine(line)}
    oncopydiagram={(format) => void copyAs(format)}
    ongoto={(line) => sourceEditor?.goToLine(line)}
  />
</div>

<script lang="ts">
  import { Component, MarkdownRenderer, Notice } from "obsidian";
  import { onDestroy, onMount } from "svelte";
  import type { NoteInfo } from "../../domain/notes";
  import { errorText } from "../../domain/errors";
  import type { WorkspaceHost } from "../host";
  import { confirmAction } from "../modals/ConfirmModal";
  import { openInNewTab, revealInExplorer } from "../obsidian-actions";
  import type { ProjectState } from "../state";

  let {
    host,
    project,
    note,
    onclosed,
    onrename,
    onmove,
  }: {
    host: WorkspaceHost;
    project: ProjectState;
    note: NoteInfo;
    onclosed: () => void;
    /** Renaming and moving a project note, for the actions row; each button is shown only when it is given. */
    onrename?: () => void;
    onmove?: () => void;
  } = $props();

  let body: HTMLElement;
  let owner: Component | null = null;
  /** What the user just chose, until the list reports the same; the checkbox follows the note's own state otherwise. */
  let chosen = $state<boolean | null>(null);
  let inReport = $derived(chosen ?? note.inReport);
  $effect(() => {
    if (chosen !== null && note.inReport === chosen) chosen = null;
  });

  /** Bumped by every render and by unmount; a render whose number is stale discards its output. */
  let generation = 0;

  /** Renders into a detached element; only the latest render swaps it in, so overlapping renders never stack up. */
  async function render(): Promise<void> {
    const mine = ++generation;
    const component = new Component();
    component.load();
    const el = document.createElement("div");
    try {
      const markdown = await project.store.readNote(note.path);
      if (mine !== generation) {
        component.unload();
        return;
      }
      await MarkdownRenderer.render(host.app, markdown, el, note.path, component);
    } catch (error) {
      el.replaceChildren();
      el.createEl("p", { cls: "ac-warning", text: errorText(error) });
    }
    if (mine !== generation) {
      component.unload();
      return;
    }
    owner?.unload();
    owner = component;
    body.replaceChildren(el);
  }

  function file() {
    return host.app.vault.getFileByPath(note.path);
  }

  function onBodyClick(event: MouseEvent): void {
    const link = (event.target as HTMLElement).closest("a.internal-link");
    if (!link) return;
    event.preventDefault();
    const href = link.getAttribute("data-href") ?? link.getAttribute("href") ?? "";
    void host.app.workspace.openLinkText(href, note.path, event.metaKey || event.ctrlKey);
  }

  async function open(split: boolean): Promise<void> {
    const target = file();
    if (!target) return;
    if (split) await host.app.workspace.getLeaf("split", "vertical").openFile(target);
    else await openInNewTab(host.app, target);
  }

  function reveal(): void {
    const target = file();
    if (target && !revealInExplorer(host.app, target)) new Notice("The file explorer is not available");
  }

  async function toggleReport(event: Event): Promise<void> {
    // currentTarget is cleared once the event has been dispatched, so keep the element for after the save.
    const input = event.currentTarget as HTMLInputElement;
    const include = input.checked;
    chosen = include;
    const result = await project.run((store) => store.setInReport(note.path, include));
    // A failed save leaves the box as it was, so set the DOM back by hand.
    if (!result.ok) {
      chosen = null;
      input.checked = note.inReport;
    }
  }

  async function unlink(): Promise<void> {
    const result = await project.run((store) => store.unlinkNote(note.path));
    if (result.ok) onclosed();
  }

  async function remove(): Promise<void> {
    const ok = await confirmAction(host.app, { title: "Delete this note?", message: `${note.title} will be removed from the project folder.`, confirmText: "Delete" });
    if (!ok) return;
    const result = await project.run((store) => store.deleteNote(note.path));
    if (result.ok) onclosed();
  }

  onMount(() => {
    const ref = host.app.vault.on("modify", (changed: { path: string }) => {
      if (changed.path === note.path) void render();
    });
    void render();
    return () => host.app.vault.offref(ref);
  });
  onDestroy(() => {
    generation++;
    owner?.unload();
    owner = null;
  });
</script>

<div class="ac-note-preview">
  <div class="ac-note-header">
    <div>
      <h3>{note.title}</h3>
      <span class="ac-muted">{note.path}</span>
    </div>
    <label class="ac-note-in-report"><input type="checkbox" checked={inReport} onchange={toggleReport} /> Include in report</label>
  </div>
  <div class="ac-actions">
    <button class="ac-note-open" onclick={() => void open(false)}>Open</button>
    <button class="ac-note-open-right" onclick={() => void open(true)}>Open to the right</button>
    <button class="ac-note-reveal" onclick={reveal}>Reveal in file explorer</button>
    {#if note.source === "linked"}
      <button class="ac-note-unlink" onclick={() => void unlink()}>Unlink</button>
    {:else}
      {#if onrename}<button class="ac-note-rename" onclick={onrename}>Rename</button>{/if}
      {#if onmove}<button class="ac-note-move" onclick={onmove}>Move…</button>{/if}
      <button class="ac-note-delete mod-warning" onclick={() => void remove()}>Delete</button>
    {/if}
  </div>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -- link clicks are delegated; keyboard users activate the links themselves -->
  <div class="ac-note-body markdown-rendered" bind:this={body} onclick={onBodyClick}></div>
</div>

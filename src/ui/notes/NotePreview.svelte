<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import type { NoteInfo } from "../../domain/notes";
  import { errorText } from "../../kernel/errors";
  import { useDialogs, useFileOpener, useMarkdownPreview, useNotifier } from "../ports";
  import type { ProjectState } from "../state";

  let {
    project,
    note,
    onclosed,
    onrename,
    onmove,
  }: {
    project: ProjectState;
    note: NoteInfo;
    onclosed: () => void;
    /** Renaming and moving a project note, for the actions row; each button is shown only when it is given. */
    onrename?: () => void;
    onmove?: () => void;
  } = $props();

  const dialogs = useDialogs();
  const files = useFileOpener();
  const markdownPreview = useMarkdownPreview();
  const notifier = useNotifier();

  let body: HTMLElement;
  /** Releases the render that is on screen. */
  let release: (() => void) | null = null;
  /** Bumped by every render and by unmount; a render whose number is stale discards its output. */
  let generation = 0;

  /** Renders into a detached element; only the latest render swaps it in, so overlapping renders never stack up. */
  async function render(): Promise<void> {
    const mine = ++generation;
    let released: (() => void) | null = null;
    const el = document.createElement("div");
    try {
      const markdown = await project.store.readNote(note.path);
      if (mine !== generation) return;
      released = await markdownPreview.render(markdown, el, note.path);
    } catch (error) {
      el.replaceChildren();
      el.createEl("p", { cls: "ac-warning", text: errorText(error) });
    }
    if (mine !== generation) {
      released?.();
      return;
    }
    release?.();
    release = released;
    body.replaceChildren(el);
  }

  function onBodyClick(event: MouseEvent): void {
    const link = (event.target as HTMLElement).closest("a.internal-link");
    if (!link) return;
    event.preventDefault();
    const href = link.getAttribute("data-href") ?? link.getAttribute("href") ?? "";
    markdownPreview.openLink(href, note.path, event.metaKey || event.ctrlKey);
  }

  async function open(split: boolean): Promise<void> {
    if (split) await files.openToTheRight(note);
    else await files.openInNewTab(note);
  }

  function reveal(): void {
    if (!files.revealInExplorer(note)) notifier.notify("The file explorer is not available");
  }

  async function unlink(): Promise<void> {
    const result = await project.run((store) => store.unlinkNote(note.path));
    if (result.ok) onclosed();
  }

  async function remove(): Promise<void> {
    const ok = await dialogs.confirm({ title: "Delete this note?", message: `${note.title} will be removed from the project folder.`, confirmText: "Delete" });
    if (!ok) return;
    const result = await project.run((store) => store.deleteNote(note.path));
    if (result.ok) onclosed();
  }

  onMount(() => {
    const stop = markdownPreview.watchFile(note.path, () => void render());
    void render();
    return stop;
  });
  onDestroy(() => {
    generation++;
    release?.();
    release = null;
  });
</script>

<div class="ac-note-preview">
  <div class="ac-note-header">
    <div>
      <h3>{note.title}</h3>
      <span class="ac-muted">{note.path}</span>
    </div>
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

<script lang="ts">
  import type { App } from "obsidian";
  import { onDestroy, onMount } from "svelte";
  import { obsidianKeys } from "./claim-keys";
  import { createSourceEditor, type SourceEditor } from "./source-editor";

  let {
    text,
    type,
    onchange,
    reloads = 0,
    app,
  }: {
    text: string;
    type: string;
    onchange: (text: string) => void;
    /** Counts the reloads from disk, so a replaced text can be told from a Format (which can be undone). */
    reloads?: number;
    /** Lets the editor take ⌘/Ctrl-F and ⌘/Ctrl-/ from Obsidian's hotkeys while it has focus. */
    app?: App;
  } = $props();

  let el: HTMLDivElement;
  let editor: SourceEditor | null = null;

  onMount(() => {
    // svelte-ignore state_referenced_locally -- the initial text and type; later text arrives through setText below
    editor = createSourceEditor(el, { text, type, onchange: (next) => onchange(next), claimKeys: app ? obsidianKeys(app) : undefined });
  });

  // svelte-ignore state_referenced_locally -- only the count at mount: later ones are compared in the effect below
  let seenReloads = reloads;

  // Text changed outside the editor (Format, or a reload from disk): replace it without reporting an edit.
  $effect(() => {
    const reloaded = reloads !== seenReloads;
    seenReloads = reloads;
    editor?.setText(text, { fresh: reloaded });
  });

  /** Marks the line a diagram error is about (counted from 1); null clears it. */
  export function markErrorLine(line: number | null): void {
    editor?.markErrorLine(line);
  }

  /** Puts the cursor at the start of a line and focuses the editor. */
  export function goToLine(line: number): void {
    editor?.goToLine(line);
  }

  onDestroy(() => {
    editor?.destroy();
    editor = null;
  });
</script>

<div class="ac-source" bind:this={el}></div>

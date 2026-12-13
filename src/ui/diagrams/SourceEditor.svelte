<script lang="ts">
  import type { SourceEditor } from "../../kernel/ports/SourceEditors";
  import { useSourceEditors } from "../ports";
  import { onDestroy, onMount } from "svelte";

  let {
    text,
    type,
    onchange,
    reloads = 0,
  }: {
    text: string;
    type: string;
    onchange: (text: string) => void;
    /** Counts the reloads from disk, so a replaced text can be told from a Format (which can be undone). */
    reloads?: number;
  } = $props();

  const sourceEditors = useSourceEditors();
  let el: HTMLDivElement;
  let editor: SourceEditor | null = null;

  onMount(() => {
    // svelte-ignore state_referenced_locally -- the initial text and type; later text arrives through setText below
    editor = sourceEditors.create(el, { text, type, onchange: (next) => onchange(next) });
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

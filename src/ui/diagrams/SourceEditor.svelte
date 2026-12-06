<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { createSourceEditor, type SourceEditor } from "./source-editor";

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

  let el: HTMLDivElement;
  let editor: SourceEditor | null = null;

  onMount(() => {
    // svelte-ignore state_referenced_locally -- the initial text and type; later text arrives through setText below
    editor = createSourceEditor(el, { text, type, onchange: (next) => onchange(next) });
  });

  // svelte-ignore state_referenced_locally -- only the count at mount: later ones are compared in the effect below
  let seenReloads = reloads;

  // Text changed outside the editor (Format, or a reload from disk): replace it without reporting an edit.
  $effect(() => {
    const reloaded = reloads !== seenReloads;
    seenReloads = reloads;
    editor?.setText(text, { fresh: reloaded });
  });

  onDestroy(() => {
    editor?.destroy();
    editor = null;
  });
</script>

<div class="ac-source" bind:this={el}></div>

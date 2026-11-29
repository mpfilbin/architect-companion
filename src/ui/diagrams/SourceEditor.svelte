<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { createSourceEditor, type SourceEditor } from "./source-editor";

  let { text, type, onchange }: { text: string; type: string; onchange: (text: string) => void } = $props();

  let el: HTMLDivElement;
  let editor: SourceEditor | null = null;

  onMount(() => {
    // svelte-ignore state_referenced_locally -- the initial text and type; later text arrives through setText below
    editor = createSourceEditor(el, { text, type, onchange: (next) => onchange(next) });
  });

  // Text changed outside the editor (reload from disk): replace it without reporting an edit.
  $effect(() => {
    editor?.setText(text);
  });

  onDestroy(() => {
    editor?.destroy();
    editor = null;
  });
</script>

<div class="ac-source" bind:this={el}></div>

<script lang="ts">
  import SourceEditor from "../../../src/ui/diagrams/SourceEditor.svelte";

  let { text: initial, type, onchange }: { text: string; type: string; onchange: (text: string) => void } = $props();
  // svelte-ignore state_referenced_locally -- the starting text; the test replaces it with replace()
  let text = $state(initial);
  let reloads = $state(0);
  let editor: ReturnType<typeof SourceEditor>;

  /** The text changing outside the editor: a Format, or (with `reloaded`) a reload from disk. */
  export function replace(next: string, reloaded = false): void {
    text = next;
    if (reloaded) reloads++;
  }
  export function markErrorLine(line: number | null): void {
    editor.markErrorLine(line);
  }
  export function goToLine(line: number): void {
    editor.goToLine(line);
  }
</script>

<SourceEditor bind:this={editor} {text} {type} {reloads} {onchange} />

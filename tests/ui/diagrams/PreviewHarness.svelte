<script lang="ts">
  import DiagramPreview from "../../../src/ui/diagrams/DiagramPreview.svelte";
  let {
    host,
    type: initialType,
    source: initialSource,
    onerror,
    ongoto,
  }: { host: never; type: string; source: string; onerror?: (line: number | null) => void; ongoto?: (line: number) => void } = $props();
  // svelte-ignore state_referenced_locally -- initial values seed test-controlled state
  let type = $state(initialType);
  // svelte-ignore state_referenced_locally -- initial values seed test-controlled state
  let source = $state(initialSource);
  export function set(nextType: string, nextSource: string): void {
    type = nextType;
    source = nextSource;
  }
</script>

<DiagramPreview {host} {type} {source} {onerror} {ongoto} />

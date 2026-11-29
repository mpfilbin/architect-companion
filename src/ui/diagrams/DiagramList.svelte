<script lang="ts">
  import { diagramTypeLabel } from "../../domain/catalog";
  import type { DiagramInfo } from "../../domain/diagrams";
  import FileList from "../components/FileList.svelte";

  let { diagrams, active, onopen, onnew }: { diagrams: DiagramInfo[]; active: string | null; onopen: (fileName: string) => void; onnew: () => void } =
    $props();
  let items = $derived(diagrams.map((d) => ({ fileName: d.fileName, title: d.title, detail: diagramTypeLabel(d.type) })));
</script>

<FileList heading="Diagrams" noun="diagram" kind="diagram" {items} {active} {onopen} {onnew} />

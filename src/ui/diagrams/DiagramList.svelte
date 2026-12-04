<script lang="ts">
  import type { SvelteSet } from "svelte/reactivity";
  import { diagramTypeLabel } from "../../domain/catalog";
  import type { DiagramInfo } from "../../domain/diagrams";
  import FileList from "../components/FileList.svelte";

  let {
    diagrams,
    folders,
    closed,
    active,
    onopen,
    onnew,
    onnewfolder,
    onmove,
  }: {
    diagrams: DiagramInfo[];
    folders: string[];
    closed: SvelteSet<string>;
    active: string | null;
    onopen: (fileName: string) => void;
    onnew: (folder: string) => void;
    onnewfolder: () => void;
    onmove: (fileName: string, folder: string) => void;
  } = $props();
  let items = $derived(diagrams.map((d) => ({ fileName: d.fileName, title: d.title, detail: diagramTypeLabel(d.type) })));
</script>

<FileList heading="Diagrams" noun="diagram" kind="diagram" {items} {folders} {closed} {active} {onopen} {onnew} {onnewfolder} {onmove} />

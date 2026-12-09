<script lang="ts">
  import type { App } from "obsidian";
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
    onrenamefolder,
    onrenameitem,
    ondeleteitem,
    ondeletefolder,
    onmove,
    onreport,
    app,
  }: {
    diagrams: (DiagramInfo & { included: boolean })[];
    folders: string[];
    closed: SvelteSet<string>;
    active: string | null;
    onopen: (fileName: string) => void;
    onnew: (folder: string) => void;
    onnewfolder: (parent: string) => void;
    onrenamefolder: (folder: string) => void;
    onrenameitem: (fileName: string) => void;
    ondeleteitem: (fileName: string) => void;
    ondeletefolder: (folder: string) => void;
    onmove: (fileName: string, folder: string) => void;
    onreport: (fileName: string, include: boolean) => void;
    app?: App;
  } = $props();
  let items = $derived(diagrams.map((d) => ({ fileName: d.fileName, title: d.title, detail: diagramTypeLabel(d.type), included: d.included })));
</script>

<FileList heading="Diagrams" noun="diagram" kind="diagram" itemIcon="workflow" {items} {folders} {closed} {active} {onopen} {onnew} {onnewfolder} {onrenamefolder} {onrenameitem} {ondeleteitem} {ondeletefolder} {onmove} {onreport} {app} />

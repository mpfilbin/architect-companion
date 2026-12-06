<script lang="ts">
  import { get } from "svelte/store";
  import { ORDERED_STYLES } from "../../domain/architecture";
  import { styleById } from "../../domain/catalog";
  import Tabs from "../components/Tabs.svelte";
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  import BlocksTab from "./BlocksTab.svelte";
  import CompareTab from "./CompareTab.svelte";
  import GapTab from "./GapTab.svelte";
  import StyleDetail from "./StyleDetail.svelte";
  import StyleList from "./StyleList.svelte";

  let {
    host,
    project,
    tab,
    onroute,
    onopenadr,
  }: {
    host: WorkspaceHost;
    project: ProjectState;
    tab: string | null;
    onroute: (item: string | null, tab: string | null) => void;
    onopenadr: (fileName: string) => void;
  } = $props();

  const TABS = [
    { id: "styles", label: "Styles" },
    { id: "blocks", label: "Building blocks" },
    { id: "gaps", label: "Gap analysis" },
    { id: "compare", label: "Compare" },
  ];

  // svelte-ignore state_referenced_locally -- the component is remounted when the project changes
  const current = project.current;
  // svelte-ignore state_referenced_locally -- the selection is session-only; it starts on the primary style
  let selectedId = $state(styleById(get(current)?.snapshot.architecture.primaryStyleId ?? "")?.id ?? ORDERED_STYLES[0].id);
  let doc = $derived($current?.snapshot.architecture ?? null);
  let items = $derived($current?.snapshot.quality.items ?? []);
  let selected = $derived(styleById(selectedId) ?? ORDERED_STYLES[0]);
  // The kinds a block can be given follow the project's style, not whichever style was last browsed.
  let blockKinds = $derived((styleById(doc?.primaryStyleId ?? "") ?? selected).blockKinds);
  let active = $derived(tab && TABS.some((t) => t.id === tab) ? tab : "styles");
</script>

{#if doc}
  <div class="ac-module-header">
    <h2>Architecture</h2>
    <span class="ac-muted">{styleById(doc.primaryStyleId)?.name || "No primary style"}</span>
  </div>
  <Tabs tabs={TABS} {active} onselect={(id) => onroute(null, id)}>
  {#if active === "styles"}
    <div class="ac-split">
      <StyleList {selectedId} primaryStyleId={doc.primaryStyleId} onselect={(id) => (selectedId = id)} />
      {#key selected.id}
        <StyleDetail {project} style={selected} {doc} {onopenadr} />
      {/key}
    </div>
  {:else if active === "blocks"}
    <BlocksTab {host} {project} blocks={doc.blocks} kinds={blockKinds} />
  {:else if active === "gaps"}
    <GapTab {host} {project} {doc} kinds={blockKinds} />
  {:else}
    <CompareTab {doc} {items} />
  {/if}
  </Tabs>
{/if}

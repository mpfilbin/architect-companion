<script lang="ts">
  import { stakeholderSubtitle } from "../../domain/stakeholders";
  import Tabs from "../components/Tabs.svelte";
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  import StakeholderEditor from "./StakeholderEditor.svelte";
  import StakeholdersTab from "./StakeholdersTab.svelte";
  import VisionTab from "./VisionTab.svelte";

  let {
    host,
    project,
    item,
    tab,
    onroute,
  }: {
    host: WorkspaceHost;
    project: ProjectState;
    item: string | null;
    tab: string | null;
    onroute: (item: string | null, tab: string | null) => void;
  } = $props();

  const TABS = [
    { id: "vision", label: "Vision and scope" },
    { id: "stakeholders", label: "Stakeholders" },
  ];

  // svelte-ignore state_referenced_locally -- the component is remounted when the project changes
  const current = project.current;
  let active = $derived(tab && TABS.some((t) => t.id === tab) ? tab : "vision");
  let items = $derived($current?.snapshot.stakeholders.items ?? []);
</script>

{#if item !== null}
  {#key item}
    <StakeholderEditor {host} {project} id={item} onclose={() => onroute(null, "stakeholders")} onsaved={(id) => onroute(id, "stakeholders")} />
  {/key}
{:else}
  <div class="ac-module-header">
    <h2>Vision</h2>
    {#if active === "stakeholders"}<span class="ac-muted">{stakeholderSubtitle(items)}</span>{/if}
    <span class="ac-spacer"></span>
    {#if active === "stakeholders"}<button class="mod-cta ac-add" onclick={() => onroute("", "stakeholders")}>Add</button>{/if}
  </div>
  <Tabs tabs={TABS} {active} onselect={(id) => onroute(null, id)}>
  {#if active === "stakeholders"}
    <StakeholdersTab {project} onopen={(id) => onroute(id, "stakeholders")} />
  {:else}
    <VisionTab {host} {project} />
  {/if}
  </Tabs>
{/if}

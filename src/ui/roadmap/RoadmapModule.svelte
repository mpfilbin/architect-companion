<script lang="ts">
  import { roadmapSubtitle } from "../../domain/roadmap";
  import Tabs from "../components/Tabs.svelte";
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  import RoadmapTab from "./RoadmapTab.svelte";
  import WorkPackageEditor from "./WorkPackageEditor.svelte";
  import WorkPackagesTab from "./WorkPackagesTab.svelte";
  import { useDialogs } from "../ports";
  import { addTransition } from "./transition-editor";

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

  const dialogs = useDialogs();

  const TABS = [
    { id: "roadmap", label: "Roadmap" },
    { id: "packages", label: "Work packages" },
  ];

  // svelte-ignore state_referenced_locally -- the component is remounted when the project changes
  const current = project.current;
  let active = $derived(tab && TABS.some((t) => t.id === tab) ? tab : "roadmap");
  let roadmap = $derived($current?.snapshot.roadmap ?? { transitions: [], workPackages: [] });
</script>

{#if item !== null}
  {#key item}
    <WorkPackageEditor {host} {project} id={item} onclose={() => onroute(null, active)} onsaved={(id) => onroute(id, active)} />
  {/key}
{:else}
  <div class="ac-module-header">
    <h2>Roadmap</h2>
    <span class="ac-muted">{roadmapSubtitle(roadmap)}</span>
    <span class="ac-spacer"></span>
    {#if active === "roadmap"}<button class="ac-add-transition" onclick={() => addTransition(dialogs, project, roadmap.transitions)}>Add transition</button>{/if}
    <button class="mod-cta ac-add" onclick={() => onroute("", active)}>Add work package</button>
  </div>
  <Tabs tabs={TABS} {active} onselect={(id) => onroute(null, id)}>
  {#if active === "packages"}
    <WorkPackagesTab {project} onopen={(id) => onroute(id, "packages")} />
  {:else}
    <RoadmapTab {project} onopen={(id) => onroute(id, "roadmap")} />
  {/if}
  </Tabs>
{/if}

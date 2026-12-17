<!-- src/ui/ProjectShell.svelte -->
<script lang="ts">
  import ArchitectureModule from "./architecture/ArchitectureModule.svelte";
  import Icon from "./components/Icon.svelte";
  import DiagramsModule from "./diagrams/DiagramsModule.svelte";
  import DecisionEditor from "./decisions/DecisionEditor.svelte";
  import DecisionList from "./decisions/DecisionList.svelte";
  import type { ModuleId, Route } from "./routes";
  import { useWorkspace } from "./workspace";
  import { MODULES } from "./modules";
  import { provideNavigation } from "./navigation";
  import AdmModule from "./adm/AdmModule.svelte";
  import Overview from "./overview/Overview.svelte";
  import GovernanceModule from "./governance/GovernanceModule.svelte";
  import PrinciplesModule from "./principles/PrinciplesModule.svelte";
  import VisionModule from "./vision/VisionModule.svelte";
  import RoadmapModule from "./roadmap/RoadmapModule.svelte";
  import RisksModule from "./risks/RisksModule.svelte";
  import QualityModule from "./quality/QualityModule.svelte";
  import RequirementsModule from "./requirements/RequirementsModule.svelte";
  import type { ProjectState } from "./state";
  import SketchesModule from "./sketches/SketchesModule.svelte";
  import NotesModule from "./notes/NotesModule.svelte";

  let { project, initialRoute }: { project: ProjectState; initialRoute: Route } = $props();
  const workspace = useWorkspace();

  // svelte-ignore state_referenced_locally -- Workspace is remounted on every setState, so this prop is fixed for the life of the component
  const current = project.current;
  // svelte-ignore state_referenced_locally -- Workspace is remounted on every setState, so this prop is fixed for the life of the component
  const error = project.error;
  // svelte-ignore state_referenced_locally -- Workspace is remounted on every setState, so this prop is fixed for the life of the component
  let route = $state<Route>({ ...initialRoute });

  function go(module: ModuleId, item: string | null = null, tab: string | null = null): void {
    void workspace.confirmLeave().then((proceed) => {
      if (!proceed) return;
      route = { module, item, tab };
      workspace.persist(route);
    });
  }

  provideNavigation((module, item) => go(module, item));

  /** In-module navigation: keeps the module, changes item and/or tab. */
  function within(item: string | null, tab: string | null = route.tab): void {
    go(route.module, item, tab);
  }
</script>

<div class="ac-workspace">
  <nav class="ac-nav" aria-label="Modules">
    <div class="ac-nav-header">
      <span class="ac-nav-title">{$current?.summary.name ?? ""}</span>
      <button class="clickable-icon" aria-label="Switch project" onclick={() => workspace.setProject(null)}>
        <Icon name="folder-open" />
      </button>
    </div>
    {#each MODULES as item (item.id)}
      <button
        class="ac-nav-item"
        class:is-active={item.id === route.module}
        aria-current={item.id === route.module ? "page" : undefined}
        disabled={!item.enabled}
        title={item.enabled ? item.title : "Coming in a later version"}
        onclick={() => go(item.id as ModuleId)}
      >
        <Icon name={item.icon} />
        <span>{item.title}</span>
      </button>
    {/each}
  </nav>
  <main class="ac-module">
    {#if $error}
      <p class="ac-warning">{$error}</p>
    {/if}
    <!-- The Overview lists these itself. Elsewhere an unreadable file would look like an empty module. -->
    {#if route.module !== "overview"}
      {#each $current?.problems ?? [] as problem (problem.file)}
        <p class="ac-warning ac-problem">{problem.message}. Your data is untouched; fix the file to edit it.</p>
      {/each}
    {/if}
    {#if route.module === "overview"}
      <Overview {project} onnavigate={(module, item = null, tab = null) => go(module, item, tab)} />
    {:else if route.module === "adm"}
      <AdmModule {project} onnavigate={(module, item, tab) => go(module, item, tab)} />
    {:else if route.module === "vision"}
      <VisionModule {project} item={route.item} tab={route.tab} onroute={(item, tab) => go("vision", item, tab)} />
    {:else if route.module === "principles"}
      <PrinciplesModule {project} item={route.item} onroute={(item) => go("principles", item)} />
    {:else if route.module === "architecture"}
      <ArchitectureModule {project} tab={route.tab} onroute={(item, tab) => go("architecture", item, tab)} onopenadr={(file) => go("decisions", file)} />
    {:else if route.module === "roadmap"}
      <RoadmapModule {project} item={route.item} tab={route.tab} onroute={(item, tab) => go("roadmap", item, tab)} />
    {:else if route.module === "governance"}
      <GovernanceModule {project} item={route.item} tab={route.tab} onroute={(item, tab) => go("governance", item, tab)} />
    {:else if route.module === "requirements"}
      <RequirementsModule {project} item={route.item} tab={route.tab} onroute={(item, tab) => go("requirements", item, tab)} />
    {:else if route.module === "risks"}
      <RisksModule {project} item={route.item} tab={route.tab} onroute={(item, tab) => go("risks", item, tab)} />
    {:else if route.module === "quality"}
      <QualityModule {project} item={route.item} tab={route.tab} onroute={(item, tab) => go("quality", item, tab)} onopenadr={(file) => go("decisions", file)} />
    {:else if route.module === "decisions"}
      {#if route.item !== null}
        {#key route.item}
          <DecisionEditor
            {project}
            fileName={route.item}
            onclose={() => within(null)}
            onsaved={(file) => within(file)}
            onnavigate={(module, item, tab = null) => go(module, item, tab)}
          />
        {/key}
      {:else}
        <DecisionList
          adrs={$current?.snapshot.adrs ?? []}
          onopen={(file) => within(file)}
          onnew={() => within("")}
        />
      {/if}
    {:else if route.module === "diagrams"}
      <DiagramsModule {project} item={route.item} onroute={(item) => go("diagrams", item)} />
    {:else if route.module === "sketches"}
      <SketchesModule {project} item={route.item} onroute={(item) => go("sketches", item)} />
    {:else if route.module === "notes"}
      <NotesModule {project} item={route.item} tab={route.tab} onroute={(item, tab) => go("notes", item, tab)} />
    {/if}
  </main>
</div>

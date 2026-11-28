<!-- src/ui/ProjectShell.svelte -->
<script lang="ts">
  import Icon from "./components/Icon.svelte";
  import DecisionEditor from "./decisions/DecisionEditor.svelte";
  import DecisionList from "./decisions/DecisionList.svelte";
  import type { ModuleId, WorkspaceHost } from "./host";
  import { MODULES } from "./modules";
  import Overview from "./overview/Overview.svelte";
  import type { ProjectState } from "./state";

  let {
    host,
    project,
    initialModule,
    initialAdr,
  }: { host: WorkspaceHost; project: ProjectState; initialModule: ModuleId; initialAdr: string | null } = $props();

  // svelte-ignore state_referenced_locally -- Workspace is remounted on every setState, so this prop is fixed for the life of the component
  const current = project.current;
  // svelte-ignore state_referenced_locally -- Workspace is remounted on every setState, so this prop is fixed for the life of the component
  const error = project.error;
  // svelte-ignore state_referenced_locally -- Workspace is remounted on every setState, so this prop is fixed for the life of the component
  let module = $state<ModuleId>(initialModule);
  // null: decision list; "": new draft; otherwise the open ADR's file name.
  // svelte-ignore state_referenced_locally -- Workspace is remounted on every setState, so this prop is fixed for the life of the component
  let adr = $state<string | null>(initialAdr);

  function go(next: ModuleId, nextAdr: string | null = null): void {
    module = next;
    adr = next === "decisions" ? nextAdr : null;
    host.persist(module, adr);
  }
</script>

<div class="ac-workspace">
  <nav class="ac-nav" aria-label="Modules">
    <div class="ac-nav-header">
      <span class="ac-nav-title">{$current?.summary.name ?? ""}</span>
      <button class="clickable-icon" aria-label="Switch project" onclick={() => host.setProject(null)}>
        <Icon name="folder-open" />
      </button>
    </div>
    {#each MODULES as item (item.id)}
      <button
        class="ac-nav-item"
        class:is-active={item.id === module}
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
    {#if module === "overview"}
      <Overview {host} {project} onnavigate={(next) => go(next)} onopenadr={(file) => go("decisions", file)} />
    {:else if adr !== null}
      {#key adr}
        <DecisionEditor
          {host}
          {project}
          fileName={adr}
          onclose={() => go("decisions")}
          onsaved={(file) => go("decisions", file)}
        />
      {/key}
    {:else}
      <DecisionList
        adrs={$current?.snapshot.adrs ?? []}
        onopen={(file) => go("decisions", file)}
        onnew={() => go("decisions", "")}
      />
    {/if}
  </main>
</div>

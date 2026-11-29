<!-- src/ui/Workspace.svelte -->
<script lang="ts">
  import type { Route, WorkspaceHost } from "./host";
  import type { ProjectState } from "./state";
  import ProjectShell from "./ProjectShell.svelte";
  import Welcome from "./Welcome.svelte";

  let {
    host,
    project,
    initialRoute = { module: "overview", item: null, tab: null },
  }: { host: WorkspaceHost; project: ProjectState | null; initialRoute?: Route } = $props();
</script>

{#if project}
  <ProjectShell {host} {project} {initialRoute} />
{:else}
  <Welcome {host} />
{/if}

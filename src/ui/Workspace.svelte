<!-- src/ui/Workspace.svelte -->
<script lang="ts">
  import type { Route } from "./routes";
  import type { ProjectState } from "./state";
  import ProjectShell from "./ProjectShell.svelte";
  import Welcome from "./Welcome.svelte";

  let {
    project,
    initialRoute = { module: "overview", item: null, tab: null },
  }: { project: ProjectState | null; initialRoute?: Route } = $props();
</script>

{#if project}
  <ProjectShell {project} {initialRoute} />
{:else}
  <Welcome />
{/if}

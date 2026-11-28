<!-- src/ui/Workspace.svelte -->
<script lang="ts">
  import type { ModuleId, WorkspaceHost } from "./host";
  import type { ProjectState } from "./state";
  import ProjectShell from "./ProjectShell.svelte";
  import Welcome from "./Welcome.svelte";

  let {
    host,
    project,
    initialModule = "overview",
    initialAdr = null,
  }: { host: WorkspaceHost; project: ProjectState | null; initialModule?: ModuleId; initialAdr?: string | null } = $props();
</script>

{#if project}
  <ProjectShell {host} {project} {initialModule} {initialAdr} />
{:else}
  <Welcome {host} />
{/if}

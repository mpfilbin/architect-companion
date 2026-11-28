<!-- src/ui/overview/Overview.svelte -->
<script lang="ts">
  import type { WorkspaceHost, ModuleId } from "../host";
  import type { ProjectState } from "../state";
  let { project }: { host: WorkspaceHost; project: ProjectState; onnavigate: (module: ModuleId) => void; onopenadr: (fileName: string) => void } = $props();
  const current = project.current;
</script>

<h2>{$current?.summary.name ?? ""}</h2>

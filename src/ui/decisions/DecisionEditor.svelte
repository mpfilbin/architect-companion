<!-- src/ui/decisions/DecisionEditor.svelte -->
<script lang="ts">
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  let { fileName }: { host: WorkspaceHost; project: ProjectState; fileName: string; onclose: () => void; onsaved: (fileName: string) => void } = $props();
</script>

<h2>{fileName || "New decision"}</h2>

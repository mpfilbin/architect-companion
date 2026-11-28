<!-- src/ui/decisions/DecisionList.svelte -->
<script lang="ts">
  import type { Adr } from "../../domain/types";
  let { adrs }: { adrs: Adr[]; onopen: (fileName: string) => void; onnew: () => void } = $props();
</script>

<h2>Decisions</h2>
<p>{adrs.length} records</p>

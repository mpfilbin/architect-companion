<script lang="ts">
  import { adrStatusColor } from "../../domain/adr";
  import type { AdrStatus } from "../../domain/types";

  let { status }: { status: AdrStatus } = $props();
</script>

<span class="ac-badge ac-badge-{adrStatusColor(status)}">{status}</span>

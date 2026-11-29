<script lang="ts">
  import { impactMeta, impactOf } from "../../domain/risks";
  import type { RiskEffect, RiskFrequency } from "../../domain/types";
  let { effect, frequency }: { effect: RiskEffect; frequency: RiskFrequency } = $props();
  let meta = $derived(impactMeta(impactOf(effect, frequency)));
</script>

<span class="ac-badge ac-badge-{meta.color}">{meta.label}</span>

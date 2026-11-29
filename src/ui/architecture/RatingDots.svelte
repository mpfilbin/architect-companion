<script lang="ts">
  import { ratingTone } from "../../domain/architecture";

  let { value }: { value: number } = $props();
</script>

<span class="ac-dots ac-tone-{ratingTone(value)}" aria-label="{value} of 5">
  {#each [1, 2, 3, 4, 5] as n (n)}<span class="ac-dot" class:is-on={n <= value}></span>{/each}
</span>

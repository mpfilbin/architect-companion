<script lang="ts">
  import { setIcon } from "obsidian";

  let { name, label = "" }: { name: string; label?: string } = $props();
  let el: HTMLSpanElement;

  $effect(() => {
    el.replaceChildren();
    setIcon(el, name);
  });
</script>

<span
  class="ac-icon"
  bind:this={el}
  aria-label={label || undefined}
  aria-hidden={label ? undefined : "true"}
></span>

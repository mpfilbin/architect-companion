<script lang="ts">
  import { useIcons } from "../ports";

  let { name, label = "" }: { name: string; label?: string } = $props();
  const icons = useIcons();
  let el: HTMLSpanElement;

  $effect(() => {
    el.replaceChildren();
    icons.setIcon(el, name);
  });
</script>

<span
  class="ac-icon"
  bind:this={el}
  aria-label={label || undefined}
  aria-hidden={label ? undefined : "true"}
></span>

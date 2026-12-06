<script lang="ts">
  let { tabs, active, onselect }: { tabs: { id: string; label: string }[]; active: string; onselect: (id: string) => void } =
    $props();

  /** The tab pattern's keys: the arrows, Home and End move to a tab and select it; only the selected tab is a tab stop. */
  function onkeydown(event: KeyboardEvent): void {
    const last = tabs.length - 1;
    const at = tabs.findIndex((tab) => tab.id === active);
    const next =
      event.key === "ArrowRight" ? (at >= last ? 0 : at + 1) : event.key === "ArrowLeft" ? (at <= 0 ? last : at - 1) : event.key === "Home" ? 0 : event.key === "End" ? last : -1;
    if (next < 0 || tabs.length === 0) return;
    event.preventDefault();
    onselect(tabs[next].id);
    const list = event.currentTarget as HTMLElement;
    list.querySelectorAll<HTMLElement>("[role='tab']")[next]?.focus();
  }
</script>

<!-- svelte-ignore a11y_interactive_supports_focus -->
<div class="ac-tabs" role="tablist" tabindex="-1" {onkeydown}>
  {#each tabs as tab (tab.id)}
    <button
      role="tab"
      class="ac-tab"
      class:is-active={tab.id === active}
      aria-selected={tab.id === active}
      tabindex={tab.id === active ? 0 : -1}
      onclick={() => onselect(tab.id)}
    >
      {tab.label}
    </button>
  {/each}
</div>

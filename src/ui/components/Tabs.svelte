<script lang="ts">
  let { tabs, active, onselect }: { tabs: { id: string; label: string }[]; active: string; onselect: (id: string) => void } =
    $props();
</script>

<div class="ac-tabs" role="tablist">
  {#each tabs as tab (tab.id)}
    <button
      role="tab"
      class="ac-tab"
      class:is-active={tab.id === active}
      aria-selected={tab.id === active}
      onclick={() => onselect(tab.id)}
    >
      {tab.label}
    </button>
  {/each}
</div>

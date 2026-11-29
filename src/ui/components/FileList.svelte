<script lang="ts">
  let {
    heading,
    noun,
    kind,
    items,
    active,
    empty = "",
    onopen,
    onnew,
  }: {
    heading: string;
    noun: string;
    kind: string;
    items: { fileName: string; title: string; detail?: string; badge?: string }[];
    active: string | null;
    empty?: string;
    onopen: (fileName: string) => void;
    onnew: () => void;
  } = $props();
  let collapsed = $state(false);
</script>

<aside class="ac-file-list ac-{kind}-list" class:is-collapsed={collapsed}>
  {#if collapsed}
    <button class="clickable-icon" aria-label="Expand {noun} list" title="Expand {noun} list" onclick={() => (collapsed = false)}>›</button>
  {:else}
    <div class="ac-file-list-header ac-{kind}-list-header">
      <strong>{heading}</strong>
      <span class="ac-spacer"></span>
      <button class="ac-new-{kind}" onclick={onnew}>New</button>
      <button class="clickable-icon" aria-label="Collapse {noun} list" title="Collapse {noun} list" onclick={() => (collapsed = true)}>‹</button>
    </div>
    {#if items.length === 0 && empty}<p class="ac-muted">{empty}</p>{/if}
    {#each items as item, index (`${index}-${item.fileName}`)}
      <button class="ac-style-row ac-{kind}-row" class:is-active={item.fileName === active} onclick={() => onopen(item.fileName)}>
        <span class="ac-style-text">
          <span class="ac-file-title"><strong>{item.title}</strong>{#if item.badge}<span class="ac-badge ac-badge-purple ac-badge-plain ac-file-badge">{item.badge}</span>{/if}</span>
          {#if item.detail}<span class="ac-muted">{item.detail}</span>{/if}
        </span>
      </button>
    {/each}
  {/if}
</aside>

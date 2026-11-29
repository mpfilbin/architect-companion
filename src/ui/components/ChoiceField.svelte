<script lang="ts" generics="T extends string">
  let {
    label,
    name,
    value = $bindable(),
    options,
    hint = "",
  }: { label: string; name: string; value: T; options: { id: T; label: string; detail?: string }[]; hint?: string } =
    $props();
  let detail = $derived(options.find((option) => option.id === value)?.detail ?? "");
</script>

<label class="ac-field" title={hint || undefined}>
  <span>{label}</span>
  <select class="dropdown" {name} bind:value>
    {#each options as option (option.id)}
      <option value={option.id}>{option.label}</option>
    {/each}
  </select>
  {#if detail}<span class="ac-hint">{detail}</span>{/if}
</label>

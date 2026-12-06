<script lang="ts" generics="T extends string">
  import type { FieldHelpKey } from "../field-help";
  import FieldLabel from "./FieldLabel.svelte";
  let {
    label,
    name,
    value = $bindable(),
    options,
    help,
    invalid = false,
  }: { label: string; name: string; value: T; options: { id: T; label: string; detail?: string }[]; help: FieldHelpKey; invalid?: boolean } =
    $props();
  let detail = $derived(options.find((option) => option.id === value)?.detail ?? "");
</script>

<label class="ac-field">
  <FieldLabel {label} {help} />
  <select class="dropdown" class:ac-invalid={invalid} aria-invalid={invalid} {name} bind:value>
    {#each options as option (option.id)}
      <option value={option.id}>{option.label}</option>
    {/each}
  </select>
  {#if detail}<span class="ac-hint">{detail}</span>{/if}
</label>

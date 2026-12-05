<script lang="ts">
  import type { FieldHelpKey } from "../field-help";
  import FieldLabel from "./FieldLabel.svelte";

  let {
    label,
    help,
    options,
    value,
    onchange,
    empty,
  }: {
    label: string;
    help: FieldHelpKey;
    options: { id: string; label: string; detail?: string }[];
    value: string[];
    onchange: (ids: string[]) => void;
    /** Said when there is nothing to choose from. */
    empty: string;
  } = $props();

  function toggle(id: string, on: boolean): void {
    const rest = value.filter((existing) => existing !== id);
    onchange(on ? [...rest, id] : rest);
  }
</script>

<div class="ac-field">
  <FieldLabel {label} {help} />
  {#if options.length === 0}
    <span class="ac-hint">{empty}</span>
  {:else}
    <ul class="ac-toggle-list">
      {#each options as option (option.id)}
        <li>
          <label>
            <input type="checkbox" checked={value.includes(option.id)} onchange={(event) => toggle(option.id, event.currentTarget.checked)} />
            <span>{option.label}</span>
            {#if option.detail}<span class="ac-muted">{option.detail}</span>{/if}
          </label>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<script lang="ts">
  import { tick } from "svelte";
  import type { FieldHelpKey } from "../field-help";
  import FieldLabel from "./FieldLabel.svelte";

  /** A list of short text entries, each editable in place, with a [+] to add one and an [×] to remove one. */
  let {
    label,
    help,
    name,
    noun,
    value,
    onchange,
  }: {
    label: string;
    help: FieldHelpKey;
    /** Names each entry's input, so the entries of one list can be found together. */
    name: string;
    /** What one entry is, for the buttons: "driver", "goal". */
    noun: string;
    value: string[];
    onchange: (entries: string[]) => void;
  } = $props();

  let inputs: HTMLInputElement[] = $state([]);

  /** Adds an empty entry after `index` (at the end by default) and puts the cursor in it. */
  async function add(index = value.length - 1): Promise<void> {
    const next = [...value];
    next.splice(index + 1, 0, "");
    onchange(next);
    await tick();
    inputs[index + 1]?.focus();
  }

  function keydown(event: KeyboardEvent, index: number): void {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (value[index].trim()) void add(index);
  }
</script>

<div class="ac-field ac-list-field">
  <FieldLabel {label} {help} />
  {#if value.length > 0}
    <ul class="ac-entries">
      {#each value as entry, index (index)}
        <li class="ac-entry">
          <input
            type="text"
            {name}
            aria-label={`${label}, entry ${index + 1}`}
            value={entry}
            bind:this={inputs[index]}
            oninput={(event) => onchange(value.map((other, n) => (n === index ? event.currentTarget.value : other)))}
            onkeydown={(event) => keydown(event, index)}
          />
          <button class="clickable-icon" aria-label={`Remove ${noun} ${index + 1}`} onclick={() => onchange(value.filter((_, n) => n !== index))}>×</button>
        </li>
      {/each}
    </ul>
  {/if}
  <button class="ac-add-entry" aria-label={`Add ${noun}`} title={`Add ${noun}`} onclick={() => add()}>+</button>
</div>

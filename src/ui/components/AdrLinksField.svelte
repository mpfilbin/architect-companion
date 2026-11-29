<script lang="ts">
  import { useNavigation } from "../navigation";
  import type { FieldHelpKey } from "../field-help";
  import FieldLabel from "./FieldLabel.svelte";
  import type { Adr } from "../../domain/types";
  import StatusBadge from "./StatusBadge.svelte";

  let {
    adrs,
    value,
    onchange,
    description = "",
    help,
  }: { adrs: Adr[]; value: string[]; onchange: (ids: string[]) => void; description?: string; help: FieldHelpKey } = $props();

  let available = $derived(adrs.filter((adr) => !value.includes(adr.id)));
  let placeholder = $derived(
    adrs.length === 0 ? "No decisions yet" : available.length === 0 ? "All decisions are linked" : "Link a decision…",
  );

  function link(event: Event): void {
    const select = event.currentTarget as HTMLSelectElement;
    const id = select.value;
    select.value = "";
    if (id) onchange([...value, id]);
  }

  const navigate = useNavigation();
</script>

<div class="ac-field ac-adr-links">
  <FieldLabel label="Linked decisions" {help} />
  {#if description}<span class="ac-hint">{description}</span>{/if}
  {#if value.length > 0}
    <ul class="ac-list">
      {#each value as id, index (`${index}-${id}`)}
        {@const adr = adrs.find((candidate) => candidate.id === id)}
        <li class="ac-adr-link">
          {#if adr && navigate}
            <button class="ac-link" onclick={() => navigate("decisions", adr.fileName)}>{adr.id} {adr.title}</button>
          {:else}
            <span class:ac-muted={!adr}>{adr ? `${adr.id} ${adr.title}` : `${id} (missing decision)`}</span>
          {/if}
          {#if adr}<StatusBadge status={adr.status} />{/if}
          <button class="clickable-icon" aria-label={`Unlink decision ${id}`} onclick={() => onchange(value.filter((v) => v !== id))}>×</button>
        </li>
      {/each}
    </ul>
  {/if}
  <select class="dropdown" aria-label="Link a decision" disabled={available.length === 0} onchange={link}>
    <option value="">{placeholder}</option>
    {#each available as adr (adr.fileName)}
      <option value={adr.id}>{adr.id} {adr.title}</option>
    {/each}
  </select>
</div>

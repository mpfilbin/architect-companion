<script lang="ts">
  import { LINK_KINDS, isLinkKind, linkTargets, resolveLink, type LinkData } from "../../domain/links";
  import type { ItemLink, LinkKind } from "../../domain/types";
  import type { FieldHelpKey } from "../field-help";
  import { useNavigation } from "../navigation";
  import FieldLabel from "./FieldLabel.svelte";
  import StatusBadge from "./StatusBadge.svelte";

  let {
    data,
    kinds,
    value,
    onchange,
    label,
    help,
    description = "",
  }: {
    data: LinkData;
    /** The kinds this field offers. Links of other kinds are kept untouched. */
    kinds: LinkKind[];
    value: ItemLink[];
    onchange: (links: ItemLink[]) => void;
    label: string;
    help: FieldHelpKey;
    description?: string;
  } = $props();

  const offered = (link: ItemLink): link is ItemLink & { kind: LinkKind } => isLinkKind(link.kind) && kinds.includes(link.kind);
  let shown = $derived(value.filter(offered));
  let groups = $derived(
    kinds.map((kind) => ({
      kind,
      targets: linkTargets(kind, data).filter((target) => !value.some((link) => link.kind === kind && link.id === target.id)),
    })),
  );
  let available = $derived(groups.reduce((count, group) => count + group.targets.length, 0));
  let noun = $derived(kinds.length === 1 ? LINK_KINDS[kinds[0]].noun : "item");
  let what = $derived(kinds.length === 1 ? `a ${noun}` : "an item");
  let placeholder = $derived(available > 0 ? `Link ${what}…` : "Nothing left to link");

  function link(event: Event): void {
    const select = event.currentTarget as HTMLSelectElement;
    const [kind, id] = [select.value.slice(0, select.value.indexOf(":")), select.value.slice(select.value.indexOf(":") + 1)];
    select.value = "";
    if (kind) onchange([...value, { kind, id }]);
  }

  const navigate = useNavigation();
</script>

<div class="ac-field ac-links">
  <FieldLabel {label} {help} />
  {#if description}<span class="ac-hint">{description}</span>{/if}
  {#if shown.length > 0}
    <ul class="ac-list">
      {#each shown as entry, index (`${index}-${entry.kind}-${entry.id}`)}
        {@const target = resolveLink(entry, data)}
        {@const adr = entry.kind === "decision" ? data.adrs.find((candidate) => candidate.id === entry.id) : undefined}
        <li class="ac-adr-link">
          {#if target && navigate}
            <button class="ac-link" onclick={() => navigate(target.module, target.item)}>{target.title}</button>
          {:else}
            <span class:ac-muted={!target}>{target ? target.title : `${entry.id} (missing ${LINK_KINDS[entry.kind].noun})`}</span>
          {/if}
          {#if adr}<StatusBadge status={adr.status} />{/if}
          <button
            class="clickable-icon"
            aria-label={`Unlink ${LINK_KINDS[entry.kind].noun} ${entry.id}`}
            onclick={() => onchange(value.filter((other) => !(other.kind === entry.kind && other.id === entry.id)))}>×</button>
        </li>
      {/each}
    </ul>
  {/if}
  <select class="dropdown" aria-label={`Link ${what}`} disabled={available === 0} onchange={link}>
    <option value="">{placeholder}</option>
    {#each groups as group (group.kind)}
      {#if kinds.length === 1}
        {#each group.targets as target, index (`${index}-${target.id}`)}<option value={`${group.kind}:${target.id}`}>{target.title}</option>{/each}
      {:else if group.targets.length > 0}
        <optgroup label={LINK_KINDS[group.kind].plural}>
          {#each group.targets as target, index (`${index}-${target.id}`)}<option value={`${group.kind}:${target.id}`}>{target.title}</option>{/each}
        </optgroup>
      {/if}
    {/each}
  </select>
</div>

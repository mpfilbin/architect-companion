<script lang="ts">
  import { PRINCIPLE_CATEGORIES, PRINCIPLE_STATUSES } from "../../domain/principles";
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  import PrincipleEditor from "./PrincipleEditor.svelte";

  let {
    host,
    project,
    item,
    onroute,
  }: { host: WorkspaceHost; project: ProjectState; item: string | null; onroute: (item: string | null) => void } = $props();

  // svelte-ignore state_referenced_locally -- the component is remounted when the project changes
  const current = project.current;
  let items = $derived($current?.snapshot.principles.items ?? []);
  let accepted = $derived(items.filter((entry) => entry.status === "accepted").length);

  const label = (list: { value: string; label: string }[], value: string) => list.find((entry) => entry.value === value)?.label ?? value;
</script>

{#if item !== null}
  {#key item}
    <PrincipleEditor {host} {project} id={item} onclose={() => onroute(null)} onsaved={(id) => onroute(id)} />
  {/key}
{:else}
  <div class="ac-module-header">
    <h2>Principles</h2>
    {#if items.length > 0}<span class="ac-muted">{accepted} of {items.length} accepted</span>{/if}
    <span class="ac-spacer"></span>
    <button class="mod-cta ac-add" onclick={() => onroute("")}>Add</button>
  </div>
  {#if items.length === 0}
    <div class="ac-empty">
      <p><strong>No principles yet</strong></p>
      <p>Write down the rules that should guide decisions on this project, why each holds, and what it asks of you.</p>
    </div>
  {:else}
    <table class="ac-table">
      <thead><tr><th>ID</th><th>Principle</th><th>Category</th><th>Status</th></tr></thead>
      <tbody>
        {#each items as entry, index (`${index}-${entry.id}`)}
          <tr onclick={() => onroute(entry.id)}>
            <td class="ac-adr-id">{entry.id}</td>
            <td><button class="ac-link">{entry.name}</button><div class="ac-muted">{entry.statement}</div></td>
            <td>{label(PRINCIPLE_CATEGORIES, entry.category)}</td>
            <td>{label(PRINCIPLE_STATUSES, entry.status)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
{/if}

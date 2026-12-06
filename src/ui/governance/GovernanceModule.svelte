<script lang="ts">
  import { nonCompliant, outcomeTone, reviewOutcomeLabel, reviewStatusLabel } from "../../domain/reviews";
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  import ReviewEditor from "./ReviewEditor.svelte";

  let {
    host,
    project,
    item,
    onroute,
  }: { host: WorkspaceHost; project: ProjectState; item: string | null; onroute: (item: string | null) => void } = $props();

  // svelte-ignore state_referenced_locally -- the component is remounted when the project changes
  const current = project.current;
  let items = $derived($current?.snapshot.reviews.items ?? []);
  let failed = $derived(nonCompliant(items).length);
  let done = $derived(items.filter((entry) => entry.status === "done").length);

  const subject = (entry: (typeof items)[number]): string => {
    const count = entry.workPackageIds.length + entry.blockIds.length;
    return count === 0 ? "" : `${count} ${count === 1 ? "item" : "items"} reviewed`;
  };
</script>

{#if item !== null}
  {#key item}
    <ReviewEditor {host} {project} id={item} onclose={() => onroute(null)} onsaved={(id) => onroute(id)} />
  {/key}
{:else}
  <div class="ac-module-header">
    <h2>Governance</h2>
    {#if items.length > 0}<span class="ac-muted">{done} of {items.length} done{failed > 0 ? ` · ${failed} non-compliant` : ""}</span>{/if}
    <span class="ac-spacer"></span>
    <button class="mod-cta ac-add" onclick={() => onroute("")}>Add compliance review</button>
  </div>
  {#if items.length === 0}
    <div class="ac-empty">
      <p><strong>No compliance reviews yet</strong></p>
      <p>Record that delivered work was checked against the architecture, what was found, and any departure that was accepted.</p>
    </div>
  {:else}
    <table class="ac-table">
      <thead><tr><th>ID</th><th>Review</th><th>Status</th><th>Outcome</th><th>Date</th></tr></thead>
      <tbody>
        {#each items as entry, index (`${index}-${entry.id}`)}
          <tr onclick={() => onroute(entry.id)}>
            <td class="ac-adr-id">{entry.id}</td>
            <td><button class="ac-link">{entry.name}</button>{#if subject(entry) || entry.reviewer}<div class="ac-muted">{[subject(entry), entry.reviewer].filter(Boolean).join(" · ")}</div>{/if}</td>
            <td>{reviewStatusLabel(entry.status)}</td>
            <td>{#if entry.status === "done"}<span class="ac-badge ac-badge-{outcomeTone(entry.outcome)} ac-badge-plain">{reviewOutcomeLabel(entry.outcome)}</span>{:else}<span class="ac-muted">–</span>{/if}</td>
            <td>{entry.date}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
{/if}

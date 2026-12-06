<script lang="ts">
  import { changeAssessmentLabel, changeStatusLabel, changeStatusTone, openChangeRequests } from "../../domain/change-requests";
  import { nonCompliant, outcomeTone, reviewOutcomeLabel, reviewStatusLabel } from "../../domain/reviews";
  import Tabs from "../components/Tabs.svelte";
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  import ChangeEditor from "./ChangeEditor.svelte";
  import ReviewEditor from "./ReviewEditor.svelte";

  let {
    host,
    project,
    item,
    tab,
    onroute,
  }: {
    host: WorkspaceHost;
    project: ProjectState;
    item: string | null;
    tab: string | null;
    onroute: (item: string | null, tab: string | null) => void;
  } = $props();

  const TABS = [
    { id: "reviews", label: "Compliance reviews" },
    { id: "changes", label: "Change requests" },
  ];

  // svelte-ignore state_referenced_locally -- the component is remounted when the project changes
  const current = project.current;
  let active = $derived(tab && TABS.some((t) => t.id === tab) ? tab : "reviews");
  let reviews = $derived($current?.snapshot.reviews.items ?? []);
  let requests = $derived($current?.snapshot.changeRequests.items ?? []);
  let failed = $derived(nonCompliant(reviews).length);
  let done = $derived(reviews.filter((entry) => entry.status === "done").length);
  let open = $derived(openChangeRequests(requests).length);

  const subject = (entry: (typeof reviews)[number]): string => {
    const count = entry.workPackageIds.length + entry.blockIds.length;
    return count === 0 ? "" : `${count} ${count === 1 ? "item" : "items"} reviewed`;
  };
  const affected = (entry: (typeof requests)[number]): string => {
    const count = entry.workPackageIds.length + entry.blockIds.length;
    return count === 0 ? "" : `${count} ${count === 1 ? "item" : "items"} affected`;
  };
</script>

{#if item !== null}
  {#key `${active}:${item}`}
    {#if active === "changes"}
      <ChangeEditor {host} {project} id={item} onclose={() => onroute(null, active)} onsaved={(id) => onroute(id, active)} />
    {:else}
      <ReviewEditor {host} {project} id={item} onclose={() => onroute(null, active)} onsaved={(id) => onroute(id, active)} />
    {/if}
  {/key}
{:else}
  <div class="ac-module-header">
    <h2>Governance</h2>
    {#if active === "reviews" && reviews.length > 0}
      <span class="ac-muted">{done} of {reviews.length} done{failed > 0 ? ` · ${failed} non-compliant` : ""}</span>
    {:else if active === "changes" && requests.length > 0}
      <span class="ac-muted">{open} of {requests.length} open</span>
    {/if}
    <span class="ac-spacer"></span>
    <button class="mod-cta ac-add" onclick={() => onroute("", active)}>{active === "changes" ? "Add change request" : "Add compliance review"}</button>
  </div>
  <Tabs tabs={TABS} {active} onselect={(id) => onroute(null, id)}>
  {#if active === "changes"}
    {#if requests.length === 0}
      <div class="ac-empty">
        <p><strong>No change requests yet</strong></p>
        <p>Record requests to change the architecture once it is in place, how big each change is, and whether it needs a new ADM cycle.</p>
      </div>
    {:else}
      <table class="ac-table">
        <thead><tr><th>ID</th><th>Change request</th><th>Status</th><th>Assessment</th><th>Raised</th></tr></thead>
        <tbody>
          {#each requests as entry, index (`${index}-${entry.id}`)}
            <tr onclick={() => onroute(entry.id, "changes")}>
              <td class="ac-adr-id">{entry.id}</td>
              <td><button class="ac-link">{entry.name}</button>{#if affected(entry) || entry.source}<div class="ac-muted">{[affected(entry), entry.source].filter(Boolean).join(" · ")}</div>{/if}</td>
              <td><span class="ac-badge ac-badge-{changeStatusTone(entry.status)} ac-badge-plain">{changeStatusLabel(entry.status)}</span></td>
              <td>{changeAssessmentLabel(entry.assessment)}</td>
              <td>{entry.raisedOn}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {:else if reviews.length === 0}
    <div class="ac-empty">
      <p><strong>No compliance reviews yet</strong></p>
      <p>Record that delivered work was checked against the architecture, what was found, and any departure that was accepted.</p>
    </div>
  {:else}
    <table class="ac-table">
      <thead><tr><th>ID</th><th>Review</th><th>Status</th><th>Outcome</th><th>Date</th></tr></thead>
      <tbody>
        {#each reviews as entry, index (`${index}-${entry.id}`)}
          <tr onclick={() => onroute(entry.id, "reviews")}>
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
  </Tabs>
{/if}

<!-- src/ui/requirements/RequirementsModule.svelte -->
<script lang="ts">
  import { ELICITATION } from "../../domain/catalog";
  import { qualifyAll } from "../../domain/checks";
  import { REQUIREMENT_PRIORITIES, REQUIREMENT_STATUSES, REQUIREMENT_TYPES, requirementsForQuestion } from "../../domain/requirements";
  import type { RequirementType } from "../../domain/types";
  import Tabs from "../components/Tabs.svelte";
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  import RequirementEditor from "./RequirementEditor.svelte";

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
    { id: "register", label: "Register" },
    { id: "elicit", label: "Elicit" },
    { id: "qualify", label: "Qualify" },
  ];

  // svelte-ignore state_referenced_locally -- the component is remounted when the project changes
  const current = project.current;
  let active = $derived(tab && TABS.some((t) => t.id === tab) ? tab : "register");
  let items = $derived($current?.snapshot.requirements.items ?? []);
  // A rejected requirement is not going to be built, so it is not asked to be qualified (the Overview agrees).
  let flags = $derived(qualifyAll(items.filter((item) => item.status !== "rejected")));
  let seed = $state<{ type: RequirementType; notes: string } | null>(null);

  const label = <T extends string>(list: { value: T; label: string }[], value: T) =>
    list.find((entry) => entry.value === value)?.label ?? value;

  function openNew(next: { type: RequirementType; notes: string } | null = null): void {
    seed = next;
    onroute("", active);
  }
</script>

{#if item !== null}
  {#key item}
    <RequirementEditor
      {host}
      {project}
      id={item}
      seed={item === "" ? seed : null}
      onclose={() => onroute(null, active)}
      onsaved={(id) => onroute(id, active)}
    />
  {/key}
{:else}
  <div class="ac-module-header">
    <h2>Requirements</h2>
    <span class="ac-muted">{flags.length ? `${flags.length} need qualification` : `${items.length} captured`}</span>
    <span class="ac-spacer"></span>
    <button class="mod-cta ac-add" onclick={() => openNew()}>Add</button>
  </div>
  <Tabs tabs={TABS} {active} onselect={(id) => onroute(null, id)}>

  {#if active === "register"}
    {#if items.length === 0}
      <div class="ac-empty">
        <p><strong>No requirements yet</strong></p>
        <p>Capture what the system must do, the qualities it must show, and the constraints it cannot break.</p>
      </div>
    {:else}
      <table class="ac-table">
        <thead><tr><th>ID</th><th>Statement</th><th>Type</th><th>Priority</th><th>Status</th></tr></thead>
        <tbody>
          {#each items as entry, index (`${index}-${entry.id}`)}
            <tr onclick={() => onroute(entry.id, active)}>
              <td class="ac-adr-id">{entry.id}</td>
              <!-- A button, so the register can be opened from the keyboard; its click reaches the row's handler. -->
              <td><button class="ac-link">{entry.statement || "Untitled"}</button></td>
              <td>{label(REQUIREMENT_TYPES, entry.type)}</td>
              <td>{label(REQUIREMENT_PRIORITIES, entry.priority)}</td>
              <td>{label(REQUIREMENT_STATUSES, entry.status)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {:else if active === "elicit"}
    <p class="ac-muted">Use the questions to draw out a statement. Capture creates a draft with the question in the notes.</p>
    {#each ELICITATION as group (group.category)}
      {@const captured = group.questions.map((question) => requirementsForQuestion(question, items))}
      <section class="ac-section ac-elicit-card">
        <div class="ac-elicit-header">
          <h3>{group.category}</h3>
          <span class="ac-badge ac-badge-blue ac-badge-plain ac-elicit-type">{label(REQUIREMENT_TYPES, group.type)}</span>
          <span class="ac-spacer"></span>
          <span class="ac-muted ac-elicit-progress">{captured.filter((found) => found.length > 0).length} of {group.questions.length} captured</span>
        </div>
        {#each group.questions as question, index (question)}
          <div class="ac-project-row ac-elicit-question">
            {#if captured[index].length > 0}<span class="ac-captured-mark" aria-label="Captured">✓</span>{/if}
            <span class="ac-muted">{question}</span>
            {#each captured[index] as requirement, n (`${n}-${requirement.id}`)}
              <button class="ac-link" onclick={() => onroute(requirement.id, active)}>{requirement.id}</button>
            {/each}
            <button class="ac-capture" onclick={() => openNew({ type: group.type, notes: question })}>
              {captured[index].length > 0 ? "Capture another" : "Capture"}
            </button>
          </div>
        {/each}
      </section>
    {/each}
  {:else}
    {#if flags.length === 0}
      <div class="ac-callout ac-callout-green">Nothing flagged. Statements have a source, and quality items have a measure.</div>
    {:else}
      {#each flags as flag, index (`${index}-${flag.id}`)}
        {@const entry = items.find((candidate) => candidate.id === flag.id)}
        {#if entry}
          <div class="ac-issue">
            <div class="ac-issue-title">{entry.id} {entry.statement || "Untitled"}</div>
            {#each flag.issues as issue (issue)}<div class="ac-muted">{issue}</div>{/each}
            <button onclick={() => onroute(entry.id, active)}>Edit</button>
          </div>
        {/if}
      {/each}
    {/if}
  {/if}
  </Tabs>
{/if}

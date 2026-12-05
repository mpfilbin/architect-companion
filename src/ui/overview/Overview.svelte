<script lang="ts">
  import { projectHealth } from "../../domain/health";
  import StatusBadge from "../components/StatusBadge.svelte";
  import type { ModuleId, WorkspaceHost } from "../host";
  import { EditDetailsModal } from "../modals/EditDetailsModal";
  import { isModuleEnabled } from "../modules";
  import { healthRoute } from "../references";
  import { openExportReport } from "../report/export-report";
  import type { ProjectState } from "../state";
  import { buildTiles } from "./tiles";

  let {
    host,
    project,
    onnavigate,
  }: {
    host: WorkspaceHost;
    project: ProjectState;
    onnavigate: (module: ModuleId, item?: string | null, tab?: string | null) => void;
  } = $props();

  // svelte-ignore state_referenced_locally -- the component is remounted when the project changes
  const current = project.current;
  let view = $derived($current);
  let issues = $derived(view ? projectHealth(view.snapshot) : []);
  let tiles = $derived(view ? buildTiles(view.summary) : []);
  let recent = $derived(view ? [...view.snapshot.adrs].sort((a, b) => b.id.localeCompare(a.id)).slice(0, 5) : []);

  function editDetails(): void {
    if (!view) return;
    new EditDetailsModal(host.app, view.snapshot.meta, async (name, description) => {
      const result = await project.run((store) => store.updateMeta(name, description));
      if (!result.ok) return false;
      await host.plugin.rememberProject(project.store.root, result.value.name);
      return true;
    }).open();
  }
</script>

{#if view}
  <div class="ac-module-header">
    <h2>{view.summary.name}</h2>
    <span class="ac-muted">{view.summary.description || "Project overview"}</span>
    <span class="ac-spacer"></span>
    <button class="ac-export-report" onclick={() => openExportReport(host.app, host.plugin, project)}>Export report</button>
    <button class="ac-edit-details" onclick={editDetails}>Edit details</button>
  </div>

  {#if view.problems.length > 0}
    <section class="ac-section">
      {#each view.problems as problem (problem.file)}
        <p class="ac-warning">{problem.message}</p>
      {/each}
    </section>
  {/if}

  <section class="ac-section">
    <h3>Needs attention</h3>
    {#if issues.length === 0}
      <p class="ac-empty">Nothing needs attention.</p>
    {:else}
      <ul class="ac-issues">
        {#each issues as issue (issue.id)}
          {@const target = healthRoute(issue.to)}
          <li class="ac-issue ac-issue-{issue.tone}">
            {#if target && isModuleEnabled(target.module)}
              <button class="ac-link" onclick={() => (target.tab ? onnavigate(target.module, null, target.tab) : onnavigate(target.module))}>
                <span class="ac-issue-title">{issue.title}</span>
              </button>
            {:else}
              <div class="ac-issue-title">{issue.title}</div>
            {/if}
            <div class="ac-muted">{issue.detail}</div>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <section class="ac-section">
    <h3>Workspace</h3>
    <div class="ac-tiles">
      {#each tiles as tile (tile.module)}
        <button
          class="ac-tile"
          disabled={!tile.enabled}
          title={tile.enabled ? tile.label : "Coming in a later version"}
          onclick={() => tile.enabled && onnavigate(tile.module as ModuleId)}
        >
          <span class="ac-tile-count">{tile.count}</span>
          <span>{tile.label}</span>
          <span class="ac-muted">{tile.detail}</span>
        </button>
      {/each}
    </div>
  </section>

  <section class="ac-section">
    <h3>Recent decisions</h3>
    {#if recent.length === 0}
      <p class="ac-empty">No decisions yet.</p>
    {:else}
      <ul class="ac-list">
        {#each recent as adr (adr.fileName)}
          <li>
            <button class="ac-list-row ac-recent-adr" onclick={() => onnavigate("decisions", adr.fileName)}>
              <span class="ac-adr-id">{adr.id}</span>
              <span>{adr.title}</span>
              <StatusBadge status={adr.status} />
              <span class="ac-muted">{adr.date}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/if}

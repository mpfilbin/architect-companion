<!-- src/ui/Welcome.svelte -->
<script lang="ts">
  import { normalizePath } from "obsidian";
  import { onMount } from "svelte";
  import { PROJECT_FILES } from "../storage/paths";
  import type { ProjectRef } from "../domain/project-ref";
  import Icon from "./components/Icon.svelte";
  import type { WorkspaceHost } from "./host";
  import { FolderSuggestModal } from "./modals/FolderSuggestModal";
  import { InitProjectModal } from "./modals/InitProjectModal";
  import { NewProjectModal } from "./modals/NewProjectModal";

  let { host }: { host: WorkspaceHost } = $props();

  // svelte-ignore state_referenced_locally -- Workspace is remounted on every setState, so this prop is fixed for the life of the component
  let recents = $state(host.plugin.settings.recentProjects.slice());
  let vaultProjects = $state<ProjectRef[]>([]);

  onMount(() => {
    void host.plugin.findProjects().then((found) => (vaultProjects = found));
  });

  function exists(path: string): boolean {
    return host.app.vault.getFileByPath(normalizePath(`${path}/${PROJECT_FILES.meta}`)) !== null;
  }

  function newProject(): void {
    new NewProjectModal(host.app, (parent, name, description) => host.plugin.createProject(parent, name, description), (root) => host.setProject(root)).open();
  }

  function initFolder(): void {
    new FolderSuggestModal(host.app, (folder) => {
      new InitProjectModal(host.app, folder.path, (path, name, description) => host.plugin.initializeProject(path, name, description), (root) => host.setProject(root)).open();
    }).open();
  }

  async function forget(path: string): Promise<void> {
    await host.plugin.forgetProject(path);
    recents = host.plugin.settings.recentProjects.slice();
  }
</script>

<div class="ac-welcome">
  <h2>Architect Companion</h2>
  <p class="ac-muted">Styles, decisions, quality attributes, and diagrams</p>
  <div class="ac-actions">
    <button class="mod-cta" onclick={newProject}>New project…</button>
    <button onclick={initFolder}>Initialize a folder…</button>
  </div>

  <section class="ac-section">
    <h3>Recent projects</h3>
    {#if recents.length === 0}
      <p class="ac-empty">No recent projects</p>
    {:else}
      <ul class="ac-list">
        {#each recents as item (item.path)}
          <li class="ac-project-row">
            <button disabled={!exists(item.path)} onclick={() => host.setProject(item.path)}>
              <span>{item.name}</span>
              <span class="ac-muted">&nbsp;{exists(item.path) ? item.path : "Folder not found"}</span>
            </button>
            <button class="clickable-icon" aria-label="Remove from recent projects" onclick={() => forget(item.path)}>
              <Icon name="x" />
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <section class="ac-section">
    <h3>Projects in this vault</h3>
    {#if vaultProjects.length === 0}
      <p class="ac-empty">No projects found in this vault.</p>
    {:else}
      <ul class="ac-list">
        {#each vaultProjects as item (item.path)}
          <li class="ac-project-row">
            <button onclick={() => host.setProject(item.path)}>
              <span>{item.name}</span>
              <span class="ac-muted">&nbsp;{item.path}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
</div>

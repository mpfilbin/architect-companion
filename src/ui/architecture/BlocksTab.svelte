<script lang="ts">
  import { get } from "svelte/store";
  import { BLOCK_STATES, domainLabel, stateLabel, stateTone, viewBlocks, type BlockView } from "../../domain/gaps";
  import { packagesCovering } from "../../domain/roadmap";
  import type { BuildingBlock } from "../../domain/types";
  import type { WorkspaceHost } from "../host";
  import { confirmAction } from "../modals/ConfirmModal";
  import type { ProjectState } from "../state";
  import { addBlock, editBlock } from "./block-editor";

  let { host, project, blocks, kinds }: { host: WorkspaceHost; project: ProjectState; blocks: BuildingBlock[]; kinds: string[] } =
    $props();

  const VIEWS: { id: BlockView; label: string }[] = [
    { id: "all", label: "All" },
    { id: "baseline", label: "Baseline" },
    { id: "target", label: "Target" },
  ];
  /** Which of the Baseline and Target buttons shows a block in each state. */
  const STATE_VIEWS: Record<BuildingBlock["state"], string> = {
    retained: "Shown in both Baseline and Target.",
    changed: "Shown in both Baseline and Target.",
    retired: "Shown in Baseline only.",
    new: "Shown in Target only.",
  };
  let view = $state<BlockView>("all");
  let helpOpen = $state(false);
  let shown = $derived(viewBlocks(blocks, view));

  const times = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

  async function remove(block: BuildingBlock): Promise<void> {
    const dependents = blocks.filter((other) => other.id !== block.id && other.dependsOn.includes(block.id)).length;
    const roadmap = get(project.current)?.snapshot.roadmap;
    const covering = roadmap ? packagesCovering(roadmap, block.id).length : 0;
    const effects = [
      dependents > 0 ? `${times(dependents, "other block depends", "other blocks depend")} on it, and ${dependents === 1 ? "loses" : "lose"} that dependency` : "",
      covering > 0 ? `${times(covering, "work package covers", "work packages cover")} it and will point at a missing block` : "",
    ].filter(Boolean);
    const message = `${block.name || "This block"} is removed, with its responsibility, technology and dependencies.${effects.length ? ` ${effects.join("; ")}.` : ""} This cannot be undone.`;
    if (!(await confirmAction(host.app, { title: `Remove ${block.name || "block"}?`, message, confirmText: "Remove" }))) return;
    await project.run((store) => store.removeBlock(block.id));
  }
</script>

<div class="ac-actions ac-blocks-actions">
  {#if blocks.length > 0}
    <div class="ac-view-filter" role="group" aria-label="Show blocks">
      {#each VIEWS as option (option.id)}
        <button class="ac-view-option" class:is-active={view === option.id} aria-pressed={view === option.id} onclick={() => (view = option.id)}>{option.label}</button>
      {/each}
    </div>
  {/if}
  <button class="ac-block-help-toggle" aria-expanded={helpOpen} aria-controls="ac-block-help" onclick={() => (helpOpen = !helpOpen)}>
    {helpOpen ? "Hide help" : "What are building blocks?"}
  </button>
  <button class="mod-cta ac-add-block" onclick={() => addBlock(host, project, kinds)}>Add block</button>
</div>
{#if helpOpen}
<section class="ac-block-help" id="ac-block-help" aria-labelledby="ac-block-help-title">
  <div class="ac-block-help-header">
    <h4 id="ac-block-help-title">About building blocks</h4>
    <button class="ac-block-help-close" aria-label="Close help" onclick={() => (helpOpen = false)}>Close</button>
  </div>
  <p>
    A <strong>building block</strong> is a distinct part of the system that you can name and reason about on its own:
    a layer, module, service, database, queue or external system, or on the business side a capability, process or role.
    Give each one a kind, a domain (business, application, data or technology), what it is responsible for, and the blocks it depends on.
  </p>
  <p>
    The <strong>baseline</strong> is the architecture as it is today. The <strong>target</strong> is the architecture you are moving to.
    Each block's state says where it belongs:
  </p>
  <ul>
    {#each BLOCK_STATES as option (option.value)}
      <li><strong>{option.label}.</strong> {option.detail} {STATE_VIEWS[option.value]}</li>
    {/each}
  </ul>
  <p>
    The <em>Baseline</em> and <em>Target</em> buttons above show each side. A block that is not retained is a <em>gap</em>:
    the <em>Gap analysis</em> tab lists them, and the Roadmap turns them into work.
  </p>
</section>
{/if}
{#if blocks.length === 0}
  <div class="ac-empty">
    <p><strong>No building blocks yet</strong></p>
    <p>Add the layers, modules, services, or processing units that make up the system.</p>
  </div>
{:else if shown.length === 0}
  <div class="ac-empty"><p><strong>No building blocks here</strong></p><p>None of the blocks belong to the {view}.</p></div>
{:else}
  <ul class="ac-list">
    {#each shown as block, index (`${index}-${block.id}`)}
      <li class="ac-block-row">
        <span class="ac-style-text">
          <span class="ac-block-title">
            <strong>{block.name}</strong>
            {#if block.kind}<span class="ac-badge ac-badge-blue ac-badge-plain ac-block-kind">{block.kind}</span>{/if}
            {#if block.domain}<span class="ac-badge ac-badge-purple ac-badge-plain ac-block-domain">{domainLabel(block.domain)}</span>{/if}
            {#if block.state !== "retained"}
              <span class="ac-badge ac-badge-{stateTone(block.state)} ac-badge-plain ac-block-state" title={BLOCK_STATES.find((s) => s.value === block.state)?.detail}>{stateLabel(block.state)}</span>
            {/if}
          </span>
          {#if block.responsibility}<span class="ac-muted">{block.responsibility}</span>{/if}
        </span>
        <button class="ac-edit-block" onclick={() => editBlock(host, project, blocks, kinds, block)}>Edit</button>
        <button class="ac-remove-block" onclick={() => remove(block)}>Remove</button>
      </li>
    {/each}
  </ul>
{/if}

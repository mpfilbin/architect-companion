<script lang="ts">
  import { styleById } from "../../domain/catalog";
  import { BLOCK_STATES, gapCounts, gapsByDomain, inBaseline, inTarget, stateLabel, stateTone } from "../../domain/gaps";
  import { ORDERED_STYLES } from "../../domain/architecture";
  import type { ArchitectureDoc, BuildingBlock } from "../../domain/types";
  import FieldLabel from "../components/FieldLabel.svelte";
  import { useDialogs } from "../ports";
  import type { ProjectState } from "../state";
  import { packagesCovering } from "../../domain/roadmap";
  import { editBlock } from "./block-editor";

  let { project, doc, kinds }: { project: ProjectState; doc: ArchitectureDoc; kinds: string[] } = $props();
  const dialogs = useDialogs();

  // svelte-ignore state_referenced_locally -- the tab is remounted when the project changes
  const current = project.current;
  let roadmap = $derived($current?.snapshot.roadmap ?? { transitions: [], workPackages: [] });
  let counts = $derived(gapCounts(doc.blocks));
  let groups = $derived(gapsByDomain(doc.blocks));
  let target = $derived(styleById(doc.primaryStyleId));

  function chooseToday(event: Event): void {
    const value = (event.currentTarget as HTMLSelectElement).value;
    void project.run((store) => store.setBaselineStyle(value));
  }

  const open = (block: BuildingBlock) => editBlock(dialogs, project, doc.blocks, kinds, block);
</script>

<div class="ac-gap-styles">
  <label class="ac-field ac-gap-today">
    <FieldLabel label="Style today" help="gap.styleToday" />
    <select class="dropdown" name="styleToday" value={doc.baselineStyleId} onchange={chooseToday}>
      <option value="">Not recorded</option>
      {#each ORDERED_STYLES as style (style.id)}<option value={style.id}>{style.name}</option>{/each}
    </select>
  </label>
  <span class="ac-gap-arrow" aria-hidden="true">→</span>
  <div class="ac-gap-target">
    <span class="ac-field-label">Target style</span>
    <span>{target?.name ?? "Not chosen"}</span>
  </div>
</div>

{#if doc.blocks.length === 0}
  <div class="ac-empty">
    <p><strong>No building blocks yet</strong></p>
    <p>Add building blocks first, then mark the ones that change, go or arrive.</p>
  </div>
{:else}
  <ul class="ac-gap-counts">
    {#each BLOCK_STATES as state (state.value)}
      <li><span class="ac-badge ac-badge-{stateTone(state.value)} ac-badge-plain" title={state.detail}>{state.label}</span> {counts[state.value]}</li>
    {/each}
  </ul>
  {#if groups.length === 0}
    <div class="ac-empty">
      <p><strong>No gaps</strong></p>
      <p>Every building block is retained. Open a block and set its state to Changed, Retired or New to see it here.</p>
    </div>
  {:else}
    <table class="ac-table ac-gap-table">
      <thead><tr><th>Block</th><th>Baseline</th><th>Target</th><th>Change</th><th>What changes</th><th>Work package</th></tr></thead>
      {#each groups as group (group.domain)}
        <tbody>
          <tr class="ac-gap-group"><th colspan="6">{group.label}</th></tr>
          {#each group.blocks as block, index (`${index}-${block.id}`)}
            <tr onclick={() => open(block)}>
              <td><button class="ac-link">{block.name}</button>{#if block.kind}<div class="ac-muted">{block.kind}</div>{/if}</td>
              <td aria-label={inBaseline(block) ? "In the baseline" : "Not in the baseline"}>{inBaseline(block) ? "✓" : "–"}</td>
              <td aria-label={inTarget(block) ? "In the target" : "Not in the target"}>{inTarget(block) ? "✓" : "–"}</td>
              <td><span class="ac-badge ac-badge-{stateTone(block.state)} ac-badge-plain">{stateLabel(block.state)}</span></td>
              <td>{block.change}</td>
              <td>{#each packagesCovering(roadmap, block.id) as item, i (item.id)}{i > 0 ? ", " : ""}{item.name}{:else}<span class="ac-muted">None</span>{/each}</td>
            </tr>
          {/each}
        </tbody>
      {/each}
    </table>
  {/if}
{/if}

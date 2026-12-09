<script lang="ts">
  import { statusLabel } from "../../domain/roadmap";
  import { transformationMatrix, type StageCell } from "../../domain/transformation";
  import type { BuildingBlock, RoadmapDoc } from "../../domain/types";

  let { blocks, roadmap }: { blocks: BuildingBlock[]; roadmap: RoadmapDoc } = $props();

  /** Retained blocks look the same at every stage, so they are shown only on request. Not saved. */
  let showRetained = $state(false);
  let retained = $derived(blocks.filter((block) => block.state === "retained").length);
  let groups = $derived(transformationMatrix(blocks, roadmap, showRetained));
  /** The block's name, the baseline, each transition and the target. */
  let columns = $derived(roadmap.transitions.length + 3);

  const LABEL: Record<StageCell["kind"], string> = {
    present: "In place",
    absent: "Not there",
    changing: "Changes",
    retiring: "Retired",
    arriving: "New",
    unscheduled: "Not scheduled",
  };

  /** What a cell means, said in full: for the hover text and for screen readers. */
  function describe(cell: StageCell, stage: string): string {
    if (cell.kind === "unscheduled") return "No transition has a work package for this change yet";
    if (cell.packages.length === 0) return `${LABEL[cell.kind]} at ${stage}`;
    const packages = cell.packages.map((item) => `${item.name || item.id} (${statusLabel(item.status).toLowerCase()})`).join(", ");
    return `${LABEL[cell.kind]} in ${stage}, ${cell.done ? "done" : "planned"}: ${packages}`;
  }

  const stageName = (index: number): string =>
    index === 0 ? "the baseline" : index > roadmap.transitions.length ? "the target" : roadmap.transitions[index - 1].name || roadmap.transitions[index - 1].id;
</script>

<section class="ac-transformation" aria-labelledby="ac-transformation-title">
  <header class="ac-transformation-header">
    <h3 id="ac-transformation-title">How the architecture changes</h3>
    {#if retained > 0}
      <label class="ac-transformation-retained"><input type="checkbox" bind:checked={showRetained} /> Show retained blocks ({retained})</label>
    {/if}
  </header>
  {#if groups.length === 0}
    <p class="ac-muted">
      {blocks.length === 0 ? "No building blocks yet." : "No building block changes."} Mark blocks as changed, retired or new on the Architecture
      module's Gap analysis tab, and cover them with work packages, to see each one's journey here.
    </p>
  {:else}
    <div class="ac-transformation-scroll">
      <table class="ac-transformation-table">
        <thead>
          <tr>
            <th scope="col" class="ac-transformation-block">Building block</th>
            <th scope="col" class="ac-stage-end">Baseline</th>
            {#each roadmap.transitions as transition (transition.id)}
              <th scope="col">{transition.name || transition.id}{#if transition.timing}<span class="ac-muted">{transition.timing}</span>{/if}</th>
            {/each}
            <th scope="col" class="ac-stage-end">Target</th>
          </tr>
        </thead>
        {#each groups as group (group.domain)}
          <tbody>
            <tr class="ac-transformation-domain"><th scope="rowgroup" colspan={columns}>{group.label}</th></tr>
            {#each group.rows as row (row.block.id)}
              <tr class:is-retained={row.block.state === "retained"}>
                <th scope="row" class="ac-transformation-block">{row.block.name || row.block.id}</th>
                {#each row.cells as cell, index (index)}
                  {@const said = describe(cell, stageName(index))}
                  <td class="ac-stage ac-stage-{cell.kind}" class:is-done={cell.done} title={said} aria-label={said}>
                    {#if cell.kind === "present"}<span class="ac-stage-dot" aria-hidden="true"></span>
                    {:else if cell.kind === "absent"}<span class="ac-stage-none" aria-hidden="true">–</span>
                    {:else}<span class="ac-stage-mark" aria-hidden="true">{LABEL[cell.kind]}</span>{/if}
                  </td>
                {/each}
              </tr>
            {/each}
          </tbody>
        {/each}
      </table>
    </div>
    <p class="ac-transformation-legend ac-muted">
      <span><span class="ac-stage-dot" aria-hidden="true"></span> In place</span>
      <span><span class="ac-stage-none" aria-hidden="true">–</span> Not there</span>
      <span class="ac-stage-changing"><span class="ac-stage-mark">Changes</span></span>
      <span class="ac-stage-retiring"><span class="ac-stage-mark">Retired</span></span>
      <span class="ac-stage-arriving"><span class="ac-stage-mark">New</span></span>
      <span>Filled when its work packages are done, outlined while planned.</span>
    </p>
  {/if}
</section>

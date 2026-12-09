<script lang="ts">
  import { TOPOLOGY_HEIGHT, TOPOLOGY_WIDTH, topologyFor, type TopologyShape } from "./topology";

  /** A style's topology schematic as inline SVG, coloured by the theme (see .ac-topology in src/styles/modules/_style-topology.scss). */
  let { styleId, styleName, pattern = "" }: { styleId: string; styleName: string; pattern?: string } = $props();
  let topology = $derived(topologyFor(styleId, pattern));
  let marker = $derived(`ac-topology-arrow-${styleId}`);

  const RY = 6;
  /** A cylinder's body: the side walls and the bottom curve; the top ellipse is drawn separately. */
  function cylinder(s: TopologyShape): string {
    const rx = s.w / 2;
    return `M ${s.x} ${s.y + RY} v ${s.h - 2 * RY} a ${rx} ${RY} 0 0 0 ${s.w} 0 v ${-(s.h - 2 * RY)}`;
  }
</script>

{#if topology}
  <figure class="ac-topology">
    <svg viewBox="0 0 {TOPOLOGY_WIDTH} {TOPOLOGY_HEIGHT}" role="img" aria-label="Topology of {styleName}: {topology.description}">
      <defs>
        <marker id={marker} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path class="ac-topology-arrowhead" d="M 0 0 L 10 5 L 0 10 z" />
        </marker>
      </defs>
      {#each topology.shapes as shape, index (index)}
        {#if shape.kind === "group"}
          <rect class="ac-topology-group" x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx="6" />
          <text class="ac-topology-group-label" x={shape.x + 8} y={shape.y + 14}>{shape.label}</text>
        {:else if shape.kind === "db"}
          <g class="ac-topology-db" class:is-accent={shape.accent}>
            <path d={cylinder(shape)} />
            <ellipse cx={shape.x + shape.w / 2} cy={shape.y + RY} rx={shape.w / 2} ry={RY} />
            <text x={shape.x + shape.w / 2} y={shape.y + shape.h / 2 + RY / 2}>{shape.label}</text>
          </g>
        {:else}
          <g class="ac-topology-box" class:is-accent={shape.accent}>
            <rect x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx="4" />
            <text x={shape.x + shape.w / 2} y={shape.labelTop ? shape.y + 12 : shape.y + shape.h / 2}>{shape.label}</text>
          </g>
        {/if}
      {/each}
      {#each topology.edges as line, index (index)}
        <line
          class="ac-topology-edge"
          class:is-dashed={line.dashed}
          x1={line.from[0]}
          y1={line.from[1]}
          x2={line.to[0]}
          y2={line.to[1]}
          marker-end="url(#{marker})"
          marker-start={line.both ? `url(#${marker})` : undefined}
        />
      {/each}
    </svg>
  </figure>
{/if}

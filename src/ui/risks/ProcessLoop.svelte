<script lang="ts">
  /**
   * The risk process as a loop, drawn with the topology schematic's classes (see .ac-topology in src/styles/modules/_style-topology.scss).
   * Classify feeds the ring; Monitor leads back to Identify for new risks, and to Mitigate while a residual risk is
   * still unacceptable.
   */
  const WIDTH = 420;
  const HEIGHT = 230;
  const H = 34;

  interface Step {
    label: string;
    x: number;
    y: number;
    w: number;
  }
  const classify: Step = { label: "Classify", x: 6, y: 6, w: 90 };
  const identify: Step = { label: "Identify", x: 150, y: 6, w: 120 };
  const initial: Step = { label: "Assess initial", x: 292, y: 74, w: 120 };
  const mitigate: Step = { label: "Mitigate", x: 240, y: 182, w: 120 };
  const residual: Step = { label: "Assess residual", x: 60, y: 182, w: 120 };
  const monitor: Step = { label: "Monitor", x: 8, y: 74, w: 120 };
  const steps = [classify, identify, initial, mitigate, residual, monitor];

  type Point = [number, number];
  interface Edge {
    from: Point;
    to: Point;
    dashed?: boolean;
  }
  const mid = (s: Step): number => s.x + s.w / 2;
  const edges: Edge[] = [
    { from: [classify.x + classify.w, 23], to: [identify.x, 23] },
    { from: [identify.x + identify.w - 8, identify.y + H], to: [mid(initial) - 20, initial.y] },
    { from: [mid(initial), initial.y + H], to: [mid(mitigate) + 20, mitigate.y] },
    { from: [mitigate.x, mitigate.y + H / 2], to: [residual.x + residual.w, residual.y + H / 2] },
    { from: [mid(residual) - 20, residual.y], to: [mid(monitor), monitor.y + H] },
    { from: [mid(monitor) + 20, monitor.y], to: [identify.x + 20, identify.y + H] },
    { from: [monitor.x + monitor.w, monitor.y + H - 6], to: [mitigate.x + 10, mitigate.y], dashed: true },
  ];

  const description =
    "The risk process as a loop: classify, identify, assess the initial risk, mitigate, assess the residual risk, and monitor. " +
    "Monitoring leads back to identify for new risks, and back to mitigate while a residual risk is still unacceptable.";
</script>

<figure class="ac-topology ac-process-loop">
  <svg viewBox="0 0 {WIDTH} {HEIGHT}" role="img" aria-label={description}>
    <defs>
      <marker id="ac-process-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path class="ac-topology-arrowhead" d="M 0 0 L 10 5 L 0 10 z" />
      </marker>
    </defs>
    {#each steps as step (step.label)}
      <g class="ac-topology-box">
        <rect x={step.x} y={step.y} width={step.w} height={H} rx="4" />
        <text x={step.x + step.w / 2} y={step.y + H / 2}>{step.label}</text>
      </g>
    {/each}
    {#each edges as edge, index (index)}
      <line
        class="ac-topology-edge"
        class:is-dashed={edge.dashed}
        x1={edge.from[0]}
        y1={edge.from[1]}
        x2={edge.to[0]}
        y2={edge.to[1]}
        marker-end="url(#ac-process-arrow)"
      />
    {/each}
    <text class="ac-topology-edge-label" x="134" y="66">new risks</text>
    <text class="ac-topology-edge-label" x="214" y="136">still unacceptable</text>
  </svg>
</figure>

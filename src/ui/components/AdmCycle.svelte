<script lang="ts">
  import { ADM_PHASES } from "../../domain/adm";

  /**
   * The TOGAF ADM cycle: Preliminary above a ring of phases A to H, with Requirements Management at the centre
   * linked to every phase. Drawn with the topology schematic's classes (see .ac-topology in src/styles/modules/_style-topology.scss).
   * Given `onselect`, every phase is a button that reports its ADM_PHASES id; otherwise it is only a picture.
   */
  let { selected = null, onselect }: { selected?: string | null; onselect?: (id: string) => void } = $props();

  const label = (id: string): string => ADM_PHASES.find((phase) => phase.id === id)?.label ?? id;
  /** What makes a phase a button: nothing when the diagram is only a picture. */
  function phase(id: string): Record<string, unknown> {
    if (!onselect) return {};
    return {
      role: "button",
      tabindex: 0,
      "aria-label": `${label(id)}: show details`,
      "aria-pressed": selected === id,
      onclick: () => onselect(id),
      onkeydown: (event: KeyboardEvent) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onselect(id);
      },
    };
  }
  const WIDTH = 400;
  const HEIGHT = 360;
  const CX = 200;
  const CY = 205;
  const RING = 120;
  const NODE = 30;
  const CENTRE = 40;
  const GAP = 2;

  const PHASES = [
    { letter: "A", name: "Vision" },
    { letter: "B", name: "Business" },
    { letter: "C", name: "Info systems" },
    { letter: "D", name: "Technology" },
    { letter: "E", name: "Solutions" },
    { letter: "F", name: "Migration" },
    { letter: "G", name: "Governance" },
    { letter: "H", name: "Change" },
  ];

  type Point = [number, number];
  const round = (n: number): number => Math.round(n * 10) / 10;
  // A at the top, then clockwise in 45° steps.
  const nodes = PHASES.map((phase, i) => {
    const angle = -Math.PI / 2 + (i * Math.PI) / 4;
    return { ...phase, x: round(CX + RING * Math.cos(angle)), y: round(CY + RING * Math.sin(angle)) };
  });

  /** The segment between two circles' centres, trimmed to their edges plus a small gap. */
  function between(a: Point, ra: number, b: Point, rb: number): { from: Point; to: Point } {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const length = Math.hypot(dx, dy);
    const ux = dx / length;
    const uy = dy / length;
    return {
      from: [round(a[0] + ux * (ra + GAP)), round(a[1] + uy * (ra + GAP))],
      to: [round(b[0] - ux * (rb + GAP)), round(b[1] - uy * (rb + GAP))],
    };
  }

  const preliminary = { x: CX - 50, y: 4, w: 100, h: 28 };
  const fromPreliminary = { from: [CX, preliminary.y + preliminary.h] as Point, to: [CX, nodes[0].y - NODE - GAP] as Point };
  const ring = nodes.map((node, i) => {
    const next = nodes[(i + 1) % nodes.length];
    return between([node.x, node.y], NODE, [next.x, next.y], NODE);
  });
  const spokes = nodes.map((node) => between([CX, CY], CENTRE, [node.x, node.y], NODE));

  const description =
    "The TOGAF Architecture Development Method. A Preliminary phase leads into a cycle of eight phases: " +
    "A Architecture Vision, B Business Architecture, C Information Systems Architectures, D Technology Architecture, " +
    "E Opportunities and Solutions, F Migration Planning, G Implementation Governance, and H Architecture Change Management, " +
    "which leads back to A. Requirements Management sits at the centre, connected to every phase.";
</script>

<figure class="ac-topology ac-adm-cycle">
  <!-- A picture is one image; with buttons inside it is a group, since an image's children are not exposed. -->
  <svg viewBox="0 0 {WIDTH} {HEIGHT}" role={onselect ? "group" : "img"} aria-label={description}>
    <defs>
      <marker id="ac-adm-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path class="ac-topology-arrowhead" d="M 0 0 L 10 5 L 0 10 z" />
      </marker>
    </defs>
    <g class="ac-topology-box ac-adm-preliminary" class:is-selected={selected === "preliminary"} class:is-clickable={!!onselect} {...phase("preliminary")}>
      <rect x={preliminary.x} y={preliminary.y} width={preliminary.w} height={preliminary.h} rx="4" />
      <text x={CX} y={preliminary.y + preliminary.h / 2}>Preliminary</text>
    </g>
    <g class="ac-adm-centre is-accent" class:is-selected={selected === "requirements"} class:is-clickable={!!onselect} {...phase("requirements")}>
      <circle cx={CX} cy={CY} r={CENTRE} />
      <text x={CX} y={CY - 6}>Requirements</text>
      <text x={CX} y={CY + 7}>management</text>
    </g>
    {#each nodes as node (node.letter)}
      <g class="ac-adm-node" class:is-selected={selected === node.letter} class:is-clickable={!!onselect} {...phase(node.letter)}>
        <circle cx={node.x} cy={node.y} r={NODE} />
        <text class="ac-adm-letter" x={node.x} y={node.y - 5}>{node.letter}</text>
        <text class="ac-adm-name" x={node.x} y={node.y + 10}>{node.name}</text>
      </g>
    {/each}
    <line class="ac-topology-edge" x1={fromPreliminary.from[0]} y1={fromPreliminary.from[1]} x2={fromPreliminary.to[0]} y2={fromPreliminary.to[1]} marker-end="url(#ac-adm-arrow)" />
    {#each ring as edge, index (index)}
      <line class="ac-topology-edge" x1={edge.from[0]} y1={edge.from[1]} x2={edge.to[0]} y2={edge.to[1]} marker-end="url(#ac-adm-arrow)" />
    {/each}
    {#each spokes as edge, index (index)}
      <line
        class="ac-topology-edge is-dashed"
        x1={edge.from[0]}
        y1={edge.from[1]}
        x2={edge.to[0]}
        y2={edge.to[1]}
        marker-start="url(#ac-adm-arrow)"
        marker-end="url(#ac-adm-arrow)"
      />
    {/each}
  </svg>
</figure>

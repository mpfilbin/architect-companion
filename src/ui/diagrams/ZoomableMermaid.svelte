<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import Icon from "../components/Icon.svelte";
  import { containedSize, fitScale, MAX_SCALE, PAN_STEP, panBy, zoomAt, ZOOM_STEP, type Point, type Size, type View } from "./pan-zoom";

  /** The element Obsidian draws the Mermaid diagram into. It is bound out so the preview can fill it. */
  let { el = $bindable(null) }: { el?: HTMLDivElement | null } = $props();

  /** Null while fitted: then the diagram fills the view as large as it can be without being cropped. */
  let view = $state<View | null>(null);
  /** The fitted diagram's size, taken when zoom began; zoom is measured from it, so zooming never jumps. */
  let fitted: Size = { width: 0, height: 0 };
  /** The view's outer size when zoom began. */
  let zoomedIn: Size | null = null;
  let drag: Point | null = null;

  const box = (): Size => ({ width: el?.clientWidth ?? 0, height: el?.clientHeight ?? 0 });
  const middle = (): Point => ({ x: (el?.clientWidth ?? 0) / 2, y: (el?.clientHeight ?? 0) / 2 });
  const drawing = (): SVGSVGElement | null => el?.querySelector<SVGSVGElement>(".mermaid > svg") ?? el?.querySelector<SVGSVGElement>("svg") ?? null;

  /** The size the diagram has when fitted: its own shape, as large as the view allows. */
  function measured(): Size {
    const svg = drawing();
    const shape = svg?.viewBox?.baseVal;
    if (!svg || !shape || !(shape.width > 0 && shape.height > 0)) return { width: 0, height: 0 };
    return containedSize(shape.width / shape.height, box());
  }

  /**
   * Sizes the diagram to fill its room, uncropped, from its own viewBox. Left to CSS percentages, its size followed
   * the pane's height but not its width; explicit sizes follow both. Zoom is a transform on top of that size.
   */
  export function fit(): void {
    const svg = drawing();
    const size = measured();
    if (!svg || !(size.width > 0 && size.height > 0)) return;
    svg.style.setProperty("width", `${Math.floor(size.width)}px`, "important");
    svg.style.setProperty("height", `${Math.floor(size.height)}px`, "important");
    place(svg);
  }

  /** Puts the drawing where the view says: from the top-left corner when zoomed, centred by the layout when fitted. */
  function place(svg: SVGSVGElement | null = drawing()): void {
    if (!svg) return;
    if (view) {
      svg.style.setProperty("position", "absolute");
      svg.style.setProperty("left", "0");
      svg.style.setProperty("top", "0");
      svg.style.setProperty("transform-origin", "0 0");
      svg.style.setProperty("transform", `translate(${view.x}px, ${view.y}px) scale(${view.scale})`);
    } else {
      for (const name of ["position", "left", "top", "transform-origin", "transform"]) svg.style.removeProperty(name);
    }
  }

  const natural = (): Size => (view ? fitted : measured());

  function pointAt(event: MouseEvent): Point {
    const rect = el!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  /** Fitted, the diagram is centred in the view, so zooming starts from where it is drawn. */
  function current(): View {
    if (view) return view;
    const size = natural();
    const room = box();
    return { scale: fitScale(size, room), x: (room.width - size.width) / 2, y: (room.height - size.height) / 2 };
  }

  function show(next: View | null): void {
    if (!next) {
      zoomedIn = null;
      drag = null;
    } else if (!view) {
      zoomedIn = { width: el!.offsetWidth, height: el!.offsetHeight };
      fitted = measured();
    }
    view = next;
    place();
  }

  function zoom(factor: number, point: Point = middle()): void {
    const next = zoomAt(current(), factor, point, natural(), box());
    // A zoom that goes nowhere while fitted changes nothing.
    if (next || view) show(next);
  }

  function move(dx: number, dy: number): void {
    if (view) show(panBy(view, dx, dy, natural(), box()));
  }

  function toggle(event: MouseEvent): void {
    if (view) return show(null);
    const fit = fitScale(natural(), box());
    zoom(Math.max(1, 2 * fit) / fit, pointAt(event));
  }

  function onwheel(event: WheelEvent): void {
    // Zoomed in, a plain wheel or a trackpad swipe pans; fitted, it is left to scroll the page.
    if (!event.ctrlKey && !event.metaKey) {
      if (!view) return;
      event.preventDefault();
      move(-event.deltaX, -event.deltaY);
      return;
    }
    event.preventDefault();
    zoom(2 ** (Math.min(Math.max(-event.deltaY, -24), 24) * 0.02), pointAt(event));
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const { key } = event;
    if (key === "+" || key === "=") zoom(ZOOM_STEP);
    else if (key === "-") zoom(1 / ZOOM_STEP);
    else if (key === "0") {
      if (view) show(null);
    } else if (view && key === "ArrowLeft") move(PAN_STEP, 0);
    else if (view && key === "ArrowRight") move(-PAN_STEP, 0);
    else if (view && key === "ArrowUp") move(0, PAN_STEP);
    else if (view && key === "ArrowDown") move(0, -PAN_STEP);
    else return;
    event.preventDefault();
  }

  function onpointerdown(event: PointerEvent): void {
    if (!view || event.button !== 0) return;
    drag = { x: event.clientX, y: event.clientY };
    el!.setPointerCapture?.(event.pointerId);
  }

  function onpointermove(event: PointerEvent): void {
    if (!drag) return;
    const from = drag;
    drag = { x: event.clientX, y: event.clientY };
    move(event.clientX - from.x, event.clientY - from.y);
  }

  function endDrag(): void {
    drag = null;
  }

  let resizeObserver: ResizeObserver | null = null;
  let redrawObserver: MutationObserver | null = null;

  // Refit when the pane is resized (which also leaves zoom, as the sizes it was made for are gone) and when the diagram
  // is (re)drawn, which Obsidian may finish after rendering. A redrawn diagram keeps the zoom it was drawn at.
  onMount(() => {
    if (!el) return;
    fit();
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        if (zoomedIn && (el!.offsetWidth !== zoomedIn.width || el!.offsetHeight !== zoomedIn.height)) show(null);
        fit();
      });
      resizeObserver.observe(el);
    }
    if (typeof MutationObserver !== "undefined") {
      redrawObserver = new MutationObserver(fit);
      redrawObserver.observe(el, { childList: true, subtree: true });
    }
  });

  onDestroy(() => {
    resizeObserver?.disconnect();
    redrawObserver?.disconnect();
  });
</script>

<div class="ac-mermaid-zoom">
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="ac-mermaid"
    class:is-zoomed={view !== null}
    role="group"
    aria-label="Diagram preview: plus and minus zoom, 0 resets, arrow keys move"
    tabindex="0"
    bind:this={el}
    ondblclick={toggle}
    {onwheel}
    {onkeydown}
    {onpointerdown}
    {onpointermove}
    onpointerup={endDrag}
    onpointercancel={endDrag}
  ></div>
  <div class="ac-zoom-controls">
    <button type="button" class="clickable-icon ac-zoom-in" aria-label="Zoom in" disabled={view !== null && view.scale >= MAX_SCALE} onclick={() => zoom(ZOOM_STEP)}><Icon name="zoom-in" /></button>
    <button type="button" class="clickable-icon ac-zoom-out" aria-label="Zoom out" disabled={view === null} onclick={() => zoom(1 / ZOOM_STEP)}><Icon name="zoom-out" /></button>
    <button type="button" class="clickable-icon ac-zoom-reset" aria-label="Reset zoom" disabled={view === null} onclick={() => show(null)}><Icon name="rotate-ccw" /></button>
  </div>
</div>

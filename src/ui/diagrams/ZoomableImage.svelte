<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import Icon from "../components/Icon.svelte";
  import { containedSize, fitScale, MAX_SCALE, PAN_STEP, panBy, zoomAt, ZOOM_STEP, type Point, type Size, type View } from "./pan-zoom";

  let { src, alt }: { src: string; alt: string } = $props();

  let viewEl: HTMLDivElement;
  let img: HTMLImageElement;
  /** Null while fitted: then CSS sizes the image and the view scrolls. */
  let view = $state<View | null>(null);
  /** The image's natural size, taken when zoom began. */
  let zoomedSize = $state<Size>({ width: 0, height: 0 });
  /** The view's outer size when zoom began; a scrollbar going away does not change it. */
  let zoomedIn: Size | null = null;
  let drag: Point | null = null;
  let observer: ResizeObserver | null = null;

  /**
   * The fitted image's size as shown: it fills the view as large as it can be without being cropped, so this is the
   * view's size shrunk to the image's shape. Zoom is measured from it, so zooming in never makes the image jump.
   */
  function measured(): Size {
    // An image that has no size yet (still loading) has nothing to zoom.
    if (!(img.naturalWidth > 0 && img.naturalHeight > 0)) return { width: 0, height: 0 };
    return containedSize(img.naturalWidth / img.naturalHeight, box());
  }

  const natural = (): Size => (view ? zoomedSize : measured());
  const box = (): Size => ({ width: viewEl.clientWidth, height: viewEl.clientHeight });
  const middle = (): Point => ({ x: viewEl.clientWidth / 2, y: viewEl.clientHeight / 2 });

  function pointAt(event: MouseEvent): Point {
    const rect = viewEl.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  /** Fitted, the image is centred in the view, so zooming starts from where it is drawn. */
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
      zoomedIn = { width: viewEl.offsetWidth, height: viewEl.offsetHeight };
      zoomedSize = measured();
    }
    if (!next || !view) {
      viewEl.scrollTop = 0;
      viewEl.scrollLeft = 0;
    }
    view = next;
  }

  function zoom(factor: number, point: Point = middle()): void {
    const next = zoomAt(current(), factor, point, natural(), box());
    // A zoom that goes nowhere while fitted must not disturb the scroll position.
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
    if (!event.ctrlKey && !event.metaKey) return;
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
    viewEl.setPointerCapture?.(event.pointerId);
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

  onMount(() => {
    if (typeof ResizeObserver === "undefined") return;
    observer = new ResizeObserver(() => {
      if (zoomedIn && (viewEl.offsetWidth !== zoomedIn.width || viewEl.offsetHeight !== zoomedIn.height)) show(null);
    });
    observer.observe(viewEl);
  });

  onDestroy(() => observer?.disconnect());
</script>

<div class="ac-zoom">
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="ac-zoom-view"
    class:is-zoomed={view !== null}
    role="group"
    aria-label="Diagram preview: plus and minus zoom, 0 resets, arrow keys move"
    tabindex="0"
    bind:this={viewEl}
    ondblclick={toggle}
    {onwheel}
    {onkeydown}
    {onpointerdown}
    {onpointermove}
    onpointerup={endDrag}
    onpointercancel={endDrag}
  >
    <img
      class="ac-diagram-image"
      {src}
      {alt}
      draggable="false"
      bind:this={img}
      style={view ? `width: ${zoomedSize.width * view.scale}px; transform: translate(${view.x}px, ${view.y}px)` : undefined}
    />
  </div>
  <div class="ac-zoom-controls">
    <button type="button" class="clickable-icon ac-zoom-in" aria-label="Zoom in" disabled={view !== null && view.scale >= MAX_SCALE} onclick={() => zoom(ZOOM_STEP)}><Icon name="zoom-in" /></button>
    <button type="button" class="clickable-icon ac-zoom-out" aria-label="Zoom out" disabled={view === null} onclick={() => zoom(1 / ZOOM_STEP)}><Icon name="zoom-out" /></button>
    <button type="button" class="clickable-icon ac-zoom-reset" aria-label="Reset zoom" disabled={view === null} onclick={() => show(null)}><Icon name="rotate-ccw" /></button>
  </div>
</div>

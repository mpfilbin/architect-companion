<script lang="ts">
  import { onDestroy, onMount, untrack } from "svelte";
  import { diagramTypeLabel } from "../../domain/catalog";
  import { errorLine } from "../../domain/diagram-errors";
  import { errorText } from "../../domain/errors";
  import { svgToDataUrl } from "../../domain/report";
  import { checkMermaid, mermaidMarkdown } from "../../services/mermaid";
  import { useContextMenus, useDiagramRenderer, useMarkdownPreview, useSettingsPage } from "../ports";
  import { containedSize } from "./pan-zoom";
  import ZoomableImage from "./ZoomableImage.svelte";

  let {
    type,
    source,
    onerror,
    ongoto,
    oncopydiagram,
  }: {
    type: string;
    source: string;
    /** After each render: the source line its error is about (counted from 1), or null (drawn, or no line given). */
    onerror?: (line: number | null) => void;
    /** Asked to show a line of the source: the error's, from its "Go to line" button. */
    ongoto?: (line: number) => void;
    /** Copying the diagram, from the preview's right-click menu; no menu without it. */
    oncopydiagram?: (format: "png" | "svg") => void;
  } = $props();

  const renderer = useDiagramRenderer();
  const menus = useContextMenus();
  const markdownPreview = useMarkdownPreview();
  const settingsPage = useSettingsPage();

  const PREVIEW_DELAY = 700;
  let mermaidEl = $state<HTMLDivElement | null>(null);
  let imageUrl = $state<string | null>(null);
  let error = $state<string | null>(null);
  /** The line `error` is about, when it says. */
  let errorAt = $state<number | null>(null);
  let rendering = $state(false);
  let root: HTMLElement;
  let ownWindow: Window | null = null;
  /** Releases the Mermaid drawing that is on screen. */
  let releaseDrawing: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let ticket = 0;

  // The setting is a plain getter, not reactive: re-read it before each render and when the window regains
  // focus (the user may have just turned Kroki on in settings).
  // svelte-ignore state_referenced_locally -- refreshed by refreshKroki()
  let krokiEnabled = $state(renderer.kroki.enabled);
  let isMermaid = $derived(type === "mermaid");
  let krokiOff = $derived(!isMermaid && !krokiEnabled);

  /** Re-reads the Kroki setting; returns true if it changed. */
  function refreshKroki(): boolean {
    const next = renderer.kroki.enabled;
    if (next === krokiEnabled) return false;
    krokiEnabled = next;
    return true;
  }

  function dropChild(): void {
    releaseDrawing?.();
    releaseDrawing = null;
  }

  /** Shows a render's error, keeping the last drawing (dimmed) so a slip while typing does not blank the preview. */
  function fail(message: string, text: string): void {
    error = message;
    errorAt = errorLine(message, text.split("\n").length);
    onerror?.(errorAt);
  }

  function clearError(): void {
    error = null;
    errorAt = null;
    onerror?.(null);
  }

  async function renderNow(text: string, kind: string, mine: number): Promise<void> {
    if (!text.trim()) {
      clearError();
      dropChild();
      mermaidEl?.replaceChildren();
      imageUrl = null;
      rendering = false;
      return;
    }
    refreshKroki();
    if (kind !== "mermaid" && !krokiEnabled) {
      clearError();
      rendering = false;
      return;
    }
    // The last good image stays, dimmed, until the new one or an error arrives; blanking it made live editing jump.
    rendering = true;
    let released: (() => void) | null = null;
    try {
      if (kind === "mermaid") {
        // Checked first: Obsidian draws its own error box in place of a diagram that does not parse, and that box would
        // replace the last good drawing and say nothing of which line is wrong.
        await checkMermaid(text);
        if (mine !== ticket) return;
        const scratch = root.ownerDocument.createElement("div");
        released = await markdownPreview.render(mermaidMarkdown(text), scratch, "");
        if (mine !== ticket || !mermaidEl) {
          released();
          released = null;
          return;
        }
        dropChild();
        mermaidEl.replaceChildren(...Array.from(scratch.childNodes));
        releaseDrawing = released;
        released = null;
        fitMermaid();
        clearError();
      } else {
        const svg = await renderer.kroki.svg(kind, text);
        if (mine === ticket) {
          imageUrl = svgToDataUrl(svg);
          clearError();
        }
      }
    } catch (failure) {
      released?.();
      if (mine === ticket) fail(errorText(failure), text);
    } finally {
      if (mine === ticket) rendering = false;
    }
  }

  /**
   * Sizes the rendered Mermaid diagram to fill its room, uncropped, from its own viewBox. Left to CSS percentages,
   * its size followed the pane's height but not its width; explicit sizes follow both.
   */
  function fitMermaid(): void {
    const box = mermaidEl;
    const svg = box?.querySelector<SVGSVGElement>(".mermaid > svg") ?? box?.querySelector<SVGSVGElement>("svg");
    const view = svg?.viewBox?.baseVal;
    if (!box || !svg || !view || !(view.width > 0 && view.height > 0)) return;
    const size = containedSize(view.width / view.height, { width: box.clientWidth, height: box.clientHeight });
    if (!(size.width > 0 && size.height > 0)) return;
    svg.style.setProperty("width", `${Math.floor(size.width)}px`, "important");
    svg.style.setProperty("height", `${Math.floor(size.height)}px`, "important");
  }

  // Refit when the pane is resized and when the diagram is (re)drawn, which Obsidian may finish after rendering.
  $effect(() => {
    const box = mermaidEl;
    if (!box) return;
    fitMermaid();
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fitMermaid);
    resize?.observe(box);
    const redraw = typeof MutationObserver === "undefined" ? null : new MutationObserver(fitMermaid);
    redraw?.observe(box, { childList: true, subtree: true });
    return () => {
      resize?.disconnect();
      redraw?.disconnect();
    };
  });

  /** Right-click on a drawn diagram: copy it as an image or as SVG. Over nothing drawn, the usual menu. */
  function previewMenu(event: MouseEvent): void {
    const drawn = isMermaid ? Boolean(mermaidEl?.querySelector("svg")) : imageUrl !== null;
    if (!oncopydiagram || krokiOff || !drawn) return;
    event.preventDefault();
    event.stopPropagation();
    const copyAs = oncopydiagram;
    menus.show({ x: event.clientX, y: event.clientY }, [
      { label: "Copy image", icon: "image", run: () => copyAs("png") },
      { label: "Copy SVG", icon: "code", run: () => copyAs("svg") },
    ]);
  }

  function schedule(text: string, kind: string): void {
    if (timer !== null) clearTimeout(timer);
    const mine = ++ticket;
    timer = setTimeout(() => void renderNow(text, kind, mine), PREVIEW_DELAY);
  }

  function onFocus(): void {
    if (refreshKroki()) schedule(source, type);
  }

  $effect(() => {
    const text = source;
    const kind = type;
    untrack(() => {
      refreshKroki();
      schedule(text, kind);
    });
  });

  onMount(() => {
    ownWindow = root.ownerDocument.defaultView;
    ownWindow?.addEventListener("focus", onFocus);
  });

  onDestroy(() => {
    ownWindow?.removeEventListener("focus", onFocus);
    if (timer !== null) clearTimeout(timer);
    ticket += 1;
    dropChild();
  });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -- the menu's entries are also in the Diagram menu of the menu bar -->
<div class="ac-diagram-preview" class:is-rendering={rendering} class:has-error={error !== null} bind:this={root} oncontextmenu={previewMenu}>
  {#if krokiOff}
    <div class="ac-callout ac-callout-orange ac-kroki-off">
      <span>Rendering {diagramTypeLabel(type)} needs Kroki. Enable it in Settings → Architect Companion.</span>
      <button class="ac-open-settings" onclick={() => settingsPage.open()}>Open settings</button>
    </div>
  {:else}
    {#if rendering}<span class="ac-hint">Rendering…</span>{/if}
    {#if error}
      <!-- No whitespace between the parts: the message keeps its own line breaks (pre-wrap), and would show a stray space. -->
      <div class="ac-callout ac-callout-red ac-preview-error"><span class="ac-error-text">{error}</span>{#if errorAt !== null && ongoto}{@const line = errorAt}<button
            class="ac-goto-line"
            onclick={() => ongoto(line)}>Go to line {line}</button
          >{/if}</div>
    {/if}
    {#if isMermaid}
      <!-- Obsidian's own Mermaid zoom and pan stay the only ones (see the 2026-12-03 diagram preview design). -->
      <div class="ac-mermaid" bind:this={mermaidEl}></div>
    {:else if imageUrl}
      {#key imageUrl}<ZoomableImage src={imageUrl} alt="Rendered diagram" />{/key}
    {/if}
  {/if}
</div>

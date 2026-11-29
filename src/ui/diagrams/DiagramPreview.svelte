<script lang="ts">
  import { Component } from "obsidian";
  import { onDestroy } from "svelte";
  import { diagramTypeLabel } from "../../domain/catalog";
  import { errorText } from "../../domain/errors";
  import { svgToDataUrl } from "../../domain/report";
  import { renderMermaidPreview } from "../../services/mermaid";
  import type { WorkspaceHost } from "../host";

  let { host, type, source }: { host: WorkspaceHost; type: string; source: string } = $props();

  const PREVIEW_DELAY = 700;
  let mermaidEl = $state<HTMLDivElement | null>(null);
  let imageUrl = $state<string | null>(null);
  let error = $state<string | null>(null);
  let rendering = $state(false);
  let child: Component | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let ticket = 0;

  let isMermaid = $derived(type === "mermaid");
  let krokiOff = $derived(!isMermaid && !host.plugin.kroki.enabled);

  function dropChild(): void {
    child?.unload();
    child = null;
  }

  async function renderNow(text: string, kind: string, mine: number): Promise<void> {
    error = null;
    if (!text.trim()) {
      dropChild();
      mermaidEl?.replaceChildren();
      imageUrl = null;
      rendering = false;
      return;
    }
    if (kind !== "mermaid" && !host.plugin.kroki.enabled) return;
    imageUrl = null;
    rendering = true;
    try {
      if (kind === "mermaid") {
        const owner = new Component();
        owner.load();
        const scratch = document.createElement("div");
        await renderMermaidPreview(host.app, text, scratch, owner);
        if (mine !== ticket || !mermaidEl) {
          owner.unload();
          return;
        }
        dropChild();
        mermaidEl.replaceChildren(...Array.from(scratch.childNodes));
        child = owner;
      } else {
        const svg = await host.plugin.kroki.svg(kind, text);
        if (mine === ticket) imageUrl = svgToDataUrl(svg);
      }
    } catch (failure) {
      if (mine === ticket) error = errorText(failure);
    } finally {
      if (mine === ticket) rendering = false;
    }
  }

  $effect(() => {
    const text = source;
    const kind = type;
    if (timer !== null) clearTimeout(timer);
    const mine = ++ticket;
    timer = setTimeout(() => void renderNow(text, kind, mine), PREVIEW_DELAY);
  });

  onDestroy(() => {
    if (timer !== null) clearTimeout(timer);
    ticket += 1;
    dropChild();
  });
</script>

<div class="ac-diagram-preview">
  {#if krokiOff}
    <div class="ac-callout ac-callout-orange ac-kroki-off">
      <span>Rendering {diagramTypeLabel(type)} needs Kroki. Enable it in Settings → Architect Companion.</span>
      <button class="ac-open-settings" onclick={() => host.plugin.openSettings()}>Open settings</button>
    </div>
  {:else}
    {#if rendering}<span class="ac-hint">Rendering…</span>{/if}
    {#if error}<div class="ac-callout ac-callout-red ac-preview-error">{error}</div>{/if}
    {#if isMermaid}
      <div class="ac-mermaid" bind:this={mermaidEl}></div>
    {:else if imageUrl}
      <img class="ac-diagram-image" src={imageUrl} alt="Rendered diagram" />
    {/if}
  {/if}
</div>

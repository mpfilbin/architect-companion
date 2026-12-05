<script lang="ts">
  import { VISION_STATUSES } from "../../domain/vision";
  import type { VisionDoc } from "../../domain/types";

  /** The vision as it reads: status first, then the vision, and each list as a numbered list. */
  let { doc }: { doc: VisionDoc } = $props();

  let status = $derived(VISION_STATUSES.find((entry) => entry.value === doc.status)?.label ?? doc.status);
  let approval = $derived(
    doc.status === "approved" ? [doc.approvedBy && `by ${doc.approvedBy}`, doc.approvedOn && `on ${doc.approvedOn}`].filter(Boolean).join(" ") : "",
  );
</script>

{#snippet entries(title: string, items: string[])}
  <section class="ac-vision-section">
    <h3>{title}</h3>
    {#if items.length > 0}
      <ol class="ac-vision-list">
        {#each items as entry, index (index)}<li>{entry}</li>{/each}
      </ol>
    {:else}
      <p class="ac-muted">None yet.</p>
    {/if}
  </section>
{/snippet}

<div class="ac-vision-view">
  <p class="ac-vision-status">
    <span class="ac-badge ac-badge-{doc.status === 'approved' ? 'green' : 'yellow'}">{status}</span>
    {#if approval}<span class="ac-muted">Approved {approval}</span>{/if}
  </p>
  <section class="ac-vision-section">
    <h3>Vision</h3>
    {#if doc.vision.trim()}<p class="ac-vision-text">{doc.vision}</p>{:else}<p class="ac-muted">Not written yet.</p>{/if}
  </section>
  {@render entries("Drivers", doc.drivers)}
  {@render entries("Goals", doc.goals)}
  <div class="ac-form-row ac-scope-row">
    {@render entries("In scope", doc.inScope)}
    {@render entries("Out of scope", doc.outOfScope)}
  </div>
</div>

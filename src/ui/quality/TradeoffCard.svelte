<script lang="ts">
  import { onDestroy } from "svelte";
  import { today } from "../../domain/adr";
  import { characteristicById, type Tension } from "../../domain/catalog";
  import type { Adr, TradeoffNote } from "../../domain/types";
  import type { ProjectState } from "../state";

  let {
    project,
    tension,
    bothPresent,
    note,
    adrs,
    onopenadr,
  }: {
    project: ProjectState;
    tension: Tension;
    bothPresent: boolean;
    note: TradeoffNote | undefined;
    adrs: Adr[];
    onopenadr: (fileName: string) => void;
  } = $props();

  const SAVE_DELAY = 600;
  let left = $derived(characteristicById(tension.leftId)?.name ?? tension.leftId);
  let right = $derived(characteristicById(tension.rightId)?.name ?? tension.rightId);
  // svelte-ignore state_referenced_locally -- seeded once; later external changes apply only when no save is pending
  let text = $state(note?.decision ?? "");
  let timer: ReturnType<typeof setTimeout> | null = null;
  let recording = $state(false);

  $effect(() => {
    const incoming = note?.decision ?? "";
    if (timer === null && incoming !== text) text = incoming;
  });

  function payload(overrides: Partial<TradeoffNote> = {}): TradeoffNote {
    return {
      id: note?.id ?? crypto.randomUUID(),
      leftId: tension.leftId,
      rightId: tension.rightId,
      decision: text,
      adrFileName: note?.adrFileName ?? "",
      ...overrides,
    };
  }

  function flush(): void {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
    void project.run((store) => store.upsertTradeoff(payload()));
  }

  function onInput(): void {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(flush, SAVE_DELAY);
  }

  function link(event: Event): void {
    const adrFileName = (event.currentTarget as HTMLSelectElement).value;
    void project.run((store) => store.upsertTradeoff(payload({ adrFileName })));
  }

  async function record(): Promise<void> {
    if (recording) return;
    recording = true;
    try {
      flush();
      const result = await project.run(async (store) => {
        const adr = await store.saveAdr({
          fileName: "", id: "", title: `Trade-off: ${left} and ${right}`, status: "proposed", date: today(),
          supersedes: "", supersededBy: "", tags: ["trade-off"], context: tension.note, decision: text,
          consequences: "", alternatives: "", compliance: "", notes: "", preamble: "", extraSections: [], extraFrontmatter: {},
        });
        await store.upsertTradeoff(payload({ adrFileName: adr.fileName }));
        return adr;
      });
      if (result.ok) onopenadr(result.value.fileName);
    } finally {
      recording = false;
    }
  }

  onDestroy(flush);
</script>

<div class="ac-issue ac-tradeoff">
  <div class="ac-issue-title">{left} vs {right}</div>
  <div class="ac-muted">{tension.note}</div>
  {#if !bothPresent}<div class="ac-hint">One side is not in this project yet.</div>{/if}
  <textarea placeholder="How will you lean, and what are you giving up?" bind:value={text} oninput={onInput}></textarea>
  <div class="ac-actions">
    <select class="dropdown" aria-label="Linked decision" value={note?.adrFileName ?? ""} onchange={link}>
      <option value="">No linked decision</option>
      {#each adrs as adr (adr.fileName)}
        <option value={adr.fileName}>{adr.id} {adr.title}</option>
      {/each}
    </select>
    <button class="ac-record" disabled={recording} onclick={record}>Record as decision</button>
  </div>
</div>

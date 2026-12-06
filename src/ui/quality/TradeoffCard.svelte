<script lang="ts">
  import { useNavigation } from "../navigation";
  import { onDestroy, untrack } from "svelte";
  import { today } from "../../domain/adr";
  import { characteristicById, type Tension } from "../../domain/catalog";
  import type { Adr, TradeoffNote } from "../../domain/types";
  import FieldLabel from "../components/FieldLabel.svelte";
  import type { ProjectState } from "../state";

  let {
    project,
    tension,
    bothPresent,
    note,
    adrs,
    onopenadr,
    open = true,
    ontoggle = () => {},
  }: {
    project: ProjectState;
    tension: Tension;
    bothPresent: boolean;
    note: TradeoffNote | undefined;
    adrs: Adr[];
    onopenadr: (fileName: string) => void;
    /** Whether the card is expanded. The parent owns this so it can be remembered. */
    open?: boolean;
    ontoggle?: (open: boolean) => void;
  } = $props();

  const SAVE_DELAY = 600;
  let left = $derived(characteristicById(tension.leftId)?.name ?? tension.leftId);
  let right = $derived(characteristicById(tension.rightId)?.name ?? tension.rightId);
  // svelte-ignore state_referenced_locally -- seeded once; later external changes apply only when no save is pending
  let text = $state(note?.decision ?? "");
  let timer: ReturnType<typeof setTimeout> | null = null;
  // Saves of the text that have started but not finished. A reload that lands meanwhile still
  // carries the old text, so adoption waits for them too.
  let writing = 0;
  let recording = $state(false);

  // Adopt external changes only when the note changes; typing must not re-run this.
  $effect(() => {
    const incoming = note?.decision ?? "";
    untrack(() => {
      if (timer === null && writing === 0 && incoming !== text) text = incoming;
    });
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
    save(payload());
  }

  function save(value: TradeoffNote): void {
    writing++;
    void project.run((store) => store.upsertTradeoff(value)).finally(() => writing--);
  }

  function onInput(event: Event): void {
    text = (event.currentTarget as HTMLTextAreaElement).value;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(flush, SAVE_DELAY);
  }

  function link(event: Event): void {
    const adrFileName = (event.currentTarget as HTMLSelectElement).value;
    save(payload({ adrFileName }));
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

  const navigate = useNavigation();
  let linkedAdr = $derived(adrs.find((adr) => adr.fileName === note?.adrFileName));
</script>

<details class="ac-issue ac-tradeoff" {open} ontoggle={(event) => ontoggle(event.currentTarget.open)}>
  <summary class="ac-issue-title">{left} vs {right}</summary>
  <div class="ac-muted">{tension.note}</div>
  {#if !bothPresent}<div class="ac-hint">One side is not in this project yet.</div>{/if}
  <label class="ac-field">
    <FieldLabel label="Resolution" help="quality.tradeoff" />
    <textarea placeholder="How will you lean, and what are you giving up?" value={text} oninput={onInput}></textarea>
  </label>
  <div class="ac-actions ac-tradeoff-actions">
    <label class="ac-field">
      <FieldLabel label="Linked decision" help="quality.tradeoffAdr" />
      <div class="ac-select-row">
        <select class="dropdown" aria-label="Linked decision" value={note?.adrFileName ?? ""} onchange={link}>
          <option value="">No linked decision</option>
          {#each adrs as adr (adr.fileName)}
            <option value={adr.fileName}>{adr.id} {adr.title}</option>
          {/each}
        </select>
        {#if navigate && linkedAdr}
          <button class="ac-link ac-open-link" onclick={() => navigate("decisions", linkedAdr.fileName)}>Open</button>
        {/if}
      </div>
    </label>
    {#if linkedAdr}
      <!-- Recording again would make a second decision and move the link to it, leaving the first behind. -->
      <button class="ac-record ac-open-decision" onclick={() => onopenadr(linkedAdr.fileName)}>Open decision {linkedAdr.id}</button>
    {:else}
      <button class="ac-record" disabled={recording || text.trim() === ""} onclick={record}>Record as decision</button>
    {/if}
  </div>
</details>

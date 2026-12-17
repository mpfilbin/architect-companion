<script lang="ts">
  import { useWorkspace } from "../workspace";
  import { useNavigation } from "../navigation";
  import FieldLabel from "../components/FieldLabel.svelte";
  import { onDestroy, onMount } from "svelte";
  import { get } from "svelte/store";
  import { ADR_SECTIONS, ADR_STATUSES, blankAdr, today } from "../../domain/adr";
  import { referencesTo } from "../../domain/traceability";
  import type { Adr } from "../../domain/types";
  import type { ModuleId } from "../routes";
  import { isModuleEnabled } from "../modules";
  import { useDialogs, useFileOpener, useNotifier } from "../ports";
  import { referenceTarget } from "../references";
  import type { ProjectState } from "../state";
  import { cloneAdr, parseTags, sameAdr, syncFromDisk, tagsText } from "./editor-model";

  let {
    project,
    fileName,
    onclose,
    onsaved,
    onnavigate = () => {},
  }: {
    project: ProjectState;
    fileName: string;
    onclose: () => void;
    onsaved: (fileName: string) => void;
    onnavigate?: (module: ModuleId, item: string | null, tab?: string | null) => void;
  } = $props();
  const workspace = useWorkspace();

  const notifier = useNotifier();
  const dialogs = useDialogs();
  const files = useFileOpener();
  // svelte-ignore state_referenced_locally -- the editor is remounted per file via {#key}
  const current = project.current;
  // svelte-ignore state_referenced_locally -- the editor is remounted per file via {#key}
  const initial = fileName ? get(current)?.snapshot.adrs.find((adr) => adr.fileName === fileName) ?? null : null;

  let loaded = $state<Adr | null>(initial ? cloneAdr(initial) : null);
  let draft = $state<Adr>(initial ? cloneAdr(initial) : blankAdr(today()));
  // svelte-ignore state_referenced_locally -- one-time seed from the draft; the editor is remounted per file
  let tags = $state(tagsText(draft.tags));
  let conflict = $state<Adr | null>(null);
  let deleting = false;
  let closed = false;
  let saving = $state(false);
  // svelte-ignore state_referenced_locally -- what a new draft started as; an untouched new form isn't unsaved
  const pristine = cloneAdr(draft);

  function hasUnsavedChanges(): boolean {
    if (closed || deleting) return false;
    const base = loaded ?? pristine;
    // The tags as typed matter only when they mean other tags: "a,b" for "a, b" is not a change.
    return !sameAdr(draft, base) || !sameAdr({ ...draft, tags: parseTags(tags) }, { ...draft, tags: base.tags });
  }
  // svelte-ignore state_referenced_locally -- the workspace is fixed for the life of the editor
  const unregister = workspace.guard?.register(hasUnsavedChanges);
  onDestroy(() => unregister?.());

  let isNew = $derived(loaded === null);
  let dirty = $derived(loaded === null || !sameAdr(draft, loaded));
  let others = $derived(($current?.snapshot.adrs ?? []).filter((adr) => adr.fileName !== draft.fileName));
  let references = $derived.by(() => {
    const view = $current;
    if (!view || !loaded) return [] as { key: string; kind: string; title: string; to: string }[];
    const base = loaded;
    const superseding = view.snapshot.adrs
      .filter((adr) => adr.supersedes === base.id && adr.fileName !== base.fileName)
      .map((adr) => ({ key: `adr-${adr.fileName}`, kind: "Decision", title: `${adr.id} ${adr.title}`, to: "/decisions" }));
    return [...superseding, ...referencesTo(base, view.snapshot)];
  });

  function close(): void {
    if (closed) return;
    closed = true;
    onclose();
  }

  function setFromDisk(adr: Adr): void {
    loaded = cloneAdr(adr);
    draft = cloneAdr(adr);
    tags = tagsText(adr.tags);
    conflict = null;
  }

  onMount(() => {
    if (fileName && !initial) {
      notifier.notify("That decision no longer exists");
      close();
    }
  });

  const unsubscribe = current.subscribe((view) => {
    if (!view || !loaded || deleting) return;
    const onDisk = view.snapshot.adrs.find((adr) => adr.fileName === loaded!.fileName);
    const result = syncFromDisk({ loaded, draft }, onDisk);
    if (result.kind === "gone") {
      notifier.notify("That decision no longer exists");
      close();
    } else if (result.kind === "replace") {
      setFromDisk(result.adr);
    } else if (result.kind === "conflict") {
      conflict = result.adr;
    } else {
      // The file is back to what this form started from, so the banner has nothing left to offer.
      conflict = null;
    }
  });
  onDestroy(unsubscribe);

  async function save(): Promise<void> {
    if (saving) return;
    saving = true;
    draft.tags = parseTags(tags);
    const wasNew = loaded === null;
    let saved: Adr | undefined;
    try {
      const result = await project.run(async (store) => {
        const sent = cloneAdr(draft);
        const value = await store.saveAdr(cloneAdr(sent));
        if (sameAdr(draft, sent) && tags === tagsText(sent.tags)) setFromDisk(value);
        else {
          // Typed while the save ran: keep it as the draft (unsaved again), under the file the decision now has.
          loaded = cloneAdr(value);
          draft = { ...cloneAdr(draft), fileName: value.fileName, id: value.id };
          conflict = null;
        }
        return value;
      });
      if (result.ok) saved = result.value;
    } finally {
      saving = false;
    }
    if (!saved) return;
    notifier.notify("Decision saved");
    if (wasNew) onsaved(saved.fileName);
  }

  function keepEditing(): void {
    if (conflict) loaded = cloneAdr(conflict);
    conflict = null;
  }

  function reloadFromDisk(): void {
    if (conflict) setFromDisk(conflict);
  }

  async function confirmDelete(): Promise<void> {
    if (!loaded) return;
    const target = loaded;
    const confirmed = await dialogs.confirm({ title: "Delete this decision?", message: `${target.id} ${target.title} will be removed from the project folder.`, confirmText: "Delete" });
    if (!confirmed) return;
    deleting = true;
    const result = await project.run((store) => store.deleteAdr(target.fileName));
    if (result.ok) close();
    else deleting = false;
  }

  function openNote(): void {
    const file = loaded ? project.store.adrFile(loaded.fileName) : null;
    if (file) void files.openInNewTab(file);
  }

  function reveal(): void {
    const file = loaded ? project.store.adrFile(loaded.fileName) : null;
    if (file && !files.revealInExplorer(file)) notifier.notify("The file explorer is not available");
  }

  const navigate = useNavigation();
  let superseded = $derived(others.find((other) => other.id === draft.supersedes));
</script>

<div class="ac-module-header">
  <button class="clickable-icon" aria-label="All decisions" onclick={() => onclose()}>←</button>
  <h2>{draft.title || "New decision"}</h2>
  {#if !isNew}<span class="ac-muted">{draft.id} · {draft.status}</span>{/if}
  <span class="ac-spacer"></span>
  <div class="ac-actions">
    <button class="mod-cta ac-save" disabled={!dirty || saving || !draft.title.trim()} onclick={save}>Save</button>
    {#if !isNew}
      <button class="ac-open-note" onclick={openNote}>Open as note</button>
      <button class="ac-reveal" onclick={reveal}>Reveal in file explorer</button>
      <button class="mod-warning ac-delete" onclick={confirmDelete}>Delete</button>
    {/if}
  </div>
</div>

{#if conflict}
  <div class="ac-banner" role="alert">
    <span>This decision changed on disk while you were editing.</span>
    <button class="ac-reload" onclick={reloadFromDisk}>Reload (discard my edits)</button>
    <button class="ac-keep" onclick={keepEditing}>Keep editing</button>
  </div>
{/if}

<div class="ac-form">
  <label class="ac-field">
    <FieldLabel label="Title" help="decision.title" />
    <input name="title" type="text" placeholder="Use a modular monolith" class:ac-invalid={!draft.title.trim()} aria-invalid={!draft.title.trim()} bind:value={draft.title} />
  </label>
  <div class="ac-form-row">
    <label class="ac-field">
      <FieldLabel label="Status" help="decision.status" />
      <select class="dropdown" name="status" bind:value={draft.status}>
        {#each ADR_STATUSES as option (option)}
          <option value={option}>{option.charAt(0).toUpperCase() + option.slice(1)}</option>
        {/each}
      </select>
    </label>
    <label class="ac-field">
      <FieldLabel label="Date" help="decision.date" />
      <input name="date" type="date" bind:value={draft.date} />
    </label>
    <label class="ac-field">
      <FieldLabel label="Supersedes" help="decision.supersedes" />
      <div class="ac-select-row">
        <select class="dropdown" name="supersedes" bind:value={draft.supersedes}>
          <option value="">None</option>
          {#each others as other (other.fileName)}
            <option value={other.id}>{other.id} {other.title}</option>
          {/each}
        </select>
        {#if navigate && superseded}
          <button class="ac-link ac-open-link" onclick={() => navigate("decisions", superseded.fileName)}>Open</button>
        {/if}
      </div>
    </label>
    <label class="ac-field">
      <FieldLabel label="Tags" help="decision.tags" />
      <input name="tags" type="text" placeholder="comma, separated" bind:value={tags} oninput={() => (draft.tags = parseTags(tags))} />
    </label>
  </div>

  {#each ADR_SECTIONS as section (section.key)}
    <label class="ac-field">
      <FieldLabel label={section.heading} help={`decision.${section.key}`} />
      <textarea name={section.key} bind:value={draft[section.key]}></textarea>
      <span class="ac-hint">{section.hint}</span>
    </label>
  {/each}

  {#if !isNew}
    <section class="ac-section ac-references">
      <h3>Referenced by</h3>
      {#if references.length === 0}
        <p class="ac-empty">Nothing links here yet</p>
      {:else}
        <ul class="ac-list">
          {#each references as ref, index (`${index}-${ref.key}`)}
            {@const target = referenceTarget(ref)}
            <li class="ac-list-row">
              <span class="ac-muted">{ref.kind}</span>
              {#if target && isModuleEnabled(target.module)}
                <button class="ac-link" onclick={() => onnavigate(target.module, target.item, target.tab)}>{ref.title}</button>
              {:else}
                <span>{ref.title}</span>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}
</div>

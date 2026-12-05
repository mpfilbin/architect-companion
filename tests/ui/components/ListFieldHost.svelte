<script lang="ts">
  import ListField from "../../../src/ui/components/ListField.svelte";

  /** Keeps the list in a variable, as a form keeps it in its draft, and reports each change. */
  let { initial, onvalue }: { initial: string[]; onvalue: (value: string[]) => void } = $props();
  // svelte-ignore state_referenced_locally -- the starting list is read once
  let value = $state(initial);
</script>

<ListField
  label="Goals"
  name="goals"
  noun="goal"
  help="vision.goals"
  {value}
  onchange={(next) => {
    value = next;
    onvalue(next);
  }}
/>

<script lang="ts">
  import type { FieldHelpKey } from "../field-help";
  import FieldLabel from "./FieldLabel.svelte";

  let { label, help, name, value = $bindable("") }: { label: string; help: FieldHelpKey; name: string; value?: string } = $props();

  /** Opens the calendar as soon as the field is entered; the browser closes it again when the field is left. */
  function openPicker(event: FocusEvent): void {
    const input = event.currentTarget as HTMLInputElement;
    try {
      input.showPicker?.();
    } catch {
      // The browser only opens it for a click or a key press; Tab can still use the field by typing.
    }
  }
</script>

<label class="ac-field">
  <FieldLabel {label} {help} />
  <input {name} type="date" bind:value onfocus={openPicker} />
</label>

<script lang="ts">
  import { FIELD_HELP, type FieldHelpKey } from "../field-help";
  import { addHelpIcon } from "./help";

  /** A form field's label: bold text followed by a (?) icon whose tooltip says what the field collects. */
  let { label, help }: { label: string; help: FieldHelpKey } = $props();
  let icon: HTMLSpanElement;

  $effect(() => {
    icon.replaceChildren();
    addHelpIcon(icon, FIELD_HELP[help]);
  });
</script>

<span class="ac-field-label">{label}<span class="ac-help-slot" bind:this={icon}></span></span>

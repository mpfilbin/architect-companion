<script lang="ts">
  import { FIELD_HELP, type FieldHelpKey } from "../field-help";
  import { useIcons } from "../ports";
  import { addHelpIcon, describeField } from "./help";

  /** A form field's label: bold text followed by a (?) icon whose tooltip says what the field collects. */
  let { label, help }: { label: string; help: FieldHelpKey } = $props();
  const icons = useIcons();
  let icon: HTMLSpanElement;

  $effect(() => {
    const text = FIELD_HELP[help];
    icon.replaceChildren();
    addHelpIcon(icons, icon, text, true);
    // The help is the field's description, not part of its name.
    const field = icon.closest<HTMLElement>("label, .ac-field");
    const control = field ? describeField(field, text) : null;
    return () => control?.removeAttribute("aria-description");
  });
</script>

<span class="ac-field-label">{label}<span class="ac-help-slot" bind:this={icon}></span></span>

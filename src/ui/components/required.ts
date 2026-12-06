/**
 * Marks a text field of a dialog as required: it gets the red `ac-invalid` border (and aria-invalid) while its value is
 * not valid, and loses both as soon as it is. By default a value is valid once it is not blank. Call it after the
 * field's starting value is set, so the first state is right.
 */
export function markRequired(input: HTMLInputElement | HTMLTextAreaElement, isValid: (value: string) => boolean = (value) => value.trim() !== ""): void {
  const refresh = (): void => {
    const invalid = !isValid(input.value);
    input.classList.toggle("ac-invalid", invalid);
    input.setAttribute("aria-invalid", String(invalid));
  };
  input.addEventListener("input", refresh);
  refresh();
}

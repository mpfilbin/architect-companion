<script lang="ts">
  import { Menu } from "obsidian";
  import type { Snippet } from "svelte";
  import Icon from "./Icon.svelte";
  import type { MenuSpec } from "./menu-bar";

  /** `children` goes at the right end of the bar, for a status. */
  let { label, menus, children }: { label: string; menus: MenuSpec[]; children?: Snippet } = $props();
  /** The menu that is open, if any. */
  let openId = $state<string | null>(null);
  let bar: HTMLElement;

  function open(spec: MenuSpec, button: HTMLElement): void {
    const menu = new Menu();
    for (const entry of spec.entries) {
      if (entry === "separator") {
        menu.addSeparator();
        continue;
      }
      menu.addItem((item) => {
        item.setTitle(entry.label);
        if (entry.icon) item.setIcon(entry.icon);
        if (entry.warning) item.setWarning(true);
        if (entry.disabled) item.setDisabled(true);
        if (entry.checked !== undefined) item.setChecked(entry.checked);
        item.onClick(() => entry.onselect());
      });
    }
    openId = spec.id;
    menu.onHide(() => {
      if (openId === spec.id) openId = null;
    });
    const box = button.getBoundingClientRect();
    menu.showAtPosition({ x: box.left, y: box.bottom });
  }

  /** Left and right move between the menus, as in a desktop menu bar. */
  function onkeydown(event: KeyboardEvent): void {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const buttons = [...bar.querySelectorAll<HTMLButtonElement>(".ac-menubar-item")];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    event.preventDefault();
    buttons[(at + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length].focus();
  }
</script>

<div class="ac-menubar" role="menubar" aria-label={label} tabindex="-1" bind:this={bar} {onkeydown}>
  {#each menus as spec (spec.id)}
    <button
      class="ac-menubar-item ac-menu-{spec.id}"
      role="menuitem"
      aria-haspopup="menu"
      aria-expanded={openId === spec.id}
      onclick={(event) => open(spec, event.currentTarget)}
    >
      <span>{spec.label}</span>
      <Icon name="chevron-down" />
    </button>
  {/each}
  <span class="ac-spacer"></span>
  {@render children?.()}
</div>

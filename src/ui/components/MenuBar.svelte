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
  /** The one menu button that is a Tab stop; the arrow keys move it, as in a desktop menu bar. */
  let stop = $state<string | null>(null);
  let stopId = $derived(menus.some((spec) => spec.id === stop) ? stop : (menus[0]?.id ?? null));

  /** When and which menu was last hidden. */
  let hidden = { id: "", at: 0 };
  /** Obsidian hides a menu on the mouse button going down, so the click that follows on the same button would open it again. */
  const REOPEN_GUARD_MS = 200;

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
      hidden = { id: spec.id, at: Date.now() };
      if (openId === spec.id) openId = null;
    });
    const box = button.getBoundingClientRect();
    menu.showAtPosition({ x: box.left, y: box.bottom });
  }

  /** Left, right, Home and End move between the menus; Down opens the one in focus. */
  function onkeydown(event: KeyboardEvent): void {
    const buttons = [...bar.querySelectorAll<HTMLButtonElement>(".ac-menubar-item")];
    const at = buttons.indexOf(bar.ownerDocument.activeElement as HTMLButtonElement);
    if (at < 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      const spec = menus[at];
      if (spec) open(spec, buttons[at]);
      return;
    }
    const to =
      event.key === "ArrowRight" ? (at + 1) % buttons.length
      : event.key === "ArrowLeft" ? (at - 1 + buttons.length) % buttons.length
      : event.key === "Home" ? 0
      : event.key === "End" ? buttons.length - 1
      : -1;
    if (to < 0) return;
    event.preventDefault();
    buttons[to].focus();
  }
</script>

<div class="ac-menubar-row">
  <!-- svelte-ignore a11y_interactive_supports_focus -- the menu items are the tab stops (one at a time, roving); the menubar itself must not be one -->
  <div class="ac-menubar" role="menubar" aria-label={label} bind:this={bar} {onkeydown}>
    {#each menus as spec (spec.id)}
      <button
        class="ac-menubar-item ac-menu-{spec.id}"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={openId === spec.id}
        tabindex={stopId === spec.id ? 0 : -1}
        onfocus={() => (stop = spec.id)}
        onclick={(event) => {
          // Only a mouse click (it has a click count) follows the mouse button that already closed the menu.
          if (event.detail > 0 && hidden.id === spec.id && Date.now() - hidden.at < REOPEN_GUARD_MS) return;
          open(spec, event.currentTarget);
        }}
      >
        <span>{spec.label}</span>
        <Icon name="chevron-down" />
      </button>
    {/each}
  </div>
  <span class="ac-spacer"></span>
  <!-- A status is not a menu item, so it sits beside the menubar, not in it. -->
  {@render children?.()}
</div>

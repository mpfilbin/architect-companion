/** Draws the small pictures and hover tips the screens put on their elements. */
export interface Icons {
  /** Puts the named icon inside `el`, replacing what it held. */
  setIcon(el: HTMLElement, name: string): void;
  /** Shows `text` above `el` while the pointer rests on it. */
  setTooltip(el: HTMLElement, text: string): void;
}

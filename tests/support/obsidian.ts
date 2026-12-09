/**
 * Minimal stand-in for the `obsidian` package, which ships type declarations
 * only (no runtime entry), so any module importing a value from it cannot be
 * loaded under vitest. vitest.config.ts aliases "obsidian" to this file.
 *
 * Model just enough behavior for the code under test, and record calls so
 * tests can assert on interactions that have no observable DOM effect.
 */
import { parse as yamlParse, stringify as yamlStringify } from "yaml";

type ElOptions = string | { text?: string; cls?: string | string[]; attr?: Record<string, string> };

function applyOptions(el: HTMLElement, options?: ElOptions): void {
  if (options === undefined) return;
  if (typeof options === "string") {
    el.className = options;
    return;
  }
  if (options.text !== undefined) el.textContent = options.text;
  if (options.cls) el.classList.add(...(Array.isArray(options.cls) ? options.cls : options.cls.split(" ")));
  for (const [key, value] of Object.entries(options.attr ?? {})) el.setAttribute(key, value);
}

/** Obsidian patches these helpers onto every element; replicate the ones used. */
export function installObsidianDomHelpers(): void {
  if (typeof HTMLElement === "undefined" || "createEl" in HTMLElement.prototype) return;
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  proto.createEl = function (this: HTMLElement, tag: string, options?: ElOptions): HTMLElement {
    const el = document.createElement(tag);
    applyOptions(el, options);
    this.appendChild(el);
    return el;
  };
  proto.createDiv = function (this: HTMLElement, options?: ElOptions): HTMLElement {
    return (this as unknown as { createEl(t: string, o?: ElOptions): HTMLElement }).createEl("div", options);
  };
  proto.addClass = function (this: HTMLElement, ...classes: string[]): void {
    this.classList.add(...classes);
  };
  proto.removeClass = function (this: HTMLElement, ...classes: string[]): void {
    this.classList.remove(...classes);
  };
  proto.empty = function (this: HTMLElement): void {
    this.replaceChildren();
  };
  proto.setText = function (this: HTMLElement, text: string): void {
    this.textContent = text;
  };
}

installObsidianDomHelpers();

export const notices: string[] = [];
export const modals: Modal[] = [];
/** The menus created so far (test helper). */
export const menus: Menu[] = [];
export const createdSettings: Setting[] = [];
export const markdownRenders: { markdown: string; sourcePath: string }[] = [];

export function resetObsidianStandIn(): void {
  notices.length = 0;
  modals.length = 0;
  menus.length = 0;
  createdSettings.length = 0;
  inputSuggests.length = 0;
  markdownRenders.length = 0;
}

export function normalizePath(path: string): string {
  const cleaned = path.replace(/[\\/]+/g, "/").replace(/[  ]/g, " ").replace(/^\/+|\/+$/g, "");
  return cleaned === "" ? "/" : cleaned.normalize("NFC");
}

export function parseYaml(text: string): unknown {
  return yamlParse(text);
}

export function stringifyYaml(value: unknown): string {
  return yamlStringify(value);
}

export function setIcon(el: HTMLElement, icon: string): void {
  el.setAttribute("data-icon", icon);
}

export function setTooltip(el: HTMLElement, tooltip: string, _options?: unknown): void {
  el.setAttribute("data-tooltip", tooltip);
}

export class Notice {
  constructor(public message: string) {
    notices.push(message);
  }
}

export class App {
  /** The app's own hotkeys, the parent of a scope a view pushes. */
  scope = new Scope();
  /** The scope stack: the last pushed is asked first. */
  keymap = {
    scopes: [] as Scope[],
    pushScope(scope: Scope): void {
      this.scopes.push(scope);
    },
    popScope(scope: Scope): void {
      this.scopes = this.scopes.filter((pushed) => pushed !== scope);
    },
  };
  workspace: any = {};
  vault: any = {};
  fileManager: any = {};
  metadataCache: any = {};
  /** Vault-specific local storage, kept on the device and outside the vault. */
  localStorage = new Map<string, unknown>();
  loadLocalStorage(key: string): unknown {
    return this.localStorage.get(key) ?? null;
  }
  saveLocalStorage(key: string, data: unknown): void {
    if (data === null) this.localStorage.delete(key);
    else this.localStorage.set(key, data);
  }
}

export class Component {
  loaded = false;
  cleanups: (() => void)[] = [];
  load(): void {
    this.loaded = true;
  }
  unload(): void {
    this.loaded = false;
    for (const cleanup of this.cleanups.splice(0)) cleanup();
  }
  register(cb: () => void): void {
    this.cleanups.push(cb);
  }
  registerEvent(_ref: unknown): void {}
  /** As Obsidian's: the listener is removed when the component unloads. */
  registerDomEvent(el: EventTarget, type: string, listener: (event: Event) => unknown, options?: AddEventListenerOptions): void {
    el.addEventListener(type, listener, options);
    this.register(() => el.removeEventListener(type, listener, options));
  }
}

export class TAbstractFile {
  name: string;
  parent: TFolder | null = null;
  constructor(public path: string) {
    this.name = path.split("/").pop() ?? path;
  }
}

export class TFile extends TAbstractFile {
  basename: string;
  extension: string;
  stat = { ctime: 0, mtime: 0, size: 0 };
  constructor(path: string) {
    super(path);
    const dot = this.name.lastIndexOf(".");
    this.basename = dot > 0 ? this.name.slice(0, dot) : this.name;
    this.extension = dot > 0 ? this.name.slice(dot + 1) : "";
  }
}

export class TFolder extends TAbstractFile {
  children: TAbstractFile[] = [];
  isRoot(): boolean {
    return this.path === "/";
  }
}

type LifecycleView = { onOpen?(): Promise<void>; setState?(state: unknown, result: unknown): Promise<void> };

export class WorkspaceLeaf {
  view: unknown = null;
  viewState: unknown = null;
  /** Set by a test that wants the view lifecycle of the real thing: setViewState then makes the view as Obsidian does. */
  viewFactory: ((leaf: WorkspaceLeaf) => unknown) | null = null;
  headerUpdates = 0;
  private opened = false;
  constructor(public app: App = new App()) {}
  /**
   * Records the state. With a `viewFactory` it also does what Obsidian's does: makes the view the first time, calls its
   * `onOpen` once, then its `setState` with the state's own `state`.
   */
  async setViewState(state: unknown): Promise<void> {
    this.viewState = state;
    if (!this.viewFactory) return;
    this.view ??= this.viewFactory(this);
    const view = this.view as LifecycleView;
    if (!this.opened) {
      this.opened = true;
      await view.onOpen?.();
    }
    await view.setState?.((state as { state?: unknown })?.state ?? {}, {});
  }
  updateHeader(): void {
    this.headerUpdates += 1;
  }
  async openFile(file: TFile): Promise<void> {
    this.viewState = { type: "markdown", file: file.path };
  }
}

export class ItemView extends Component {
  app: App;
  /** The leaf's view element (`.workspace-leaf-content`); `contentEl` is inside it, as in Obsidian. */
  containerEl: HTMLElement;
  contentEl: HTMLElement;
  constructor(public leaf: WorkspaceLeaf) {
    super();
    this.app = leaf.app;
    this.containerEl = document.createElement("div");
    this.contentEl = document.createElement("div");
    this.containerEl.append(this.contentEl);
  }
  getState(): Record<string, unknown> {
    return {};
  }
  async setState(_state: unknown, _result: unknown): Promise<void> {}
}

type Command = { id: string; name: string; callback?: () => unknown };

export class Plugin extends Component {
  data: unknown = null;
  settingTabs: unknown[] = [];
  views = new Map<string, (leaf: WorkspaceLeaf) => unknown>();
  ribbonIcons: { icon: string; title: string; callback: () => unknown }[] = [];
  commands: Command[] = [];
  events: unknown[] = [];
  constructor(public app: App, public manifest: unknown = {}) {
    super();
  }
  async loadData(): Promise<unknown> {
    return this.data;
  }
  async saveData(data: unknown): Promise<void> {
    this.data = JSON.parse(JSON.stringify(data));
  }
  addCommand(command: Command): void {
    this.commands.push(command);
  }
  addRibbonIcon(icon: string, title: string, callback: () => unknown): HTMLElement {
    this.ribbonIcons.push({ icon, title, callback });
    return document.createElement("div");
  }
  registerView(type: string, factory: (leaf: WorkspaceLeaf) => unknown): void {
    this.views.set(type, factory);
  }
  addSettingTab(tab: unknown): void {
    this.settingTabs.push(tab);
  }
  override registerEvent(ref: unknown): void {
    this.events.push(ref);
  }
}

export class PluginSettingTab {
  containerEl: HTMLElement;
  constructor(public app: App, public plugin: Plugin) {
    this.containerEl = document.createElement("div");
  }
}

/** The keys a dialog listens for. As in Obsidian, a handler that returns false has dealt with the key press. */
export class Scope {
  constructor(public parent?: Scope) {}
  handlers: { modifiers: string[]; key: string | null; handler: (event: KeyboardEvent) => unknown }[] = [];
  register(modifiers: string[], key: string | null, handler: (event: KeyboardEvent) => unknown): unknown {
    const entry = { modifiers, key, handler };
    this.handlers.push(entry);
    return entry;
  }
  /** Test helper: presses a key with no modifiers. Returns what the handler returned, or undefined when none is listening. */
  press(key: string, event: KeyboardEvent, modifiers: string[] = []): unknown {
    const entry = this.handlers.find((candidate) => candidate.key === key && candidate.modifiers.join() === modifiers.join());
    return entry?.handler(event);
  }
}

export class Modal {
  scope = new Scope();
  titleEl: HTMLElement = document.createElement("div");
  contentEl: HTMLElement = document.createElement("div");
  isOpen = false;
  constructor(public app: App) {}
  open(): void {
    this.isOpen = true;
    modals.push(this);
    this.onOpen();
  }
  /** Like Obsidian's: closing a modal that is already closed (Escape, then a button) does nothing. */
  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.onClose();
  }
  onOpen(): void {}
  onClose(): void {}
}

export abstract class FuzzySuggestModal<T> extends Modal {
  placeholder = "";
  setPlaceholder(text: string): void {
    this.placeholder = text;
  }
  abstract getItems(): T[];
  abstract getItemText(item: T): string;
  abstract onChooseItem(item: T, evt: unknown): void;
  /** Test helper: what the user would see, and a way to pick one. */
  choose(text: string): void {
    const item = this.getItems().find((candidate) => this.getItemText(candidate) === text);
    if (item === undefined) throw new Error(`No suggestion "${text}"`);
    this.close();
    this.onChooseItem(item, null);
  }
}

class ValueComponent<V> {
  value: V;
  changeHandler: ((value: V) => unknown) | null = null;
  constructor(initial: V) {
    this.value = initial;
  }
  getValue(): V {
    return this.value;
  }
  setValue(value: V): this {
    this.value = value;
    return this;
  }
  onChange(handler: (value: V) => unknown): this {
    this.changeHandler = handler;
    return this;
  }
  /** Test helper: simulate the user changing the value. */
  change(value: V): void {
    this.value = value;
    void this.changeHandler?.(value);
  }
}

export class TextComponent extends ValueComponent<string> {
  placeholder = "";
  inputEl: HTMLInputElement | HTMLTextAreaElement = typeof document === "undefined" ? ({} as any) : document.createElement("input");
  constructor() {
    super("");
  }
  setValue(value: string): this {
    super.setValue(value);
    if (typeof document !== "undefined") this.inputEl.value = value;
    return this;
  }
  /** Test helper: as typing does, sets the field and tells anything listening to it. */
  change(value: string): void {
    this.value = value;
    if (typeof document !== "undefined") {
      this.inputEl.value = value;
      this.inputEl.dispatchEvent(new Event("input"));
    }
    void this.changeHandler?.(value);
  }
  setPlaceholder(placeholder: string): this {
    this.placeholder = placeholder;
    return this;
  }
}

export class TextAreaComponent extends TextComponent {
  inputEl: HTMLTextAreaElement = typeof document === "undefined" ? ({} as any) : document.createElement("textarea");
}

export class ToggleComponent extends ValueComponent<boolean> {
  constructor() {
    super(false);
  }
}

export class DropdownComponent extends ValueComponent<string> {
  private added = new Map<string, string>();
  selectEl: HTMLSelectElement = typeof document === "undefined" ? ({ querySelector: () => null } as any) : document.createElement("select");
  constructor() {
    super("");
  }
  /** The current options. With a DOM they are read from the select, so emptying it (as real code does) clears them. */
  get options(): Map<string, string> {
    if (typeof document === "undefined") return this.added;
    return new Map([...this.selectEl.options].map((option) => [option.value, option.textContent ?? ""]));
  }
  addOption(value: string, label: string): this {
    this.added.set(value, label);
    if (typeof document !== "undefined") {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      this.selectEl.appendChild(option);
    }
    return this;
  }
  setValue(value: string): this {
    super.setValue(value);
    if (typeof document !== "undefined") this.selectEl.value = value;
    return this;
  }
}

export class SearchComponent extends TextComponent {
  inputEl: HTMLInputElement = typeof document === "undefined" ? ({} as any) : document.createElement("input");
  clearButtonEl: HTMLElement = typeof document === "undefined" ? ({} as any) : document.createElement("div");
  /** The box holding both, as Obsidian builds it. */
  containerEl: HTMLElement = typeof document === "undefined" ? ({} as any) : document.createElement("div");
  constructor() {
    super();
    if (typeof document === "undefined") return;
    this.containerEl.className = "search-input-container";
    this.containerEl.append(this.inputEl, this.clearButtonEl);
    this.inputEl.type = "search";
    this.inputEl.addEventListener("input", () => void this.changeHandler?.(this.inputEl.value));
    // As in Obsidian: empties the box and reports the change, but fires no input event.
    this.clearButtonEl.addEventListener("click", () => {
      this.inputEl.value = "";
      void this.changeHandler?.("");
      this.inputEl.focus();
    });
  }
  getValue(): string {
    return this.inputEl.value;
  }
  setValue(value: string): this {
    this.inputEl.value = value;
    return this;
  }
  /** Test helper: simulate the user typing. */
  change(value: string): void {
    this.inputEl.value = value;
    this.inputEl.dispatchEvent(new Event("input"));
  }
}

/** The input suggestions created so far (test helper). */
export const inputSuggests: AbstractInputSuggest<any>[] = [];

export abstract class AbstractInputSuggest<T> {
  isOpen = false;
  private items: T[] = [];
  private selectHandler: ((value: T, evt: unknown) => unknown) | null = null;
  constructor(public app: App, private readonly textInputEl: HTMLInputElement) {
    // As in Obsidian: asks on input and on focus, and an empty answer closes the list.
    const show = () => {
      this.items = this.getSuggestions(this.textInputEl.value);
      if (this.items.length > 0) this.open();
      else this.close();
    };
    textInputEl.addEventListener("input", show);
    textInputEl.addEventListener("focus", show);
    textInputEl.addEventListener("blur", () => this.close());
    inputSuggests.push(this);
  }
  protected abstract getSuggestions(query: string): T[];
  abstract renderSuggestion(value: T, el: HTMLElement): void;
  onSelect(handler: (value: T, evt: unknown) => unknown): this {
    this.selectHandler = handler;
    return this;
  }
  selectSuggestion(value: T, evt: unknown): void {
    this.selectHandler?.(value, evt);
  }
  open(): void {
    this.isOpen = true;
  }
  close(): void {
    this.isOpen = false;
  }
  private rows(): { item: T; el: HTMLElement }[] {
    if (!this.isOpen) return [];
    return this.items.map((item) => {
      const el = document.createElement("div");
      this.renderSuggestion(item, el);
      return { item, el };
    });
  }
  /** Test helper: what the open dropdown shows, one string per row with its parts joined by " | ". */
  shown(): string[] {
    return this.rows().map(({ el }) => [...el.children].map((child) => child.textContent).join(" | "));
  }
  /** Test helper: pick the row whose first line is `text`. */
  choose(text: string): void {
    const row = this.rows().find(({ el }) => el.firstElementChild?.textContent === text);
    if (!row) throw new Error(`No suggestion "${text}"`);
    this.selectSuggestion(row.item, null);
  }
}

export class ButtonComponent {
  buttonEl: HTMLButtonElement = typeof document === "undefined" ? ({} as any) : document.createElement("button");
  disabled = false;
  setDisabled(disabled: boolean): this {
    this.disabled = disabled;
    this.buttonEl.disabled = disabled;
    return this;
  }
  text = "";
  cta = false;
  warning = false;
  clickHandler: (() => unknown) | null = null;
  setButtonText(text: string): this {
    this.text = text;
    return this;
  }
  setCta(): this {
    this.cta = true;
    if (typeof document !== "undefined") this.buttonEl.classList.add("mod-cta");
    return this;
  }
  setWarning(): this {
    this.warning = true;
    if (typeof document !== "undefined") this.buttonEl.classList.add("mod-warning");
    return this;
  }
  onClick(handler: () => unknown): this {
    this.clickHandler = handler;
    // A click on the element, as a key press that activates it would cause, runs the handler as well.
    if (typeof document !== "undefined") this.buttonEl.addEventListener("click", () => void handler());
    return this;
  }
  /** Test helper. As in Obsidian, a disabled button does nothing. */
  async click(): Promise<void> {
    if (this.disabled) return;
    await this.clickHandler?.();
  }
}

export class MenuItem {
  title = "";
  icon = "";
  warning = false;
  disabled = false;
  separator = false;
  checked: boolean | null = null;
  private handler: ((evt: unknown) => unknown) | null = null;
  setTitle(title: string): this {
    this.title = title;
    return this;
  }
  setIcon(icon: string | null): this {
    this.icon = icon ?? "";
    return this;
  }
  setWarning(warning: boolean): this {
    this.warning = warning;
    return this;
  }
  setChecked(checked: boolean | null): this {
    this.checked = checked;
    return this;
  }
  setDisabled(disabled: boolean): this {
    this.disabled = disabled;
    return this;
  }
  onClick(handler: (evt: unknown) => unknown): this {
    this.handler = handler;
    return this;
  }
  /** Test helper: as a click in Obsidian's menu, which does nothing when disabled. */
  run(): unknown {
    return this.disabled ? undefined : this.handler?.({});
  }
}

export class Menu {
  items: MenuItem[] = [];
  position: { x: number; y: number } | null = null;
  isOpen = false;
  private hideHandlers: (() => unknown)[] = [];
  constructor() {
    menus.push(this);
  }
  addItem(build: (item: MenuItem) => unknown): this {
    const item = new MenuItem();
    build(item);
    this.items.push(item);
    return this;
  }
  addSeparator(): this {
    const item = new MenuItem();
    item.separator = true;
    this.items.push(item);
    return this;
  }
  onHide(handler: () => unknown): this {
    this.hideHandlers.push(handler);
    return this;
  }
  showAtPosition(position: { x: number; y: number }): this {
    this.position = position;
    this.isOpen = true;
    return this;
  }
  hide(): this {
    if (!this.isOpen) return this;
    this.isOpen = false;
    for (const handler of this.hideHandlers) handler();
    return this;
  }
  /** The titles of the entries, with "-" for a separator. */
  get titles(): string[] {
    return this.items.map((item) => (item.separator ? "-" : item.title));
  }
  /** Test helper: as choosing an entry in Obsidian does, closes the menu and then runs the entry. */
  choose(title: string): unknown {
    const item = this.items.find((entry) => entry.title === title);
    if (!item) throw new Error(`No menu entry "${title}" in: ${this.titles.join(", ")}`);
    if (item.disabled) return undefined;
    this.hide();
    return item.run();
  }
}

export class Setting {
  name = "";
  desc = "";
  // Only in DOM tests; node-environment tests never read them.
  settingEl: HTMLElement = typeof document === "undefined" ? ({ classList: new Set() } as any) : document.createElement("div");
  nameEl: HTMLElement = typeof document === "undefined" ? ({} as any) : this.settingEl.appendChild(document.createElement("div"));
  texts: TextComponent[] = [];
  searches: SearchComponent[] = [];
  textAreas: TextAreaComponent[] = [];
  toggles: ToggleComponent[] = [];
  dropdowns: DropdownComponent[] = [];
  buttons: ButtonComponent[] = [];
  heading = false;
  setHeading(): this {
    this.heading = true;
    return this;
  }
  constructor(public containerEl: HTMLElement) {
    createdSettings.push(this);
    if (typeof document !== "undefined" && typeof containerEl?.appendChild === "function") containerEl.appendChild(this.settingEl);
  }
  setName(name: string): this {
    this.name = name;
    if (typeof document !== "undefined") this.nameEl.textContent = name;
    return this;
  }
  setDesc(desc: string): this {
    this.desc = desc;
    return this;
  }
  addText(cb: (text: TextComponent) => unknown): this {
    const component = new TextComponent();
    this.texts.push(component);
    cb(component);
    return this;
  }
  addSearch(cb: (search: SearchComponent) => unknown): this {
    const component = new SearchComponent();
    this.searches.push(component);
    if (typeof document !== "undefined") this.settingEl.appendChild(component.containerEl);
    cb(component);
    return this;
  }
  addTextArea(cb: (text: TextAreaComponent) => unknown): this {
    const component = new TextAreaComponent();
    this.textAreas.push(component);
    cb(component);
    return this;
  }
  addToggle(cb: (toggle: ToggleComponent) => unknown): this {
    const component = new ToggleComponent();
    this.toggles.push(component);
    cb(component);
    return this;
  }
  addDropdown(cb: (dropdown: DropdownComponent) => unknown): this {
    const component = new DropdownComponent();
    this.dropdowns.push(component);
    cb(component);
    return this;
  }
  addButton(cb: (button: ButtonComponent) => unknown): this {
    const component = new ButtonComponent();
    this.buttons.push(component);
    if (typeof document !== "undefined") this.settingEl.appendChild(component.buttonEl);
    cb(component);
    return this;
  }
}

/** Finds the Setting with this name among those created so far (test helper). */
export function settingNamed(name: string): Setting {
  const found = createdSettings.find((setting) => setting.name === name);
  if (!found) throw new Error(`No setting named "${name}"`);
  return found;
}

/** Real network is never available in tests: code must inject a request function. */
export async function requestUrl(_param: unknown): Promise<never> {
  throw new Error("requestUrl stand-in: inject a request function in tests");
}

export class MarkdownRenderer {
  static async render(_app: unknown, markdown: string, el: HTMLElement, sourcePath: string, _component: unknown): Promise<void> {
    markdownRenders.push({ markdown, sourcePath });
    const pre = document.createElement("pre");
    pre.textContent = markdown;
    el.appendChild(pre);
  }
}

export const mermaidStub = {
  parse: async (_source: string): Promise<unknown> => true,
  render: async (id: string, _source: string): Promise<{ svg: string }> => ({ svg: `<svg data-id="${id}"></svg>` }),
};

export async function loadMermaid(): Promise<typeof mermaidStub> {
  return mermaidStub;
}

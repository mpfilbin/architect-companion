/**
 * Minimal stand-in for the `obsidian` package, which ships type declarations
 * only (no runtime entry), so any module importing a value from it cannot be
 * loaded under vitest. vitest.config.ts aliases "obsidian" to this file.
 *
 * Model just enough behavior for the code under test, and record calls so
 * tests can assert on interactions that have no observable DOM effect.
 */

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

export class App {
  workspace: any = {};
  vault: any = {};
  metadataCache: any = {};
}

export class Component {
  loaded = false;
  load(): void {
    this.loaded = true;
  }
  unload(): void {
    this.loaded = false;
  }
}

export class WorkspaceLeaf {
  view: unknown = null;
  viewState: unknown = null;
  async setViewState(state: unknown): Promise<void> {
    this.viewState = state;
  }
}

export class ItemView extends Component {
  contentEl: HTMLElement;
  constructor(public leaf: WorkspaceLeaf) {
    super();
    this.contentEl = document.createElement("div");
  }
}

type Command = { id: string; name: string; callback?: () => unknown };

export class Plugin extends Component {
  data: unknown = null;
  settingTabs: unknown[] = [];
  registeredEvents: unknown[] = [];
  views = new Map<string, (leaf: WorkspaceLeaf) => unknown>();
  ribbonIcons: { icon: string; title: string; callback: () => unknown }[] = [];
  commands: Command[] = [];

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
  registerEvent(ref: unknown): void {
    this.registeredEvents.push(ref);
  }
}

export class PluginSettingTab {
  containerEl: HTMLElement;
  constructor(public app: App, public plugin: Plugin) {
    this.containerEl = document.createElement("div");
  }
}

import type { App } from "obsidian";
import type { Vault } from "../kernel/ports/Vault";
import type { Notifier } from "../kernel/ports/Notifier";
import { ObsidianNotifier } from "../infrastructure/obsidian/ObsidianNotifier";
import { obsidianVault } from "../infrastructure/obsidian/vault";
import { KrokiClient } from "../services/kroki";
import { isKrokiHostTrusted } from "../services/kroki-trust";
import type { ArchitectCompanionSettings } from "../settings";
import { StencilStore } from "../storage/StencilStore";
import { StoreRegistry } from "../storage/StoreRegistry";
import { ObsidianWorkspaceNavigator, type WorkspaceNavigator } from "./WorkspaceNavigator";

/** Everything the plugin is built from. */
export interface Composition {
  vault: Vault;
  notifier: Notifier;
  navigator: WorkspaceNavigator;
  /** Kroki is on only when data.json says so and this device has confirmed that server (C-12). */
  kroki: KrokiClient;
  stencils: StencilStore;
  stores: StoreRegistry;
}

/** The one place that builds the adapters and wires them together. `settings` is read when used, as it is replaced on load. */
export function compose(app: App, settings: () => ArchitectCompanionSettings): Composition {
  const vault = obsidianVault(app);
  const notifier = new ObsidianNotifier();
  return {
    vault,
    notifier,
    navigator: new ObsidianWorkspaceNavigator(app, notifier),
    kroki: new KrokiClient(() => ({ url: settings().kroki.url, enabled: settings().kroki.enabled && isKrokiHostTrusted(app, settings().kroki.url) })),
    stencils: new StencilStore(vault.files, () => settings().stencilFolder),
    stores: new StoreRegistry(vault),
  };
}

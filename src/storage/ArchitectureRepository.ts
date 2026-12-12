import { styleById } from "../domain/catalog";
import { removeById, replaceById } from "../domain/collections";
import { normalizeArchitecture } from "../domain/normalize";
import { BUSINESS_FORMAT, type ArchitectureDoc, type BuildingBlock } from "../domain/types";
import { DocumentRepository } from "./DocumentRepository";
import { PROJECT_FILES } from "./paths";
import type { ProjectCore } from "./ProjectCore";

/** The architecture document: the styles, the integration pattern and the building blocks. */
export class ArchitectureRepository {
  private readonly document: DocumentRepository<ArchitectureDoc>;

  constructor(private readonly core: ProjectCore) {
    this.document = new DocumentRepository(core, PROJECT_FILES.architecture, normalizeArchitecture);
  }

  setPrimaryStyle(styleId: string): Promise<ArchitectureDoc> {
    return this.core.serialize(async () => {
      if (styleId && !styleById(styleId)) throw new Error("Choose a style from the catalog");
      return this.document.updateInJob((d) => ({ ...d, primaryStyleId: styleId }));
    });
  }

  /** Records the style the system has today; empty clears it. */
  setBaselineStyle(styleId: string): Promise<ArchitectureDoc> {
    return this.core.serialize(async () => {
      if (styleId && !styleById(styleId)) throw new Error("Choose a style from the catalog");
      return this.document.updateInJob((d) => ({ ...d, baselineStyleId: styleId }));
    });
  }

  setIntegrationPattern(value: string): Promise<ArchitectureDoc> {
    return this.document.update((d) => ({ ...d, integrationPattern: value }));
  }

  upsertBlock(block: BuildingBlock): Promise<BuildingBlock> {
    return this.core.serialize(async () => {
      const saved: BuildingBlock = {
        ...block,
        name: block.name.trim(),
        responsibility: block.responsibility.trim(),
        technology: block.technology.trim(),
        change: block.change.trim(),
        dependsOn: block.dependsOn.filter((id) => id !== block.id),
      };
      if (!saved.name) throw new Error("Block name is required");
      // Older versions would erase a domain they do not know, so the project says it needs this one first.
      const raised = saved.domain === "business" ? await this.core.requireFormat(BUSINESS_FORMAT) : null;
      try {
        const doc = await this.document.updateInJob((d) => ({ ...d, blocks: replaceById(d.blocks, saved) }));
        return doc.blocks.find((existing) => existing.id === saved.id) ?? saved;
      } catch (error) {
        // The block was refused (an unreadable system.json, entries that would be dropped): do not leave the project
        // stamped for a block it does not have, which older versions could then no longer edit.
        if (raised !== null) await this.core.changeMeta((meta) => (meta.schemaVersion === BUSINESS_FORMAT ? { ...meta, schemaVersion: raised } : meta)).catch(() => undefined);
        throw error;
      }
    });
  }

  removeBlock(id: string): Promise<void> {
    return this.document
      .update((d) => ({
        ...d,
        blocks: removeById(d.blocks, id).map((b) => ({ ...b, dependsOn: b.dependsOn.filter((dep) => dep !== id) })),
      }))
      .then(() => undefined);
  }
}

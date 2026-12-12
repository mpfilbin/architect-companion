import type { QualityDoc, QualityItem, TradeoffNote } from "../domain/types";
import { CollectionRepository } from "./CollectionRepository";
import * as collections from "./collections";
import { DocumentRepository } from "./DocumentRepository";
import { PROJECT_FILES } from "./paths";
import type { ProjectCore } from "./ProjectCore";
import { normalizeQuality } from "../domain/normalize";

/** The quality document: the ranked characteristics and the trade-off notes between them. */
export class QualityRepository {
  private readonly items: CollectionRepository<QualityDoc, QualityItem>;
  private readonly document: DocumentRepository<QualityDoc>;

  constructor(core: ProjectCore) {
    this.items = new CollectionRepository(core, collections.qualityItems);
    this.document = new DocumentRepository(core, PROJECT_FILES.quality, normalizeQuality);
  }

  upsertItem(item: QualityItem): Promise<QualityItem> {
    return this.items.upsert(item);
  }

  deleteItem(id: string): Promise<void> {
    return this.items.delete(id);
  }

  /** Moves a characteristic to `toIndex` in the ranking. The list order is the rank, so this is the only write. */
  moveItem(id: string, toIndex: number): Promise<void> {
    return this.items.move(id, toIndex);
  }

  /** Trade-off notes are keyed by their (leftId, rightId) pair, as in the app; an existing note keeps its id. */
  async upsertTradeoff(note: TradeoffNote): Promise<TradeoffNote> {
    let saved = note;
    await this.document.update((d) => {
      const existing = d.tradeoffs.find((t) => t.leftId === note.leftId && t.rightId === note.rightId);
      saved = { ...note, id: existing?.id ?? note.id };
      const others = d.tradeoffs.filter((t) => !(t.leftId === note.leftId && t.rightId === note.rightId));
      return { ...d, tradeoffs: [...others, saved] };
    });
    return saved;
  }
}

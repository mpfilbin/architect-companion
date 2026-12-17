import type { CopyFormat, DiagramCheck, DiagramClipboard, DiagramFormat, DiagramTools } from "../../kernel/ports/DiagramTools";
import type { Kroki } from "../../kernel/ports/Kroki";
import { checkDiagram } from "./diagram-check";
import { copyDiagram } from "./diagram-copy";
import { diagramExport } from "./diagram-export";

/** Checks, exports and copies diagrams: Mermaid with Obsidian's bundled renderer, everything else through Kroki. */
export class ObsidianDiagramTools implements DiagramTools {
  constructor(private readonly kroki: Kroki) {}

  check(type: string, source: string): Promise<DiagramCheck> {
    return checkDiagram(this.kroki, type, source);
  }

  export(type: string, source: string, format: DiagramFormat): Promise<ArrayBuffer | string> {
    return diagramExport(this.kroki, type, source, format);
  }

  copy(type: string, source: string, format: CopyFormat, clipboard?: DiagramClipboard): Promise<void> {
    return copyDiagram(this.kroki, type, source, format, clipboard);
  }
}

import type { NoteBlock } from "../domain/note-markdown";
import type { ReportBlock } from "../domain/report";

export function placeholderFor(name: string): string {
  return `Embedded: ${name} (not included)`;
}

/** Note blocks for the report without rendering anything: diagrams as code, embeds as placeholders. */
export function plainNoteBlocks(blocks: NoteBlock[]): ReportBlock[] {
  return blocks.map((block): ReportBlock => {
    switch (block.kind) {
      case "diagram":
        return { kind: "code", lang: block.type, text: block.source };
      case "embed":
        return { kind: "picture", alt: block.name, url: null, placeholder: placeholderFor(block.name) };
      default:
        return block;
    }
  });
}

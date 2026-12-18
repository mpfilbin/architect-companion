import type { SketchRenderer } from "../../../src/report/ports/SketchRenderer";

/** Records the snapshots it is asked to draw. It draws nothing (null) unless a test says otherwise. */
export class RecordingSketchRenderer implements SketchRenderer {
  readonly svgSnapshots: unknown[] = [];
  readonly pngSnapshots: unknown[] = [];

  constructor(private readonly draws: Partial<SketchRenderer> = {}) {}

  async svg(snapshot: unknown): Promise<string | null> {
    this.svgSnapshots.push(snapshot);
    return this.draws.svg ? this.draws.svg(snapshot) : null;
  }

  async png(snapshot: unknown): Promise<ArrayBuffer | null> {
    this.pngSnapshots.push(snapshot);
    return this.draws.png ? this.draws.png(snapshot) : null;
  }
}

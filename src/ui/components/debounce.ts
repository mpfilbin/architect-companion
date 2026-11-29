/** Runs `run` once, `delay` ms after the last schedule(); flush() runs a pending call now, cancel() drops it. */
export class Debounced {
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly delay: number, private readonly run: () => void) {}

  get pending(): boolean {
    return this.timer !== null;
  }

  schedule(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), this.delay);
  }

  flush(): void {
    if (this.timer === null) return;
    clearTimeout(this.timer);
    this.timer = null;
    this.run();
  }

  cancel(): void {
    if (this.timer === null) return;
    clearTimeout(this.timer);
    this.timer = null;
  }
}

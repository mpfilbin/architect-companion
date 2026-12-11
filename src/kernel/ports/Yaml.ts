/** Reads and writes YAML, as Obsidian's front matter does. */
export interface Yaml {
  parse(text: string): unknown;
  stringify(value: unknown): string;
}

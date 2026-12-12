/** Tells the user something briefly, such as why an action failed. */
export interface Notifier {
  /** `durationMs` keeps it up longer than the default, for a message the user needs time to read. */
  notify(message: string, durationMs?: number): void;
}

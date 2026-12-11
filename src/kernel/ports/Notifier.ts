/** Tells the user something briefly, such as why an action failed. */
export interface Notifier {
  notify(message: string): void;
}

/** Resolves wikilinks the way the user's vault does. */
export interface LinkResolver {
  /** The path of the file a link to `linkpath`, written in the note at `from`, opens; null when it resolves to none. */
  resolve(linkpath: string, from: string): string | null;
  /** The shortest link text that reaches the file at `path` from the note at `from`, without the `.md` extension. */
  linktext(path: string, from: string): string;
}

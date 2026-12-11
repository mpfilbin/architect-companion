import type { FileSystem } from "./FileSystem";
import type { FrontMatterEditor } from "./FrontMatterEditor";
import type { LinkResolver } from "./LinkResolver";
import type { Yaml } from "./Yaml";

/** Everything the stores need from the vault, as ports. The composition root builds it once. */
export interface Vault {
  files: FileSystem;
  links: LinkResolver;
  frontMatter: FrontMatterEditor;
  yaml: Yaml;
}

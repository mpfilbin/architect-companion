import { parseYaml, stringifyYaml } from "obsidian";
import type { Yaml } from "../../../src/kernel/ports/Yaml";

/** A `Yaml` for tests that need frontmatter read and written. */
export const yaml: Yaml = { parse: (text) => parseYaml(text), stringify: (value) => stringifyYaml(value) };

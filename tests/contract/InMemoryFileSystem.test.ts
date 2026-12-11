import { describe } from "vitest";
import { fileSystemContract } from "./file-system";
import { InMemoryFileSystem } from "../support/doubles/InMemoryFileSystem";

describe("The in-memory file system double", () => {
  fileSystemContract(async () => {
    const files = new InMemoryFileSystem();
    return {
      files,
      seed: async (path, text) => void files.seed(path, text),
      refuseTrash: () => (files.trashWorks = false),
    };
  });
});

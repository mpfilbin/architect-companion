import { svgSize } from "../../services/rasterize";
import type { PickedFile, StencilFiles } from "../../sketches/ports/StencilFiles";

function readFileText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the file"));
    reader.readAsText(file);
  });
}

/** The input sits in the document while the picker is open and is removed afterwards. */
function pick(accept: string, multiple: boolean): Promise<PickedFile[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.multiple = multiple;
    input.hidden = true;
    const finish = (files: File[]) => {
      input.remove();
      resolve(files.map((file) => ({ name: file.name, size: file.size, text: () => readFileText(file) })));
    };
    input.addEventListener("change", () => finish(Array.from(input.files ?? [])));
    input.addEventListener("cancel", () => finish([]));
    document.body.appendChild(input);
    input.click();
  });
}

/** The `StencilFiles` port over the browser's file input, `FileReader` and `DOMParser`. */
export const browserStencilFiles: StencilFiles = {
  pick,
  svgSize(text) {
    const root = new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
    if (root.localName !== "svg" || root.getElementsByTagName("parsererror").length > 0) return null;
    return svgSize(text);
  },
};

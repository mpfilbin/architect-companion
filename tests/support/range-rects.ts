/**
 * jsdom has no layout, and gives Element but not Range the client rect list. CodeMirror measures text through a
 * Range on the animation frame after an edit scrolls to the cursor, so a frame that lands during a test throws.
 * An empty list is what a browser returns for text that is not laid out.
 */
if (typeof Range !== "undefined" && !Range.prototype.getClientRects) {
  Range.prototype.getClientRects = () => Object.assign([], { item: () => null }) as unknown as DOMRectList;
}

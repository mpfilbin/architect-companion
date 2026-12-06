/** JSON.parse that accepts a leading UTF-8 byte order mark, which some Windows editors add and JSON.parse rejects. */
export function parseJsonText(text: string): unknown {
  return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
}

/** Base64 of the UTF-8 bytes of `text`, chunked so large inputs don't overflow the call stack. */
export function base64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

/** Base64 of raw bytes, in chunks so large images don't overflow the argument list. */
export function base64Bytes(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/**
 * Whether `text` is more than `limit` UTF-8 bytes. Every UTF-16 unit takes between 1 and 3 bytes, so the length
 * alone settles most cases and the text is only encoded when it cannot.
 */
export function overBytes(text: string, limit: number): boolean {
  if (text.length > limit) return true;
  if (text.length * 3 <= limit) return false;
  return new TextEncoder().encode(text).length > limit;
}

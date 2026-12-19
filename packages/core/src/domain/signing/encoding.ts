// Portable base64 <-> ArrayBuffer helpers, deliberately using only
// atob/btoa (global in both browsers and Node 18+) rather than Node's
// Buffer -- packages/core is meant to type-check and run identically in
// the browser (apps/web, apps/mobile) and under vitest, and referencing
// the ambient Buffer type pulls in a Node-specific global that apps/web's
// own tsconfig project-reference build doesn't resolve the same way
// packages/core's own typecheck does.

export function bufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export function base64ToBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

import { describe, expect, it } from "vitest";
import { base64ToBuffer, bufferToBase64, sha256Hex } from "./encoding.js";

describe("sha256Hex", () => {
  it("matches known NIST test vectors", async () => {
    expect(await sha256Hex("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("base64 <-> buffer", () => {
  it("round-trips arbitrary bytes", () => {
    const bytes = new Uint8Array([0, 1, 2, 255, 254, 128, 42]);
    const b64 = bufferToBase64(bytes.buffer);
    const back = new Uint8Array(base64ToBuffer(b64));
    expect(Array.from(back)).toEqual(Array.from(bytes));
  });
});

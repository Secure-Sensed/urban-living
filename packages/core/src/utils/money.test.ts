import { describe, expect, it } from "vitest";
import { addKobo, koboToNaira, multiplyKobo, nairaToKobo } from "./money.js";

describe("money", () => {
  it("round-trips naira <-> kobo", () => {
    expect(nairaToKobo(450.5)).toBe(45050);
    expect(koboToNaira(45050)).toBe(450.5);
  });

  it("avoids float drift across repeated addition", () => {
    const kobo = Array.from({ length: 10 }, () => nairaToKobo(0.1));
    expect(addKobo(...kobo)).toBe(100); // 10 * 10 kobo, exact
  });

  it("multiplies kobo by a rate and rounds to the nearest kobo", () => {
    expect(multiplyKobo(10000, 0.7)).toBe(7000);
  });
});

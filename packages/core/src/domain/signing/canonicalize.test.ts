import { describe, expect, it } from "vitest";
import { canonicalize } from "./canonicalize.js";

describe("canonicalize", () => {
  it("sorts top-level keys regardless of insertion order", () => {
    expect(canonicalize({ b: 1, a: 2 })).toBe(canonicalize({ a: 2, b: 1 }));
    expect(canonicalize({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
  });

  it("sorts nested object keys", () => {
    const x = canonicalize({ outer: { z: 1, y: 2 }, id: "x" });
    const y = canonicalize({ id: "x", outer: { y: 2, z: 1 } });
    expect(x).toBe(y);
  });

  it("preserves array order (arrays are not key-sorted)", () => {
    expect(canonicalize([3, 1, 2])).toBe("[3,1,2]");
  });

  it("sorts keys inside array elements", () => {
    const x = canonicalize([{ b: 1, a: 2 }]);
    expect(x).toBe('[{"a":2,"b":1}]');
  });
});

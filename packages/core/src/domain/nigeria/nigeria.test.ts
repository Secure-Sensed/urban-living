import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  NIGERIA_STATES, formatNigerianPhoneLocal, isValidStateLga, lgasOfState, listStates, nationalDigits, normalizeNigerianPhone, stateLabel,
} from "./nigeria.js";

// Official number of LGAs per state (36 states + FCT = 774).
const OFFICIAL: Record<string, number> = {
  Abia: 17, Adamawa: 21, "Akwa Ibom": 31, Anambra: 21, Bauchi: 20, Bayelsa: 8, Benue: 23, Borno: 27, "Cross River": 18, Delta: 25,
  Ebonyi: 13, Edo: 18, Ekiti: 16, Enugu: 17, FCT: 6, Gombe: 11, Imo: 27, Jigawa: 27, Kaduna: 23, Kano: 44, Katsina: 34, Kebbi: 21,
  Kogi: 21, Kwara: 16, Lagos: 20, Nasarawa: 13, Niger: 25, Ogun: 20, Ondo: 18, Osun: 30, Oyo: 33, Plateau: 17, Rivers: 23,
  Sokoto: 23, Taraba: 16, Yobe: 17, Zamfara: 14,
};

describe("states and LGAs", () => {
  it("has exactly the 36 states plus FCT, and 774 LGAs", () => {
    expect(NIGERIA_STATES).toHaveLength(37);
    expect(NIGERIA_STATES.reduce((n, s) => n + s.lgas.length, 0)).toBe(774);
  });

  it("matches the official LGA count for every single state", () => {
    expect(Object.fromEntries(NIGERIA_STATES.map((s) => [s.name, s.lgas.length]))).toEqual(OFFICIAL);
  });

  it("has clean names: no blanks, stray spaces, duplicates or odd characters", () => {
    const names = listStates();
    expect(new Set(names).size).toBe(names.length);
    for (const s of NIGERIA_STATES) {
      expect(new Set(s.lgas).size, `duplicates in ${s.name}`).toBe(s.lgas.length);
      for (const l of s.lgas) {
        expect(l, `${s.name}`).toBe(l.trim());
        expect(l.length).toBeGreaterThan(1);
        expect(l, l).toMatch(/^[A-Za-z0-9 \-'/.()]+$/);
      }
    }
  });

  it("lists states and LGAs alphabetically for the dropdowns", () => {
    const sorted = (a: readonly string[]) => [...a].sort((x, y) => x.toLowerCase().localeCompare(y.toLowerCase()));
    expect(listStates()).toEqual(sorted(listStates()));
    for (const s of NIGERIA_STATES) expect(s.lgas, s.name).toEqual(sorted(s.lgas));
  });

  it("fixes the source dataset's known typo", () => {
    expect(listStates()).toContain("Katsina");
    expect(listStates()).not.toContain("Kastina");
  });

  it("returns only the LGAs of the chosen state", () => {
    expect(lgasOfState("Lagos")).toContain("Ikeja");
    expect(lgasOfState("Lagos")).not.toContain("Zaria");
    expect(lgasOfState("Kaduna")).toContain("Zaria");
    expect(lgasOfState("FCT")).toContain("Abuja Municipal Area Council");
    expect(lgasOfState("Atlantis")).toEqual([]);
    expect(lgasOfState("")).toEqual([]);
  });

  it("validates a state and LGA only as a matching pair", () => {
    expect(isValidStateLga("Kaduna", "Zaria")).toBe(true);
    expect(isValidStateLga("Lagos", "Zaria")).toBe(false);   // real LGA, wrong state
    expect(isValidStateLga("Kaduna", "Atlantis")).toBe(false);
    expect(isValidStateLga("kaduna", "Zaria")).toBe(false);  // exact names only
    expect(isValidStateLga("", "")).toBe(false);
  });

  it("shows FCT in full and other states unchanged", () => {
    expect(stateLabel("FCT")).toBe("Federal Capital Territory (FCT)");
    expect(stateLabel("Kano")).toBe("Kano");
  });
});

describe("Nigerian phone numbers", () => {
  const good: [string, string][] = [
    ["08031234567", "+2348031234567"],
    ["8031234567", "+2348031234567"],
    ["+2348031234567", "+2348031234567"],
    ["2348031234567", "+2348031234567"],
    ["002348031234567", "+2348031234567"],
    ["0803 123 4567", "+2348031234567"],
    ["0803-123-4567", "+2348031234567"],
    ["(0803) 123 4567", "+2348031234567"],
    ["+234 803 123 4567", "+2348031234567"],
    ["+234 (0) 803 123 4567", "+2348031234567"],
    ["+2340803 123 4567", "+2348031234567"],
    ["07012345678", "+2347012345678"],
    ["08121234567", "+2348121234567"],
    ["09012345678", "+2349012345678"],
    ["09112345678", "+2349112345678"],
    ["  08031234567  ", "+2348031234567"],
  ];
  it.each(good)("accepts %s", (input, expected) => expect(normalizeNigerianPhone(input)).toBe(expected));

  const bad = [
    "", "   ", "0", "123", "080312345", "080312345678", "+23480312345", "+2348031234567890",
    "02012345678",            // Lagos landline: not a mobile number
    "06012345678", "05012345678",
    "+441234567890", "+14155552671", "+2331234567890",   // other countries
    "abcdefghijk", "0803123456a", "0803 123 456 7 8", "+234-803-123-45-6",
    "080312345!7", "<script>", "0803\n1234567x",
  ];
  it.each(bad)("rejects %j", (input) => expect(normalizeNigerianPhone(input)).toBeNull());

  it("never throws on odd input", () => {
    for (const x of [null, undefined, 12345, {}, [], NaN] as unknown[]) expect(() => normalizeNigerianPhone(x as string)).not.toThrow();
  });

  it("is idempotent: a normalised number normalises to itself", () => {
    const once = normalizeNigerianPhone("0803 123 4567")!;
    expect(normalizeNigerianPhone(once)).toBe(once);
  });

  it("extracts national digits for the input box", () => {
    expect(nationalDigits("+2348031234567")).toBe("8031234567");
    expect(nationalDigits("08031234567")).toBe("8031234567");
    expect(nationalDigits("0803 123")).toBe("803123");
  });

  it("formats for display", () => {
    expect(formatNigerianPhoneLocal("+2348031234567")).toBe("0803 123 4567");
    expect(formatNigerianPhoneLocal("not a number")).toBe("not a number");
  });
});

describe("edge function copy", () => {
  it("supabase/functions/_shared/nigeria.ts is byte-for-byte identical, so server and app can never disagree", () => {
    const here = new URL("./nigeria.ts", import.meta.url);
    const shared = new URL("../../../../../supabase/functions/_shared/nigeria.ts", import.meta.url);
    expect(readFileSync(shared, "utf8")).toBe(readFileSync(here, "utf8"));
  });
});

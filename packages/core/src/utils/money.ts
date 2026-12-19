// NGN amounts are stored in Postgres as NUMERIC(...) (exact, no float risk).
// On the JS side we still do arithmetic in integer kobo -- multiplying two
// JS floats (e.g. net_weight_kg * reference_price) is where precision bugs
// actually creep in, so every calculation should go through kobo integers
// and only format to naira for display.

export function nairaToKobo(naira: number): number {
  return Math.round(naira * 100);
}

export function koboToNaira(kobo: number): number {
  return kobo / 100;
}

export function formatNaira(naira: number): string {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 2,
  }).format(naira);
}

export function addKobo(...amountsInKobo: number[]): number {
  return amountsInKobo.reduce((sum, k) => sum + Math.round(k), 0);
}

export function multiplyKobo(kobo: number, factor: number): number {
  return Math.round(kobo * factor);
}

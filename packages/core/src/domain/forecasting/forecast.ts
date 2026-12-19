// Phase 6 -- Predictive supply engine. A transparent statistical baseline:
// intent volume weighted by each farmer's historical fulfilment rate,
// commodity seasonality, and decay by distance to harvest date; confidence
// from sample size and historical variance. Explicitly NO LLM call and NO
// trained model -- this is the whole function body, so a real model can
// replace it later without touching callers (the merchant dashboard and
// admin analytics only ever see ForecastResult, not this module).
//
// Mirrors generate_forecast_snapshots() (supabase/migrations/0026) exactly
// -- that SQL function does the real, scheduled/admin-triggered writes to
// forecast_snapshots; this pure version exists so the weighting/decay/
// confidence math is unit-testable without a database, same split as
// packages/core's escrow module.

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

/** One pre-aggregated row from the `forecast_inputs` view (commodity x state x month). */
export interface ForecastInputRow {
  commodityId: string;
  state: string | null;
  /** First day of the aggregation month, e.g. "2026-09-01". */
  windowStart: string;
  intentCount: number;
  intentTonnage: number;
  /** 0..1, null if no farmer in the group has any resolved deposit history yet. */
  avgFarmerFulfilmentRate: number | null;
  /** Population stddev of per-farmer fulfilment rate within the group, 0 if undefined. */
  fulfilmentRateStddev: number;
}

export interface ForecastResult {
  commodityId: string;
  state: string | null;
  windowStart: string;
  windowEnd: string;
  expectedTonnage: number;
  /** 0..1 */
  confidence: number;
  inputs: {
    intentCount: number;
    intentTonnage: number;
    avgFarmerFulfilmentRate: number;
    fulfilmentRateStddev: number;
    seasonalityFactor: number;
    distanceDecay: number;
  };
}

/** No farmer fulfilment history at all: assume neither reliable nor unreliable. */
const NEUTRAL_FULFILMENT_PRIOR = 0.5;

/** Intents needed in a group before sample-size stops limiting confidence. */
const FULL_CONFIDENCE_SAMPLE_SIZE = 20;

/**
 * Commodity seasonality. This build has no historical seasonal price/volume
 * data in the schema (that would need multiple years of deposits per
 * commodity x month), so it's a flat, explicit no-op today -- documented as
 * a simplification, not hidden behind a plausible-looking curve. Swapping in
 * a real seasonality curve later only touches this one function.
 */
export function seasonalityFactor(_commodityId: string, _windowStart: Date): number {
  return 1;
}

/**
 * Forecasts further from "now" are less certain. Simple, transparent
 * exponential decay -- roughly halves every 6 months out. `asOf` defaults to
 * the current time but is a parameter so this stays a pure function.
 */
export function distanceDecay(windowStart: Date, asOf: Date): number {
  const monthsOut = Math.max(
    0,
    (windowStart.getUTCFullYear() - asOf.getUTCFullYear()) * 12 + (windowStart.getUTCMonth() - asOf.getUTCMonth()),
  );
  return Math.pow(0.5, monthsOut / 6);
}

function endOfMonth(windowStart: string): string {
  const d = new Date(`${windowStart}T00:00:00Z`);
  const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  return end.toISOString().slice(0, 10);
}

/**
 * The forecast for one (commodity, state, month) group. Every number in the
 * output is traceable to a field in `inputs` -- that's the "confidence score
 * and the inputs that produced it" the spec asks for.
 */
export function forecast(row: ForecastInputRow, asOf: Date = new Date()): ForecastResult {
  const fulfilment = row.avgFarmerFulfilmentRate ?? NEUTRAL_FULFILMENT_PRIOR;
  const windowStartDate = new Date(`${row.windowStart}T00:00:00Z`);
  const seasonality = seasonalityFactor(row.commodityId, windowStartDate);
  const decay = distanceDecay(windowStartDate, asOf);

  const expectedTonnage = round2(row.intentTonnage * fulfilment * seasonality * decay);

  // Sample-size term saturates at 1 once a group has enough intents to trust.
  const sampleTerm = Math.min(1, row.intentCount / FULL_CONFIDENCE_SAMPLE_SIZE);
  // Variance term: a group where farmers' fulfilment rates disagree wildly
  // (high stddev) is less predictable than one where they're consistent.
  // stddev is naturally bounded in [0, 0.5] for a 0..1 rate, so x2 keeps the
  // penalty in a sane range without a magic normalisation constant.
  const varianceTerm = Math.max(0, 1 - row.fulfilmentRateStddev * 2);
  const confidence = round4(Math.max(0, Math.min(1, sampleTerm * varianceTerm)));

  return {
    commodityId: row.commodityId,
    state: row.state,
    windowStart: row.windowStart,
    windowEnd: endOfMonth(row.windowStart),
    expectedTonnage,
    confidence,
    inputs: {
      intentCount: row.intentCount,
      intentTonnage: row.intentTonnage,
      avgFarmerFulfilmentRate: fulfilment,
      fulfilmentRateStddev: row.fulfilmentRateStddev,
      seasonalityFactor: seasonality,
      distanceDecay: decay,
    },
  };
}

/** Convenience: forecast every row in a `forecast_inputs` query result. */
export function forecastAll(rows: ForecastInputRow[], asOf: Date = new Date()): ForecastResult[] {
  return rows.map((row) => forecast(row, asOf));
}

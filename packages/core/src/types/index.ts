// Hand-authored domain types mirroring the Phase 1 schema (supabase/migrations).
// TODO(Phase 1 follow-up): once `supabase start` has run locally, regenerate
// packages/core/src/supabase/types.ts with
//   pnpm exec supabase gen types typescript --local > packages/core/src/supabase/types.ts
// and have these domain types re-derive from `Database["public"]["Tables"][...]["Row"]`
// instead of being maintained by hand.

export type UserRole = "farmer" | "agent" | "operator" | "merchant" | "financier" | "admin" | "aggregator" | "logistics";
export type KycStatus = "pending" | "verified" | "rejected";
export type OrganisationType = "merchant" | "financier" | "cooperative";
export type DepositStatus =
  | "submitted"
  | "matched"
  | "in_transit"
  | "arrived"
  | "graded"
  | "signed"
  | "receipt_issued"
  | "disbursed"
  | "rejected";
export type ReceiptStatus = "active" | "allocated" | "redeemed" | "cancelled";
export type InvoiceStatus =
  | "draft"
  | "issued"
  | "financing_requested"
  | "financed"
  | "settled"
  | "overdue"
  | "disputed";
export type ProductType = "ewr_advance" | "invoice_factoring";

export interface Profile {
  id: string;
  full_name: string | null;
  phone: string | null;
  role: UserRole;
  state: string | null;
  lga: string | null;
  cooperative_name: string | null;
  kyc_status: KycStatus;
  assigned_warehouse_id: string | null;
  agent_id: string | null;
  organisation_id: string | null;
  signing_public_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface Organisation {
  id: string;
  name: string;
  type: OrganisationType;
  rc_number: string | null;
  contact: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface Territory {
  id: string;
  name: string;
  states: string[];
  lgas: string[];
  supervisor_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Agent {
  id: string;
  profile_id: string;
  territory_id: string | null;
  commission_rate: number;
  farmers_onboarded: number;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface Warehouse {
  id: string;
  name: string;
  operator_name: string | null;
  sec_accreditation_id: string;
  accreditation_expiry: string;
  state: string;
  lga: string;
  lat: number;
  lng: number;
  capacity_mt: number;
  used_capacity_mt: number;
  commodities: string[];
  status: string;
  created_at: string;
  updated_at: string;
}

export interface Commodity {
  id: string;
  name: string;
  unit: string;
  max_moisture_pct: number | null;
  grade_bands: unknown;
  reference_price_ngn_per_kg: number;
  created_at: string;
  updated_at: string;
}

export interface Deposit {
  id: string;
  farmer_id: string;
  agent_id: string | null;
  commodity_id: string;
  estimated_qty: number;
  unit: string;
  harvest_date: string | null;
  matched_warehouse_id: string | null;
  status: DepositStatus;
  lat: number | null;
  lng: number | null;
  created_at: string;
  updated_at: string;
}

export interface IntakeRecord {
  id: string;
  deposit_id: string;
  operator_id: string;
  actual_weight_kg: number;
  moisture_pct: number;
  grade: string;
  notes: string | null;
  photos: string[];
  inspected_at: string;
  signature: string | null;
  signing_key_id: string | null;
  payload_hash: string | null;
  created_at: string;
  updated_at: string;
}

export interface WarehouseReceipt {
  id: string;
  receipt_number: string;
  deposit_id: string;
  farmer_id: string;
  warehouse_id: string;
  commodity_id: string;
  net_weight_kg: number;
  grade: string;
  moisture_pct: number;
  issued_at: string | null;
  issued_by: string | null;
  status: ReceiptStatus;
  verification_hash: string | null;
  qr_payload: string | null;
  created_at: string;
  updated_at: string;
}

export interface OfftakeOrder {
  id: string;
  organisation_id: string;
  commodity_id: string;
  target_tonnage: number;
  grade_required: string | null;
  window_start: string | null;
  window_end: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface Allocation {
  id: string;
  offtake_order_id: string;
  receipt_id: string;
  tonnage: number;
  allocated_at: string;
  created_at: string;
}

export interface Invoice {
  id: string;
  supplier_id: string;
  buyer_organisation_id: string;
  offtake_order_id: string | null;
  amount_ngn: number;
  issue_date: string;
  due_date: string;
  status: InvoiceStatus;
  document_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface FinancingRequest {
  id: string;
  invoice_id: string;
  requested_by: string;
  financier_organisation_id: string | null;
  requested_amount: number;
  discount_rate: number | null;
  term_days: number | null;
  status: string;
  decided_at: string | null;
  decided_by: string | null;
  decline_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface LiquidityPool {
  id: string;
  name: string;
  funder_organisation_id: string;
  total_ngn: number;
  available_ngn: number;
  product_types: ProductType[];
  advance_rate: number | null;
  commodities: string[];
  status: string;
  created_at: string;
  updated_at: string;
}

export interface WalletTransaction {
  id: string;
  beneficiary_id: string | null;
  beneficiary_organisation_id: string | null;
  product_type: ProductType;
  deposit_id: string | null;
  receipt_id: string | null;
  invoice_id: string | null;
  pool_id: string | null;
  type: "advance" | "settlement" | "reversal" | "commission";
  amount_ngn: number;
  status: string;
  provider_ref: string | null;
  created_at: string;
}

export interface ForecastSnapshot {
  id: string;
  commodity_id: string;
  state: string | null;
  window_start: string;
  window_end: string;
  expected_tonnage: number;
  confidence: number;
  inputs: unknown;
  generated_at: string;
}

export interface LedgerEntry {
  id: number;
  actor_id: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  payload: unknown;
  payload_hash: string;
  prev_hash: string | null;
  chain_hash: string;
  created_at: string;
}

export interface DemoRequest {
  id: string;
  name: string;
  organisation: string | null;
  email: string;
  phone: string | null;
  interest: string | null;
  message: string | null;
  created_at: string;
}

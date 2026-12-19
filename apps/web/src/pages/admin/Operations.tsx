import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import type { Warehouse } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import { AdminNav } from "../../components/AdminNav.js";
import { SkeletonRows } from "../../components/motion.js";
import Queue from "../operator/Queue.js";

function WarehousePicker({
  warehouses,
  warehouseId,
  onChange,
}: {
  warehouses: Warehouse[] | null;
  warehouseId: string | undefined;
  onChange: (id: string) => void;
}) {
  return (
    <div className="mb-6 max-w-xs">
      <select
        value={warehouseId ?? ""}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm"
      >
        <option value="">Select a warehouse…</option>
        {warehouses?.map((w) => (
          <option key={w.id} value={w.id}>{w.name} ({w.state})</option>
        ))}
      </select>
    </div>
  );
}

// Read-only admin view onto the operator console: pick a warehouse, see its
// queue (Queue is safe to reuse as-is -- it already filters explicitly by
// warehouseId, no implicit RLS-session-identity scoping). Deliberately does
// NOT reuse DepositDetail's grading/sign flow: signing requires the real
// operator's private key (stored only in their own browser via IndexedDB),
// and its "needs enrollment" fallback would let admin overwrite that
// operator's signing_public_key with a key admin generated instead -- a
// real signing-identity hijack, not a UI gap. See AdminDepositView for the
// safe read-only equivalent.
export default function Operations() {
  const { warehouseId } = useParams();
  const navigate = useNavigate();
  const [warehouses, setWarehouses] = useState<Warehouse[] | null>(null);

  useEffect(() => {
    supabase
      .from("warehouses")
      .select("*")
      .order("name")
      .then(({ data }) => setWarehouses((data as Warehouse[]) ?? []));
  }, []);

  function goTo(id: string) {
    navigate(id ? `/admin/operations/${id}` : "/admin/operations");
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="p-6">
        <AdminNav />
        {!warehouseId && <h1 className="mb-6 text-xl font-semibold">Operations (read-only oversight)</h1>}
        <WarehousePicker warehouses={warehouses} warehouseId={warehouseId} onChange={goTo} />
        {warehouses === null && <SkeletonRows rows={3} className="max-w-2xl" />}
        {warehouses !== null && !warehouseId && (
          <p className="text-slate-500">Pick a warehouse to see its intake queue.</p>
        )}
      </div>
      {/* Queue renders its own <main>; only mounted once a warehouse is picked. */}
      {warehouseId && <Queue warehouseId={warehouseId} basePath="/admin/operations/deposits" />}
    </div>
  );
}

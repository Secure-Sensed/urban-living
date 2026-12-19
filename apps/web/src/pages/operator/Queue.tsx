import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import type { DepositStatus } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import { AnimatePresence, SkeletonRows, SkeletonToContent, useMotionPrefs } from "../../components/motion.js";

interface QueueRow {
  id: string;
  status: DepositStatus;
  estimated_qty: number;
  unit: string;
  created_at: string;
  commodities: { name: string } | null;
  farmer: { full_name: string | null } | null;
}

const ACTIVE_STATUSES: DepositStatus[] = ["matched", "in_transit", "arrived", "graded", "signed"];

const STATUS_LABEL: Record<string, string> = {
  matched: "Matched",
  in_transit: "In transit",
  arrived: "Arrived",
  graded: "Graded",
  signed: "Signed",
};

export default function Queue({ warehouseId, basePath = "/operator/deposits" }: { warehouseId: string; basePath?: string }) {
  const [rows, setRows] = useState<QueueRow[] | null>(null);
  const { reduced } = useMotionPrefs();

  async function load() {
    const { data } = await supabase
      .from("deposits")
      .select("id, status, estimated_qty, unit, created_at, commodities:commodity_id(name), farmer:profiles!deposits_farmer_id_fkey(full_name)")
      .eq("matched_warehouse_id", warehouseId)
      .in("status", ACTIVE_STATUSES)
      .order("created_at", { ascending: false });
    setRows((data as unknown as QueueRow[]) ?? []);
  }

  useEffect(() => {
    load();

    // Realtime: an operator's incoming queue should update live as deposits
    // are matched to this warehouse or move through intake/grading, without
    // a manual refresh.
    const channel = supabase
      .channel(`deposits-queue-${warehouseId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "deposits", filter: `matched_warehouse_id=eq.${warehouseId}` },
        () => load(),
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warehouseId]);

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <h1 className="mb-4 text-xl font-semibold">Incoming queue</h1>
      <SkeletonToContent loading={rows === null} skeleton={<SkeletonRows rows={5} className="max-w-3xl" />}>
        {rows && rows.length === 0 ? (
          <p className="text-slate-400">No deposits waiting on this warehouse right now.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2">Farmer</th>
                <th className="py-2">Commodity</th>
                <th className="py-2">Est. qty</th>
                <th className="py-2">Status</th>
                <th className="py-2"></th>
              </tr>
            </thead>
            <tbody>
              <AnimatePresence initial={false}>
                {(rows ?? []).map((r) => (
                  <motion.tr
                    key={r.id}
                    layout={!reduced}
                    initial={reduced ? false : { opacity: 0, backgroundColor: "rgba(15,92,58,0.15)" }}
                    animate={{ opacity: 1, backgroundColor: "rgba(15,92,58,0)" }}
                    exit={reduced ? undefined : { opacity: 0 }}
                    transition={{ duration: reduced ? 0 : 0.4 }}
                    className="border-b border-slate-900"
                  >
                    <td className="py-2">{r.farmer?.full_name ?? "—"}</td>
                    <td className="py-2">{r.commodities?.name ?? "—"}</td>
                    <td className="py-2">{r.estimated_qty} {r.unit}</td>
                    <td className="py-2">{STATUS_LABEL[r.status] ?? r.status}</td>
                    <td className="py-2">
                      <Link to={`${basePath}/${r.id}`} className="text-amber-400 hover:underline">
                        Open
                      </Link>
                    </td>
                  </motion.tr>
                ))}
              </AnimatePresence>
            </tbody>
          </table>
        )}
      </SkeletonToContent>
    </main>
  );
}

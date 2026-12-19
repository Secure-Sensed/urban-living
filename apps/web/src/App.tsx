import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import type { UserRole } from "@urban-living/core";
import { useAuth } from "./lib/useAuth.js";
import { supabase } from "./lib/supabase.js";
import { RouteLoading } from "./components/motion.js";
import MobileOnly from "./components/MobileOnly.js";
import Login from "./pages/Login.js";
import NotificationBell from "./components/NotificationBell.js";

// Code-split per route: each dashboard is its own chunk, so a farmer-facing
// bundle concern doesn't apply here (this app has no farmer role), but an
// operator loading the console shouldn't pay for the financier screens'
// weight, and vice versa -- keeps the poor-connectivity-first initial
// bundle small regardless of which role logs in.
const Queue = lazy(() => import("./pages/operator/Queue.js"));
const DepositDetail = lazy(() => import("./pages/operator/DepositDetail.js"));
const LedgerExplorer = lazy(() => import("./pages/admin/LedgerExplorer.js"));
const Territories = lazy(() => import("./pages/admin/Territories.js"));
const Agents = lazy(() => import("./pages/admin/Agents.js"));
const AdminAnalytics = lazy(() => import("./pages/admin/Analytics.js"));
const AdminOperations = lazy(() => import("./pages/admin/Operations.js"));
const AdminDepositView = lazy(() => import("./pages/admin/AdminDepositView.js"));
const AdminMerchants = lazy(() => import("./pages/admin/Merchants.js"));
const AdminFinanciers = lazy(() => import("./pages/admin/Financiers.js"));
const AdminFarmers = lazy(() => import("./pages/admin/Farmers.js"));
const AdminApprovals = lazy(() => import("./pages/admin/Approvals.js"));
const AdminOverview = lazy(() => import("./pages/admin/Overview.js"));
const AdminUsers = lazy(() => import("./pages/admin/Users.js"));
const AdminVerification = lazy(() => import("./pages/admin/Verification.js"));
const OfftakeOrders = lazy(() => import("./pages/merchant/OfftakeOrders.js"));
const Allocations = lazy(() => import("./pages/merchant/Allocations.js"));
const Invoices = lazy(() => import("./pages/merchant/Invoices.js"));
const Forecast = lazy(() => import("./pages/merchant/Forecast.js"));
const FinancingQueue = lazy(() => import("./pages/financier/FinancingQueue.js"));
const Portfolio = lazy(() => import("./pages/financier/Portfolio.js"));
const FundPool = lazy(() => import("./pages/financier/FundPool.js"));
const BankDetails = lazy(() => import("./pages/BankDetails.js"));

function Loading() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-400">
      Loading…
    </main>
  );
}

function Console() {
  const { loading, userId, profile } = useAuth();

  if (loading) return <Loading />;

  if (!userId || !profile) {
    return (
      <Suspense fallback={<RouteLoading />}>
        <Routes>
          <Route path="*" element={<Login />} />
        </Routes>
      </Suspense>
    );
  }

  if (profile.role === "operator") {
    if (!profile.assigned_warehouse_id) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 text-center text-slate-100">
          <p>Your account isn't assigned to a warehouse yet — contact an admin to be assigned before you can see a queue.</p>
        </main>
      );
    }
    return (
      <Suspense fallback={<RouteLoading />}>
        <Routes>
          <Route path="/operator" element={<Queue warehouseId={profile.assigned_warehouse_id} />} />
          <Route path="/operator/deposits/:id" element={<DepositDetail operatorId={userId} />} />
          <Route path="*" element={<Navigate to="/operator" replace />} />
        </Routes>
      </Suspense>
    );
  }

  if (profile.role === "admin") {
    return (
      <Suspense fallback={<RouteLoading />}>
        <Routes>
          <Route path="/admin/overview" element={<AdminOverview />} />
          <Route path="/admin/users" element={<AdminUsers />} />
          <Route path="/admin/verification" element={<AdminVerification />} />
          <Route path="/admin/ledger" element={<LedgerExplorer />} />
          <Route path="/admin/territories" element={<Territories />} />
          <Route path="/admin/agents" element={<Agents />} />
          <Route path="/admin/analytics" element={<AdminAnalytics />} />
          <Route path="/admin/operations" element={<AdminOperations />} />
          <Route path="/admin/operations/:warehouseId" element={<AdminOperations />} />
          <Route path="/admin/operations/deposits/:id" element={<AdminDepositView />} />
          <Route path="/admin/merchants" element={<AdminMerchants />} />
          <Route path="/admin/merchants/:orgId" element={<AdminMerchants />} />
          <Route path="/admin/financiers" element={<AdminFinanciers />} />
          <Route path="/admin/financiers/:orgId" element={<AdminFinanciers />} />
          <Route path="/admin/approvals" element={<AdminApprovals />} />
          <Route path="/admin/farmers" element={<AdminFarmers />} />
          <Route path="/admin/farmers/:farmerId" element={<AdminFarmers />} />
          <Route path="*" element={<Navigate to="/admin/overview" replace />} />
        </Routes>
      </Suspense>
    );
  }

  if (profile.role === "merchant" || profile.role === "financier") {
    if (!profile.organisation_id) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 text-center text-slate-100">
          <p>Your account isn't linked to an organisation yet — contact an admin before you can use the console.</p>
        </main>
      );
    }
    if (profile.role === "merchant") {
      return (
        <Suspense fallback={<RouteLoading />}>
          <Routes>
            <Route path="/merchant/orders" element={<OfftakeOrders userId={userId} />} />
            <Route path="/merchant/allocations" element={<Allocations userId={userId} />} />
            <Route path="/merchant/invoices" element={<Invoices userId={userId} organisationId={profile.organisation_id} />} />
            <Route path="/merchant/forecast" element={<Forecast />} />
            <Route path="/merchant/bank" element={<BankDetails organisationId={profile.organisation_id} backTo="/merchant/orders" />} />
            <Route path="*" element={<Navigate to="/merchant/orders" replace />} />
          </Routes>
        </Suspense>
      );
    }
    return (
      <Suspense fallback={<RouteLoading />}>
        <Routes>
          <Route path="/financier/queue" element={<FinancingQueue userId={userId} organisationId={profile.organisation_id} />} />
          <Route path="/financier/portfolio" element={<Portfolio organisationId={profile.organisation_id} />} />
          <Route path="/financier/pools" element={<FundPool userId={userId} organisationId={profile.organisation_id} />} />
          <Route path="/financier/bank" element={<BankDetails organisationId={profile.organisation_id} backTo="/financier/queue" />} />
          <Route path="*" element={<Navigate to="/financier/queue" replace />} />
        </Routes>
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<RouteLoading />}>
      <Routes>
        <Route path="*" element={<MobileOnly role={profile.role} />} />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <>
      <Console />
      <NotificationBell />
    </>
  );
}

import { useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./lib/useAuth.js";
import { supabase } from "./lib/supabase.js";
import { registerSyncTriggers } from "./offline/sync.js";
import { useLiveQuery } from "./offline/useLiveQuery.js";
import { outboxDb } from "./offline/db.js";
import Login from "./pages/Login.js";
import Signup from "./pages/Signup.js";
import Home from "./pages/Home.js";
import NewDeposit from "./pages/NewDeposit.js";
import MatchResult from "./pages/MatchResult.js";
import DepositTracker from "./pages/DepositTracker.js";
import Receipts from "./pages/Receipts.js";
import BankDetails from "./pages/BankDetails.js";
import TerritoryDashboard from "./pages/agent/TerritoryDashboard.js";
import OnboardFarmer from "./pages/agent/OnboardFarmer.js";
import MyFarmers from "./pages/agent/MyFarmers.js";
import CaptureIntent from "./pages/agent/CaptureIntent.js";
import SyncQueue from "./pages/agent/SyncQueue.js";
import Notifications from "./pages/Notifications.js";
import AccountStatus from "./pages/AccountStatus.js";
import BottomNav from "./components/BottomNav.js";
import Tour from "./components/Tour.js";
import Profile from "./pages/Profile.js";
import CarrierHome from "./pages/carrier/CarrierHome.js";
import JobDetail from "./pages/carrier/JobDetail.js";
import BookCarrier from "./pages/BookCarrier.js";
import ShipmentTracker from "./pages/ShipmentTracker.js";
import { useNotifications } from "./lib/useNotifications.js";
import CommissionLedger from "./pages/agent/CommissionLedger.js";

function OnlineBadge() {
  const [online, setOnline] = useState(navigator.onLine);
  const pendingCount = useLiveQuery(() => outboxDb.outbox.where("status").anyOf("pending", "syncing", "failed").count(), [], 0);
  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);
  if (online && pendingCount === 0) return null;
  return (
    <div style={{ background: online ? "var(--tint)" : "var(--c-fff1e0, #fff1e0)", color: online ? "var(--accent)" : "var(--c-9a3412, #9a3412)", textAlign: "center", padding: "6px 0", fontSize: "0.85rem" }}>
      {online
        ? `Syncing ${pendingCount} queued record${pendingCount === 1 ? "" : "s"}…`
        : "Offline — captures are queued locally and will sync automatically once you're back online."}
    </div>
  );
}

export default function App() {
  const { loading, userId, profile } = useAuth();
  const notifications = useNotifications(userId);

  useEffect(() => {
    if (!userId) return;
    return registerSyncTriggers(supabase);
  }, [userId]);

  if (loading) {
    return <main className="page" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}><p className="muted">Loading…</p></main>;
  }

  if (!userId || !profile) {
    return (
      <>
        <OnlineBadge />
        <Routes>
          <Route path="/signup" element={<Signup />} />
          <Route path="*" element={<Login />} />
        </Routes>
      </>
    );
  }

  if (profile.role === "agent") {
    return (
      <>
        <OnlineBadge />
        <Routes>
          <Route path="/notifications" element={<Notifications role="agent" state={notifications} />} />
          <Route path="/profile" element={<Profile profile={profile} />} />
          <Route path="/agent" element={<TerritoryDashboard agentUserId={userId} />} />
          <Route path="/agent/onboard" element={<OnboardFarmer agentUserId={userId} />} />
          <Route path="/agent/farmers" element={<MyFarmers agentUserId={userId} />} />
          <Route path="/agent/farmers/:farmerId/intent" element={<CaptureIntent agentUserId={userId} />} />
          <Route path="/agent/sync" element={<SyncQueue />} />
          <Route path="/agent/commission" element={<CommissionLedger agentUserId={userId} />} />
          <Route path="*" element={<Navigate to="/agent" replace />} />
        </Routes>
        <BottomNav role={profile.role} unread={notifications.unread} />
        <Tour userId={userId} role={profile.role} />
      </>
    );
  }

  if (profile.role === "logistics" && profile.kyc_status === "verified") {
    return (
      <>
        <OnlineBadge />
        <Routes>
          <Route path="/notifications" element={<Notifications role="logistics" state={notifications} />} />
          <Route path="/profile" element={<Profile profile={profile} />} />
          <Route path="/jobs/:id" element={<JobDetail userId={userId} />} />
          <Route path="/" element={<CarrierHome profile={profile} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <BottomNav role="carrier" unread={notifications.unread} />
        <Tour userId={userId} role="logistics" />
      </>
    );
  }

  if (profile.role === "aggregator" || profile.role === "logistics") {
    return (
      <>
        <OnlineBadge />
        <Routes>
          <Route path="/notifications" element={<Notifications role={profile.role} state={notifications} />} />
          <Route path="/profile" element={<Profile profile={profile} />} />
          <Route path="*" element={<AccountStatus profile={profile} />} />
        </Routes>
        <BottomNav role={profile.role} unread={notifications.unread} />
        <Tour userId={userId} role={profile.role} />
      </>
    );
  }

  if (profile.role !== "farmer") {
    return (
      <main className="page" style={{ display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
        <p>This app is for farmers, field agents, aggregators and logistics providers. The {profile.role} console is on the web app.</p>
      </main>
    );
  }

  return (
    <>
      <OnlineBadge />
      <Routes>
        <Route path="/notifications" element={<Notifications role="farmer" state={notifications} />} />
        <Route path="/profile" element={<Profile profile={profile} />} />
        <Route path="/" element={<Home farmerId={userId} name={profile.full_name} />} />
        <Route path="/deposits/new" element={<NewDeposit farmerId={userId} />} />
        <Route path="/deposits/:id/match" element={<MatchResult />} />
        <Route path="/deposits/:id/carrier" element={<BookCarrier />} />
        <Route path="/shipments/:id" element={<ShipmentTracker />} />
        <Route path="/deposits/:id" element={<DepositTracker />} />
        <Route path="/receipts" element={<Receipts farmerId={userId} />} />
        <Route path="/bank" element={<BankDetails farmerId={userId} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <BottomNav role={profile.role} unread={notifications.unread} />
      <Tour userId={userId} role={profile.role} />
    </>
  );
}

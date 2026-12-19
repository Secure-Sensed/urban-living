import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import ListingForm from "../../components/ListingForm.js";

export default function CaptureIntent({ agentUserId }: { agentUserId: string }) {
  const { farmerId } = useParams<{ farmerId: string }>();
  const navigate = useNavigate();
  const [done, setDone] = useState<boolean | null>(null);

  if (!farmerId) return null;
  if (done !== null) {
    return (
      <main className="page">
        <h1 style={{ marginBottom: 12 }}>{done ? "Listing saved" : "Listing queued"}</h1>
        <p className="muted">{done ? "It has been sent." : navigator.onLine ? "Syncing now." : "You're offline. It sends by itself when you are back online."}</p>
        <button className="btn" style={{ marginTop: 20 }} onClick={() => navigate("/agent/sync")}>View sync queue</button>
        <button className="btn btn-ghost" style={{ marginTop: 10 }} onClick={() => navigate("/agent/farmers")}>Back to my farmers</button>
      </main>
    );
  }
  return (
    <main className="page">
      <h1 style={{ marginBottom: 6 }}>List produce for this farmer</h1>
      <p className="muted" style={{ marginTop: 0 }}>Ask the farmer each question. Take the photo of their produce.</p>
      <ListingForm actorId={agentUserId} farmerId={farmerId} onDone={(_id, synced) => setDone(synced)} />
    </main>
  );
}

import { useNavigate } from "react-router-dom";
import ListingForm from "../components/ListingForm.js";

export default function NewDeposit({ farmerId }: { farmerId: string }) {
  const navigate = useNavigate();
  return (
    <main className="page">
      <h1 style={{ marginBottom: 6 }}>List my produce</h1>
      <p className="muted" style={{ marginTop: 0 }}>Three short steps. Works without data: it saves on your phone and sends when you are online.</p>
      <ListingForm
        actorId={farmerId}
        farmerId={farmerId}
        onDone={(id, synced) => navigate(synced ? `/deposits/${id}/match` : "/")}
      />
    </main>
  );
}

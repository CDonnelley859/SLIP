import { useState } from "react";
import { useSearchParams, useNavigate, Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/firebase";
import { doc, setDoc } from "firebase/firestore";
import { toast } from "sonner";

import { uniqueJoinCode } from "@/lib/codes";
import { PageHead } from "@/components/race/PageHead";

const NewScrum = () => {
  const { userId, handle } = useAuth();
  const [params] = useSearchParams();
  const cardId = params.get("card");
  const [name, setName] = useState("");
  const [playerName, setPlayerName] = useState(handle);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  if (!cardId) return <Navigate to="/" replace />;

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const joinCode = await uniqueJoinCode("scrums", 4);
      const scrumId = crypto.randomUUID();

      await setDoc(doc(db, "scrums", scrumId), {
        cardId,
        hostId: userId,
        name: name.trim(),
        joinCode,
      });

      await setDoc(doc(db, "scrumMembers", `${scrumId}_${userId}`), {
        scrumId, userId, handle: playerName.trim() || handle,
      });

      toast.success(`Group code: ${joinCode}`);
      navigate(`/scrum/${scrumId}/lobby`);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="turf">
      <PageHead title="New group" back="Paddock" to="/" />
      <main className="page">
        <form onSubmit={create} className="board drop-in" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 18 }}>
          <label>
            <span className="label-sm">Group name</span>
            <input autoFocus required value={name} onChange={e => setName(e.target.value)} placeholder="The Saturday crew" maxLength={40} className="field" />
          </label>
          <label>
            <span className="label-sm">Your name in this group</span>
            <input required value={playerName} onChange={e => setPlayerName(e.target.value)} maxLength={30} className="field" />
          </label>
          <button type="submit" disabled={busy || !name.trim() || !playerName.trim()} className="btn-retro btn-hot">{busy ? "Creating…" : "Create group"}</button>
          <p style={{ fontSize: 14 }}>You'll get a join code to share.</p>
        </form>
      </main>
    </div>
  );
};

export default NewScrum;

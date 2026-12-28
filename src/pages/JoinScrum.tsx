import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/firebase";
import { collection, query, where, getDocs, doc, setDoc } from "firebase/firestore";
import { toast } from "sonner";
import { PageHead } from "@/components/race/PageHead";
import { CodeInput } from "@/components/race/CodeInput";

const JoinScrum = () => {
  const { userId, handle } = useAuth();
  const [params] = useSearchParams();
  const [code, setCode] = useState(params.get("code") ?? "");
  const [playerName, setPlayerName] = useState(handle);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const snap = await getDocs(
        query(collection(db, "scrums"), where("joinCode", "==", code.toUpperCase().trim()))
      );
      if (snap.empty) throw new Error("Code not found");
      const scrumId = snap.docs[0].id;
      await setDoc(doc(db, "scrumMembers", `${scrumId}_${userId}`), {
        scrumId, userId, handle: playerName.trim() || handle,
      });
      navigate(`/scrum/${scrumId}/lobby`);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="turf">
      <PageHead title="Join group" back="Paddock" to="/" />
      <main className="page">
        <form onSubmit={join} className="board drop-in" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 18 }}>
          <CodeInput value={code} onChange={setCode} length={4} />
          <label>
            <span className="label-sm">Your name in this group</span>
            <input required value={playerName} onChange={e => setPlayerName(e.target.value)} maxLength={30} className="field" />
          </label>
          <button type="submit" disabled={busy || code.length < 4 || !playerName.trim()} className="btn-retro btn-hot">{busy ? "Joining…" : "Join group"}</button>
        </form>
      </main>
    </div>
  );
};

export default JoinScrum;

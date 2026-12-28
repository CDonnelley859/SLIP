import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { HandlePrompt } from "@/components/HandlePrompt";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/firebase";
import { collection, query, where, getDocs, setDoc, doc } from "firebase/firestore";
import { Empty, Loading } from "@/components/race/Bits";

const JoinViaLink = () => {
  const { code } = useParams<{ code: string }>();
  const { userId, handle } = useAuth();
  const navigate = useNavigate();
  const [status, setStatus] = useState("Joining…");

  useEffect(() => {
    if (!code || !userId || !handle) return;
    (async () => {
      try {
        const snap = await getDocs(
          query(collection(db, "scrums"), where("joinCode", "==", code.toUpperCase()))
        );
        if (snap.empty) { setStatus("Code not found."); return; }
        const scrumId = snap.docs[0].id;
        await setDoc(doc(db, "scrumMembers", `${scrumId}_${userId}`), {
          scrumId, userId, handle,
        });
        navigate(`/scrum/${scrumId}/lobby`);
      } catch {
        setStatus("Something went wrong. Try entering the code manually.");
      }
    })();
  }, [code, userId, handle]);

  if (!handle) return <HandlePrompt />;

  if (status === "Joining…") return <Loading label="Joining" />;

  return (
    <div className="turf page-centre">
      <Empty title="Couldn't join" pose="lost">{status}</Empty>
      <button onClick={() => navigate("/")} className="btn-retro btn-paper" style={{ width: "auto" }}>Back to paddock</button>
    </div>
  );
};

export default JoinViaLink;

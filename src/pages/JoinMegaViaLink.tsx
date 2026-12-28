import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { HandlePrompt } from "@/components/HandlePrompt";
import { useAuth } from "@/hooks/useAuth";
import { joinMegaSlip } from "@/lib/megaSlip";
import { Empty, Loading } from "@/components/race/Bits";

const JoinMegaViaLink = () => {
  const { code } = useParams();
  const { userId, handle } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");

  useEffect(() => {
    if (!code || !userId || !handle) return;
    joinMegaSlip(code, userId, handle)
      .then(megaSlipId => navigate(`/mega/${megaSlipId}/hub`, { replace: true }))
      .catch(err => setError(err.message ?? "Invalid code"));
  }, [code, userId, handle]);

  if (!handle) return <HandlePrompt />;

  if (!error) return <Loading label="Joining" />;

  return (
    <div className="turf page-centre">
      <Empty title="Couldn't join" pose="lost">{error}</Empty>
      <button onClick={() => navigate("/")} className="btn-retro btn-paper" style={{ width: "auto" }}>Back to paddock</button>
    </div>
  );
};

export default JoinMegaViaLink;

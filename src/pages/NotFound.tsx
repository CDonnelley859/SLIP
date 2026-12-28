import { Link } from "react-router-dom";
import { MascotSlot } from "@/components/race/MascotSlot";
import { Wordmark } from "@/components/race/Wordmark";

const NotFound = () => (
  <div className="turf page-centre">
    <MascotSlot pose="lost" size={190} />
    <Wordmark text="404" size={110} colour="var(--cream)" />
    <p style={{ fontSize: 18, margin: "10px 0 8px" }}>This page fell at the first.</p>
    <Link to="/" className="btn-retro btn-hot" style={{ width: "auto" }}>Back to paddock</Link>
  </div>
);

export default NotFound;

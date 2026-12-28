import { Link } from "react-router-dom";
import { Wordmark } from "@/components/race/Wordmark";

const NotFound = () => (
  <div className="turf page-centre">
    <Wordmark text="404" size={110} colour="var(--cream)" />
    <p style={{ fontSize: 18, margin: "10px 0 8px" }}>This page fell at the first.</p>
    <Link to="/" className="btn-retro btn-hot" style={{ width: "auto" }}>Back to paddock</Link>
  </div>
);

export default NotFound;

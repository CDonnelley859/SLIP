import type { ReactNode } from "react";
import { Link } from "react-router-dom";

type Props = { title: string; back: string; to?: string; onBack?: () => void; right?: ReactNode };

/** Sticky page header sitting on the running rail. */
export const PageHead = ({ title, back, to, onBack, right }: Props) => (
  <header className="page-head">
    <div className="page-head-row">
      {to
        ? <Link to={to} className="label link link-back">← {back}</Link>
        : <button onClick={onBack} className="label link link-back">← {back}</button>}
      <span className="display" style={{ fontSize: "clamp(16px, 5.6vw, 22px)", textAlign: "center" }}>{title}</span>
      <div>{right}</div>
    </div>
    <div className="rail" />
  </header>
);

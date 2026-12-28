import type { ReactNode } from "react";
import { Link } from "react-router-dom";

type Props = { title: string; back?: string; to?: string; onBack?: () => void; right?: ReactNode };

/** Sticky page header. Top-level pages leave out `back` because the tab bar gets you around. */
export const PageHead = ({ title, back, to, onBack, right }: Props) => (
  <header className="page-head">
    <div className="page-head-row">
      {!back ? <span /> : to
        ? <Link to={to} className="label link link-back">← {back}</Link>
        : <button onClick={onBack} className="label link link-back">← {back}</button>}
      <span className="display" style={{ fontSize: "clamp(16px, 5.6vw, 22px)", textAlign: "center" }}>{title}</span>
      <div>{right}</div>
    </div>
  </header>
);

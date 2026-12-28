import { Fragment, useEffect, useState, type ReactNode } from "react";
import { animate, useReducedMotion } from "framer-motion";

export type StampKind = "WIN" | "PLACE" | "SHOW" | "OUT" | "PENDING" | "RUNNING" | "INKED" | "PICKED";

const STAMPS: Record<StampKind, { label: string; rot: number; css: React.CSSProperties }> = {
  WIN:     { label: "WIN",     rot: -8, css: { background: "var(--pink)", color: "var(--ink)" } },
  PLACE:   { label: "PLACE",   rot: -5, css: { background: "var(--emerald)", color: "var(--ink)" } },
  SHOW:    { label: "SHOW",    rot: -3, css: { background: "var(--ink)", color: "var(--cream)", borderColor: "var(--ink)" } },
  OUT:     { label: "OUT",     rot: 4,  css: { color: "#7a675a", borderStyle: "dashed" } },
  PENDING: { label: "PENDING", rot: 0,  css: { color: "#6b594d", borderWidth: 2, fontSize: 12 } },
  RUNNING: { label: "NOW",     rot: -4, css: { background: "var(--cream)", color: "var(--pink-ink)" } },
  INKED:   { label: "INKED",   rot: -8, css: { color: "var(--pink-ink)" } },
  PICKED:  { label: "PICKED",  rot: 8,  css: { background: "var(--cream)", color: "var(--ink)" } },
};

/** Rubber stamp. With `delay` it slams down, so a list can be stamped in turn. */
export const Stamp = ({ kind, delay }: { kind: StampKind; delay?: number }) => {
  const s = STAMPS[kind];
  return (
    <span
      className={`stamp ${delay === undefined ? "" : "stamp-slam"}`}
      style={{ ...s.css, "--rot": `${s.rot}deg`, "--delay": `${delay ?? 0}ms` } as React.CSSProperties}
    >
      {s.label}
    </span>
  );
};

/** Flap-board clock. Only the characters that change move. */
export const Clock = ({ value, size = 16 }: { value: string; size?: number }) => (
  <span className="clock display" style={{ fontSize: size }}>
    <span className="sr-only">{value}</span>
    {[...value].map((c, i) => (
      <Fragment key={i}>
        {/\d/.test(c)
          ? <span className="clock-cell" aria-hidden="true"><span key={c}>{c}</span></span>
          : <span className="clock-gap" aria-hidden="true">{c === " " ? "\u2009" : c}</span>}
      </Fragment>
    ))}
  </span>
);

/** Time left as "1H 05M" or "04:32", or null once it has passed. */
export const timeLeft = (iso: string, now: number): string | null => {
  const diff = new Date(iso).getTime() - now;
  if (diff <= 0) return null;
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(diff / 3600000), m = Math.floor((diff % 3600000) / 60000), s = Math.floor((diff % 60000) / 1000);
  return h > 0 ? `${h}H ${two(m)}M` : `${two(m)}:${two(s)}`;
};

/** Score that rolls up to its value. */
export const CountUp = ({ value, delay = 0, still: held }: { value: number; delay?: number; still?: boolean }) => {
  const calm = useReducedMotion();
  const still = held || calm;
  const [shown, setShown] = useState(still ? value : 0);
  useEffect(() => {
    if (still) { setShown(value); return; }
    const run = animate(shown, value, { duration: 0.9, delay, ease: [0.22, 1, 0.36, 1], onUpdate: setShown });
    return () => run.stop();
  }, [value, still]); // eslint-disable-line react-hooks/exhaustive-deps
  const decimals = Number.isInteger(value) ? 0 : 1;
  return <><span className="sr-only">{value}</span><span aria-hidden="true">{shown.toFixed(decimals)}</span></>;
};

/** Largest size at which the longest word still fits `width`, measured on a 390px phone and scaled down below that. */
export const fitType = (text: string, max: number, width: number) => {
  const fits = width / (0.82 * Math.max(...text.split(/[\s-]+/).map(w => w.length), 1));
  return `min(${max}px, ${fits.toFixed(1)}px, ${(fits / 3.9).toFixed(2)}vw)`;
};

const Hoof = ({ i }: { i: number }) => (
  <svg className="hoof" width="26" height="30" viewBox="0 0 26 30" aria-hidden="true"
    style={{ "--i": i, marginTop: i % 2 ? 18 : 0 } as React.CSSProperties}>
    <path d="M6 27C1 20 2 4 13 4s12 16 7 23" fill="none" stroke="var(--cream)" strokeWidth="6" strokeLinecap="round" transform="rotate(90 13 15)" />
  </svg>
);

export const Loading = ({ label = "Loading" }: { label?: string }) => (
  <div className="turf page-centre" role="status">
    <div style={{ display: "flex", gap: 14, height: 50 }}>{[0, 1, 2, 3, 4].map(i => <Hoof key={i} i={i} />)}</div>
    <p className="label">{label}…</p>
  </div>
);

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="board drop-in" style={{ padding: "26px 20px", display: "flex", flexDirection: "column", alignItems: "center", gap: 8, textAlign: "center" }}>
    <p className="display" style={{ fontSize: 20, lineHeight: 1.05 }}>{title}</p>
    {children && <div style={{ fontSize: 15, lineHeight: 1.45, maxWidth: "30ch", opacity: 0.9 }}>{children}</div>}
  </div>
);

/** A ticket that is still loading. Anything we already know is printed on it. */
export const TicketSkeleton = ({ id, title, meta, rows = 2, max = 40 }: { id?: string; title?: string; meta?: string; rows?: number; max?: number }) => (
  <div className="ticket" data-ticket={id} role="status" aria-label="Loading">
    <div className="ticket-part ticket-top">
      {title ? <h1 className="display" style={{ fontSize: fitType(title, max, 310), lineHeight: 0.95, textWrap: "balance" }}>{title}</h1> : <div className="shimmer" style={{ height: 38, width: "70%" }} />}
      {meta ? <p className="meta" style={{ marginTop: 10 }}>{meta}</p> : <div className="shimmer" style={{ height: 14, width: "50%", marginTop: 12 }} />}
      <div className="shimmer" style={{ height: 150, margin: "22px 0 6px" }} />
    </div>
    <div className="ticket-part ticket-bottom" style={{ display: "grid", gap: 14, padding: "18px 18px 24px" }}>
      {Array.from({ length: rows }, (_, i) => <div key={i} className="shimmer" style={{ height: 40 }} />)}
    </div>
  </div>
);

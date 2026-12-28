import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { CountUp } from "./Bits";
import { Silk } from "./Silk";

export type StandingsRow = { id: string; handle: string; points: number; wins: number; places: number; shows: number; picked?: boolean; isMe: boolean; action?: ReactNode };

/** The table as a race: silks run toward the post, the leader sets the pace. */
export const Standings = ({ rows }: { rows: StandingsRow[] }) => {
  const best = Math.max(...rows.map(r => r.points), 1);
  return (
    <ol className="board" style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {rows.map((r, i) => (
        <motion.li
          key={r.id}
          layout="position"
          transition={{ type: "spring", stiffness: 260, damping: 22 }}
          className="board-row lane-row"
          style={{ padding: "12px 14px 9px", background: r.isMe ? "var(--pink)" : undefined, color: r.isMe ? "var(--ink)" : undefined }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="display" style={{ fontSize: 22, minWidth: 24 }}>{i + 1}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="display" style={{ fontSize: 18, lineHeight: 1.05, overflowWrap: "anywhere" }}>{r.handle}</div>
              <div className="meta" style={{ marginTop: 3 }}>
                {r.picked === false ? "NOT PICKED YET" : `${r.wins}W · ${r.places}P · ${r.shows}S`}
              </div>
            </div>
            {r.action}
            <div className="display" style={{ fontSize: 30, lineHeight: 1 }}>
              <CountUp value={r.points} /><span style={{ fontSize: 12, marginLeft: 4 }}>PTS</span>
            </div>
          </div>
          <div className="lane" aria-hidden="true">
            <motion.div
              style={{ position: "absolute", inset: "0 26px 0 0" }}
              initial={{ x: "0%" }}
              animate={{ x: `${(r.points / best) * 100}%` }}
              transition={{ type: "spring", stiffness: 38, damping: 11, delay: 0.25 + i * 0.08 }}
            >
              <Silk seed={r.id} size={26} />
            </motion.div>
          </div>
        </motion.li>
      ))}
    </ol>
  );
};

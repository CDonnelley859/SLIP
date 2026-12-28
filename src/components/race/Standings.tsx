import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { CountUp } from "./Bits";

export type StandingsRow = { id: string; handle: string; points: number; wins: number; places: number; shows: number; picked?: boolean; isMe: boolean; action?: ReactNode };

/** The table, with each row's bar running to its share of the leader's points. */
export const Standings = ({ rows }: { rows: StandingsRow[] }) => {
  const best = Math.max(...rows.map(r => r.points), 1);
  return (
    <ol className="board" style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {rows.map((r, i) => (
        <motion.li
          key={r.id}
          layout="position"
          transition={{ type: "spring", stiffness: 260, damping: 22 }}
          data-me={r.isMe}
          className="board-row lane-row"
          style={{ padding: "12px 14px", background: r.isMe ? "var(--pink)" : undefined, color: r.isMe ? "var(--ink)" : undefined }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="display" style={{ fontSize: 22, minWidth: 24 }}>{i + 1}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="display" style={{ fontSize: 18, lineHeight: 1.05, overflowWrap: "anywhere" }}>{r.handle}</div>
              <div className="meta lane-meta">
                <span>{r.picked === false ? "NOT PICKED YET" : `${r.wins}W · ${r.places}P · ${r.shows}S`}</span>
                {r.action}
              </div>
            </div>
            <div className="display" style={{ fontSize: 30, lineHeight: 1 }}>
              <CountUp value={r.points} /><span style={{ fontSize: 12, marginLeft: 4 }}>PTS</span>
            </div>
          </div>
          <div className="lane" aria-hidden="true">
            <motion.div
              className="lane-bar"
              initial={{ scaleX: 0 }}
              animate={{ scaleX: Math.max(r.points, 0) / best }}
              transition={{ type: "spring", stiffness: 60, damping: 14, delay: 0.2 + i * 0.07 }}
            />
          </div>
        </motion.li>
      ))}
    </ol>
  );
};

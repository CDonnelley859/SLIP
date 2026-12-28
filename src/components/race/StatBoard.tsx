import type { StatSummary } from "@/lib/stats";
import { CountUp } from "./Bits";

const Cell = ({ label, children, hot, big }: { label: string; children: React.ReactNode; hot?: boolean; big?: boolean }) => (
  <div style={{ padding: "12px 8px 14px", minWidth: 0 }}>
    <div className="meta" style={{ fontSize: 11, marginBottom: 6 }}>{label}</div>
    <div className="display" style={{ fontSize: big ? 60 : 36, lineHeight: 0.9, color: hot ? "var(--pink-ink)" : undefined }}>{children}</div>
  </div>
);

/** A player's or crew's form, printed on one ticket. */
export const StatBoard = ({ stats, gamesLabel = "GAMES PLAYED" }: { stats: StatSummary; gamesLabel?: string }) => (
  <div className="ticket drop-in">
    <div className="ticket-part ticket-top" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", padding: "18px 12px 12px" }}>
      <Cell label={gamesLabel} big><CountUp value={stats.gamesPlayed} /></Cell>
      <Cell label="BEST FINISH" big hot>{stats.bestRank ? `#${stats.bestRank}` : "—"}</Cell>
    </div>
    <div className="ticket-part ticket-bottom" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", padding: "14px 12px 18px" }}>
      <Cell label="TOTAL PTS"><CountUp value={stats.totalPoints} /></Cell>
      <Cell label="AVG / GAME"><CountUp value={stats.avgPoints} /></Cell>
      <Cell label="BEST SCORE"><CountUp value={stats.bestScore} /></Cell>
      <Cell label="WINS" hot><CountUp value={stats.wins} /></Cell>
      <Cell label="PLACES"><CountUp value={stats.places} /></Cell>
      <Cell label="SHOWS"><CountUp value={stats.shows} /></Cell>
    </div>
  </div>
);

export const StatSkeleton = () => (
  <div className="ticket">
    <div className="ticket-part ticket-top"><div className="shimmer" style={{ height: 76 }} /></div>
    <div className="ticket-part ticket-bottom"><div className="shimmer" style={{ height: 130 }} /></div>
  </div>
);

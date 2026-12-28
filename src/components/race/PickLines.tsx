import { Stamp, type StampKind } from "./Bits";

type Placed = { number: number; name: string } | null;
export type PickLine = {
  raceNumber: number; horseName: string; horseNumber: number; offTime: string | null;
  status: StampKind; points: number; podium: { first: Placed; second: Placed; third: Placed };
};

/** The picks printed on a slip. Settled ones are stamped one after another.
 *  `hold` keeps the stamp back until the paper has stopped, `still` prints it as part of the slip. */
export const PickLines = ({ lines, still, hold }: { lines: PickLine[]; still?: boolean; hold?: boolean }) => (
  <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
    {lines.map((l, i) => {
      const out = l.status === "OUT";
      const placed = [l.podium.first, l.podium.second, l.podium.third];
      return (
        <li key={l.raceNumber} data-line style={{ padding: "14px 0", borderTop: i ? "2px solid rgba(26,20,16,0.16)" : undefined }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span className="display" style={{ fontSize: 22, minWidth: 34 }} aria-label={`Race ${l.raceNumber}`}>R{l.raceNumber}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="display" style={{ fontSize: 17, lineHeight: 1.05, overflowWrap: "anywhere", color: out ? "#6b594d" : undefined, textDecoration: out ? "line-through" : undefined }}>
                {l.horseNumber > 0 && `${l.horseNumber}. `}{l.horseName}
              </div>
              <div className="meta" style={{ marginTop: 4 }}>
                {l.offTime && new Date(l.offTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                {l.points > 0 && <strong style={{ marginLeft: 8, color: "var(--pink-ink)" }}>+{l.points} PTS</strong>}
              </div>
            </div>
            <span style={{ visibility: hold && l.status !== "PENDING" ? "hidden" : undefined }}>
              <Stamp key={`${l.status}${hold}`} kind={l.status} delay={still || l.status === "PENDING" ? undefined : 250 + i * 130} />
            </span>
          </div>
          {placed.some(Boolean) && (
            <ol className="meta" style={{ listStyle: "none", margin: "9px 0 0", padding: "0 0 0 46px", display: "grid", gap: 2 }}>
              {placed.map((h, p) => h && (
                <li key={p} style={{ display: "flex", gap: 8, fontWeight: h.name === l.horseName ? 800 : 500 }}>
                  <span style={{ width: 28 }}>{["1ST", "2ND", "3RD"][p]}</span><span>{h.name}</span>
                </li>
              ))}
            </ol>
          )}
        </li>
      );
    })}
  </ol>
);

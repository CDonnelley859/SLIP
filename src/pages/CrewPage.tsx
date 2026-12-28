import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/firebase";
import { doc, getDoc } from "firebase/firestore";
import { computeUserStats, EMPTY_STATS, type StatSummary as CrewStats } from "@/lib/stats";
import { type Crew } from "@/lib/crews";
import { Empty } from "@/components/race/Bits";
import { PageHead } from "@/components/race/PageHead";
import { StatBoard, StatSkeleton } from "@/components/race/StatBoard";
import { Silk } from "@/components/race/Silk";

const CrewPage = () => {
  const { crewId } = useParams();
  const { userId } = useAuth();
  const [crew, setCrew] = useState<Crew | null>(null);
  const [stats, setStats] = useState<CrewStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId || !crewId) return;
    (async () => {
      // Load the crew doc
      const crewDoc = await getDoc(doc(db, "crews", crewId));
      if (!crewDoc.exists()) { setLoading(false); return; }
      const crewData: Crew = {
        id: crewDoc.id,
        name: crewDoc.data().name,
        createdBy: crewDoc.data().createdBy,
        members: crewDoc.data().members ?? [],
      };
      setCrew(crewData);

      try {
        setStats(await computeUserStats(userId, scrum => scrum.crewId === crewId));
      } catch {
        setStats({ ...EMPTY_STATS });
      } finally {
        setLoading(false);
      }
    })();
  }, [userId, crewId]);

  return (
    <div className="turf">
      <PageHead title="Crew" back="Settings" to="/settings" />

      <main className="page">
        {!crew && !loading ? <Empty title="Crew not found" pose="lost" /> : (
          <>
            {/* Crew identity */}
            {crew && (
              <div>
                <h1 className="display" style={{ fontSize: 36, lineHeight: 1, marginBottom: 14 }}>{crew.name}</h1>
                <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexWrap: "wrap", gap: "10px 16px" }}>
                  {crew.members.map(m => (
                    <li key={m.userId} style={{ display: "flex", alignItems: "center", gap: 6 }}><Silk seed={m.userId} size={28} />{m.handle}</li>
                  ))}
                </ul>
              </div>
            )}

            {loading ? <StatSkeleton /> : !stats || stats.gamesPlayed === 0 ? <Empty title="No form yet">Start a group with this crew to begin tracking.</Empty> : (
              <StatBoard stats={stats} gamesLabel="GAMES TOGETHER" />
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default CrewPage;

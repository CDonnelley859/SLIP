import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/firebase";
import { computeUserStats, type StatSummary } from "@/lib/stats";
import { Empty } from "@/components/race/Bits";
import { PageHead } from "@/components/race/PageHead";
import { StatBoard, StatSkeleton } from "@/components/race/StatBoard";

const Stats = () => {
  const { userId } = useAuth();
  const [stats, setStats] = useState<StatSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const [error, setError] = useState(false);

  useEffect(() => {
    if (!userId) return;
    computeUserStats(userId)
      .then(setStats)
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [userId]);

  return (
    <div className="turf">
      <PageHead title="The Form" back="Settings" to="/settings" />

      <main className="page">
        {loading ? <StatSkeleton /> : error ? <Empty title="Couldn't load your form" pose="lost"><button onClick={() => window.location.reload()} className="btn-retro btn-hot btn-small">Try again</button></Empty> : !stats || stats.gamesPlayed === 0 ? <Empty title="No form yet">Finish a day's racing and it shows up here.</Empty> : (
          <StatBoard stats={stats} />
        )}
      </main>
    </div>
  );
};

export default Stats;

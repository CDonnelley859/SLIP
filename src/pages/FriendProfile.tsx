import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/firebase";
import { computeUserStats, EMPTY_STATS, type StatSummary as Stats } from "@/lib/stats";
import { getFriends } from "@/lib/friends";
import { Empty } from "@/components/race/Bits";
import { PageHead } from "@/components/race/PageHead";
import { StatBoard, StatSkeleton } from "@/components/race/StatBoard";
import { Silk } from "@/components/race/Silk";

const FriendProfile = () => {
  const { friendUserId } = useParams();
  const { userId } = useAuth();
  const [friendHandle, setFriendHandle] = useState<string>("—");
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!friendUserId || !userId) return;
    (async () => {
      // Resolve friend's handle from the friends list
      try {
        const friends = await getFriends(userId);
        const f = friends.find(fr => fr.friendUserId === friendUserId);
        if (f) setFriendHandle(f.friendHandle);
      } catch { }

      try {
        setStats(await computeUserStats(friendUserId));
      } catch {
        setStats({ ...EMPTY_STATS });
      } finally {
        setLoading(false);
      }
    })();
  }, [friendUserId, userId]);

  return (
    <div className="turf">
      <PageHead title="The Form" back="Settings" to="/settings" />

      <main className="page">
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <Silk seed={friendUserId ?? ""} size={64} />
          <h1 className="display" style={{ fontSize: 34, lineHeight: 1, overflowWrap: "anywhere" }}>{friendHandle}</h1>
        </div>

        {loading ? <StatSkeleton /> : !stats || stats.gamesPlayed === 0 ? <Empty title="No form yet">{friendHandle} hasn't finished a group yet.</Empty> : (
          <StatBoard stats={stats} />
        )}
      </main>
    </div>
  );
};

export default FriendProfile;

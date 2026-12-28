import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/firebase";
import {
  doc, getDoc, getDocs, collection, query, where, deleteDoc, onSnapshot, updateDoc,
} from "firebase/firestore";
import { toast } from "sonner";
import { Clock, Empty, TicketSkeleton, Stamp, fitType } from "@/components/race/Bits";
import { recall, remember, useKept } from "@/hooks/useKept";
import { PageHead } from "@/components/race/PageHead";
import { Standings } from "@/components/race/Standings";
import { saveCrew } from "@/lib/crews";
import { addFriend, getFriends } from "@/lib/friends";

type LeaderRow = { userId: string; handle: string; points: number; wins: number; places: number; shows: number };

const Lobby = () => {
  const { id } = useParams();
  const { userId } = useAuth();
  const navigate = useNavigate();
  const [scrum, setScrum] = useKept<any>(`pen:${id}:scrum`, null);
  const [card, setCard] = useKept<any>(`pen:${id}:card`, null);
  const [members, setMembers] = useKept<{ handle: string; userId: string; submitted: boolean }[]>(`pen:${id}:members`, []);
  const [leaving, setLeaving] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [countdown, setCountdown] = useState<string | null>(null);
  const [pickRows, setPickRows] = useKept<{ userId: string; points: number }[] | null>(`pen:${id}:picks`, null);
  const [togglingDetails, setTogglingDetails] = useState(false);
  const [showHostSettings, setShowHostSettings] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [friendIds, setFriendIds] = useState<Set<string>>(new Set());
  const [showSaveCrew, setShowSaveCrew] = useState(false);
  const [crewName, setCrewName] = useState("");
  const [savingCrew, setSavingCrew] = useState(false);
  const [crewSaved, setCrewSaved] = useState(false);

  // Countdown timer
  useEffect(() => {
    if (!card?.postTime) return;
    const target = new Date(card.postTime).getTime();
    function tick() {
      const diff = target - Date.now();
      if (diff <= 0) { setCountdown("PICKS LOCKED"); return; }
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      setCountdown(h > 0
        ? `${h}H ${String(m).padStart(2, "0")}M`
        : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`);
    }
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [card?.postTime]);

  // Load data + live leaderboard
  useEffect(() => {
    if (!id) return;
    let unsubFn: (() => void) | undefined;
    let cancelled = false;
    (async () => {
      try {
        const scrumDoc = await getDoc(doc(db, "scrums", id));
        if (!scrumDoc.exists()) {
          setLoadError("Group not found. It may still be loading — try going back and tapping the group again.");
          return;
        }
        const scrumData = scrumDoc.data();
        const [cardDoc, membersSnap] = await Promise.all([
          getDoc(doc(db, "cards", scrumData.cardId)),
          getDocs(query(collection(db, "scrumMembers"), where("scrumId", "==", id))),
        ]);
        setScrum(scrumData);
        setCard(cardDoc.data());
        remember(id, { name: scrumData.name, track: cardDoc.data()?.trackName });
        const memberList = membersSnap.docs.map(d => ({
          handle: d.data().handle ?? "Anonymous",
          userId: d.data().userId,
          submitted: false,
        }));
        setMembers(memberList);

        // Load existing friends so we know who's already saved
        if (userId) {
          getFriends(userId).then(f => setFriendIds(new Set(f.map(fr => fr.friendUserId)))).catch(() => {});
        }

        if (cancelled) return;
        const unsubPicks = onSnapshot(
          query(collection(db, "picks"), where("scrumId", "==", id)),
          (snap) => setPickRows(snap.docs.map(p => ({ userId: p.data().userId as string, points: (p.data().points ?? 0) as number })))
        );
        const unsubMembers = onSnapshot(
          query(collection(db, "scrumMembers"), where("scrumId", "==", id)),
          (snap) => setMembers(prev => snap.docs.map(d => ({
            handle: d.data().handle || "Anonymous",
            userId: d.data().userId as string,
            submitted: prev.find(m => m.userId === d.data().userId)?.submitted ?? false,
          })))
        );
        unsubFn = () => { unsubPicks(); unsubMembers(); };
      } catch (err: any) {
        setLoadError(err?.message || "Failed to load group — please go back and try again.");
      }
    })();
    return () => { cancelled = true; if (unsubFn) unsubFn(); };
  }, [id]);

  // Standings: current members only, seeded at 0 so everyone appears before picking
  const leaderboard = useMemo<LeaderRow[]>(() => {
    const stats: Record<string, LeaderRow> = {};
    members.forEach(m => { stats[m.userId] = { userId: m.userId, handle: m.handle, points: 0, wins: 0, places: 0, shows: 0 }; });
    pickRows?.forEach(p => {
      const row = stats[p.userId];
      if (!row) return; // player has left the group
      row.points += p.points;
      if (p.points === 5) row.wins++;
      else if (p.points === 3) row.places++;
      else if (p.points === 1) row.shows++;
    });
    return Object.values(stats).sort((a, b) =>
      b.points - a.points || b.wins - a.wins || b.places - a.places || b.shows - a.shows);
  }, [members, pickRows]);

  async function handleLeave() {
    if (!id || !userId) return;
    setLeaving(true);
    try {
      await deleteDoc(doc(db, "scrumMembers", `${id}_${userId}`));
      navigate("/");
    } catch { setLeaving(false); }
  }

  async function handleToggleDetails() {
    if (!id || !scrum) return;
    setTogglingDetails(true);
    const next = !(scrum.showDetails ?? false);
    try {
      await updateDoc(doc(db, "scrums", id), { showDetails: next });
      setScrum((s: any) => ({ ...s, showDetails: next }));
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setTogglingDetails(false);
    }
  }

  function handleCopyCode() {
    if (!scrum?.joinCode) return;
    navigator.clipboard.writeText(scrum.joinCode).then(() => toast.success("Code copied!"));
  }

  async function handleAddFriend(friendUserId: string, friendHandle: string) {
    if (!userId) return;
    try {
      await addFriend(userId, friendUserId, friendHandle);
      setFriendIds(prev => new Set([...prev, friendUserId]));
      toast.success(`${friendHandle} saved to friends`);
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function handleSaveCrew() {
    if (!crewName.trim() || !userId) return;
    setSavingCrew(true);
    try {
      await saveCrew(
        crewName.trim(),
        members.map(m => ({ userId: m.userId, handle: m.handle })),
        userId,
      );
      setCrewSaved(true);
      setShowSaveCrew(false);
      setCrewName("");
      toast.success("Crew saved!");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSavingCrew(false);
    }
  }

  function handleShare() {
    if (!scrum?.joinCode) return;
    const url = `${window.location.origin}/join/${scrum.joinCode}`;
    if (navigator.share) {
      navigator.share({ title: "SLIP", text: "Join my SLIP group!", url }).catch(() => {});
    } else {
      navigator.clipboard.writeText(url).then(() => toast.success("Invite link copied!"));
    }
  }

  if ((!scrum || !pickRows) && !loadError) return (
    <div className="turf">
      <PageHead title="The Pen" back="Paddock" to="/" />
      <main className="page"><TicketSkeleton id={id} title={recall(id).name} meta={recall(id).track} rows={1} /></main>
    </div>
  );
  if (!scrum || !pickRows) return (
    <div className="turf page-centre">
      <Empty title="Couldn't open the Pen">{loadError}</Empty>
      <button onClick={() => navigate("/")} className="btn-retro btn-paper" style={{ width: "auto" }}>Back to paddock</button>
    </div>
  );

  const picksLocked = countdown === "PICKS LOCKED";
  const allPicked = card?.raceCount > 0 && pickRows.filter(p => p.userId === userId).length >= card.raceCount;
  const submitted = new Set(pickRows.map(p => p.userId));

  return (
    <div className="turf">
      <PageHead title="The Pen" back="Paddock" to="/" />

      <main className="page">
        {scrum.megaSlipId && (
          <button onClick={() => navigate(`/mega/${scrum.megaSlipId}/hub`)} className="btn-retro btn-paper" style={{ justifyContent: "space-between", fontSize: 14 }}>
            <span>Part of a mega group</span><span>View hub</span>
          </button>
        )}

        {/* ── THE CARD ── */}
        <div className="ticket" data-ticket={id}>
          <div className="ticket-part ticket-top">
            <h1 className="display" style={{ fontSize: fitType(scrum.name, 40, 310), lineHeight: 0.95, textWrap: "balance" }}>{scrum.name}</h1>
            <p className="meta" style={{ marginTop: 10 }}>
              {[
                card?.trackName,
                card?.raceCount ? `${card.raceCount} RACES` : null,
                card?.postTime ? new Date(card.postTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : null,
                card?.isVirtual ? "VIRTUAL" : null,
              ].filter(Boolean).join(" · ")}
            </p>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, margin: "18px 0 16px", minHeight: 44 }}>
              <span className="label">{picksLocked ? "Racing now" : "First race in"}</span>
              {picksLocked ? <Stamp kind="RUNNING" delay={300} /> : countdown && <Clock value={countdown} size={30} />}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {/* the pink button is always the next thing to do */}
              {allPicked ? (
                <>
                  <button onClick={() => navigate(`/scrum/${id}/slip`)} className="btn-retro btn-hot">Show slips</button>
                  <button onClick={() => navigate(`/scrum/${id}/gallop`)} className="btn-retro btn-ghost" style={{ fontSize: 16 }}>Change picks</button>
                </>
              ) : (
                <>
                  <button onClick={() => navigate(`/scrum/${id}/gallop`)} className="btn-retro btn-hot">{picksLocked ? "Pick open races" : "Start picking"}</button>
                  <button onClick={() => navigate(`/scrum/${id}/slip`)} className="btn-retro btn-ghost" style={{ fontSize: 16 }}>Show slips</button>
                </>
              )}
            </div>
          </div>
          <div className="ticket-part ticket-bottom" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "14px 18px 18px" }}>
            <div>
              <div className="meta">JOIN CODE</div>
              <div className="display" style={{ fontSize: 26, letterSpacing: "0.1em", lineHeight: 1.1 }}>{scrum.joinCode}</div>
            </div>
            <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
              <button onClick={handleCopyCode} className="label link">Copy</button>
              <button onClick={handleShare} className="btn-retro btn-paper btn-small">Share</button>
            </div>
          </div>
        </div>

        {/* ── STANDINGS ── */}
        <section className="fade-in">
          <h2 className="display" style={{ fontSize: 22, marginBottom: 12 }}>Standings</h2>
          {leaderboard.length === 0 ? <Empty title="No players yet">Share the join code to fill the stalls.</Empty> : (
            <Standings rows={leaderboard.map(row => ({
              ...row, id: row.userId, isMe: row.userId === userId, picked: submitted.has(row.userId),
              action: row.userId === userId ? undefined : friendIds.has(row.userId)
                ? <span className="label-sm" aria-label="Friend">✓</span>
                : <button onClick={() => handleAddFriend(row.userId, row.handle)} className="label-sm link" aria-label={`Save ${row.handle} as a friend`}>+ Friend</button>,
            }))} />
          )}
        </section>

        {/* ── HOST SETTINGS ── */}
        <section className="board">
          {userId === scrum.hostId ? (
            <>
              <button onClick={() => setShowHostSettings(s => !s)} aria-expanded={showHostSettings} className="label"
                style={{ width: "100%", display: "flex", justifyContent: "space-between", background: "none", border: 0, color: "inherit", cursor: "pointer", padding: "14px 16px" }}>
                <span>Host settings</span><span aria-hidden="true">{showHostSettings ? "−" : "+"}</span>
              </button>
              {showHostSettings && (
                <div className="animate-fade-in">
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 16px", borderTop: "2px solid rgba(245,232,223,0.12)" }}>
                    <span>Horse data</span>
                    <button onClick={handleToggleDetails} disabled={togglingDetails} className="btn-retro btn-paper btn-small">{(scrum.showDetails ?? false) ? "Full card" : "Name only"}</button>
                  </div>
                  <Link to={`/scrum/${id}/host-results`} style={{ display: "flex", justifyContent: "space-between", padding: "14px 16px", borderTop: "2px solid rgba(245,232,223,0.12)" }}>
                    <span>Enter results</span><span aria-hidden="true">→</span>
                  </Link>
                </div>
              )}
            </>
          ) : (
            <div style={{ display: "flex", justifyContent: "space-between", padding: "14px 16px" }}>
              <span>Horse data</span><span>{(scrum.showDetails ?? false) ? "Full card" : "Name only"}</span>
            </div>
          )}
        </section>

        {/* ── CREW / LEAVE ── */}
        {crewSaved ? <p className="label" role="status" style={{ textAlign: "center" }}>✓ Crew saved</p> : showSaveCrew ? (
          <div className="board drop-in" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
            <label>
              <span className="label-sm">Name this crew of {members.length}</span>
              <input autoFocus value={crewName} onChange={e => setCrewName(e.target.value)} onKeyDown={e => e.key === "Enter" && handleSaveCrew()} maxLength={30} className="field" />
            </label>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => { setShowSaveCrew(false); setCrewName(""); }} className="btn-retro btn-ghost" style={{ fontSize: 14 }}>Cancel</button>
              <button onClick={handleSaveCrew} disabled={savingCrew || !crewName.trim()} className="btn-retro btn-hot" style={{ fontSize: 14 }}>{savingCrew ? "Saving…" : "Save crew"}</button>
            </div>
          </div>
        ) : null}
        {confirmLeave ? (
          <div className="board drop-in" style={{ padding: 16 }}>
            <p style={{ textAlign: "center", marginBottom: 14 }}>Are you sure you want to leave?</p>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => setConfirmLeave(false)} className="btn-retro btn-ghost" style={{ fontSize: 14 }}>Stay</button>
              <button onClick={handleLeave} disabled={leaving} className="btn-retro btn-hot" style={{ fontSize: 14 }}>{leaving ? "Leaving…" : "Leave"}</button>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", justifyContent: "space-around" }}>
            {!crewSaved && !showSaveCrew && <button onClick={() => setShowSaveCrew(true)} className="label link">Save as crew</button>}
            <button onClick={() => setConfirmLeave(true)} className="label link">Leave group</button>
          </div>
        )}
      </main>
    </div>
  );
};

export default Lobby;

import { useEffect, useState } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/firebase";
import {
  doc, getDoc, getDocs, collection, query, where, onSnapshot, deleteDoc, writeBatch, updateDoc,
} from "firebase/firestore";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { Clock, Empty, TicketSkeleton, fitType, timeLeft } from "@/components/race/Bits";
import { recall, remember, useKept } from "@/hooks/useKept";
import { PageHead } from "@/components/race/PageHead";
import { Standings } from "@/components/race/Standings";
import {
  getMegaSlip, addTrackToMega, removeTrackFromMega, type MegaSlip,
} from "@/lib/megaSlip";

type TrackEntry = {
  scrumId: string;
  cardId: string;
  trackName: string;
  postTime: string;
  raceCount: number;
  isVirtual: boolean;
};

type LeaderRow = {
  userId: string;
  handle: string;
  total: number;
  wins: number;
  places: number;
  shows: number;
  byTrack: Record<string, number>; // scrumId → points
};

type AvailableCard = {
  id: string;
  trackName: string;
  postTime: string;
  raceCount: number;
  isVirtual: boolean;
};

const MegaHub = () => {
  const { id: megaSlipId } = useParams();
  const { userId } = useAuth();
  const navigate = useNavigate();

  const [mega, setMega] = useKept<MegaSlip | null>(`hub:${megaSlipId}`, null);
  const [tracks, setTracks] = useKept<TrackEntry[]>(`hub:${megaSlipId}:tracks`, []);
  const [members, setMembers] = useKept<{ userId: string; handle: string }[]>(`hub:${megaSlipId}:members`, []);
  const [leaderboard, setLeaderboard] = useKept<LeaderRow[]>(`hub:${megaSlipId}:table`, []);
  const [loading, setLoading] = useKept(`hub:${megaSlipId}:loading`, true);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  const [myPickCounts, setMyPickCounts] = useKept<Record<string, number>>(`hub:${megaSlipId}:counts`, {});
  const [pickedUserIds, setPickedUserIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Add track panel
  const [showAddTrack, setShowAddTrack] = useState(false);
  const [availableCards, setAvailableCards] = useState<AvailableCard[]>([]);
  const [addingCard, setAddingCard] = useState<string | null>(null);

  // Host settings
  const [showHostSettings, setShowHostSettings] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [togglingDetails, setTogglingDetails] = useState(false);

  // Leave
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // Remove track confirmation
  const [confirmRemoveTrack, setConfirmRemoveTrack] = useState<string | null>(null);

  const isHost = mega?.hostId === userId;

  // ── Load mega slip + tracks ──────────────────────────────────────────────────
  async function loadMega() {
    if (!megaSlipId) return;
    try {
      const megaData = await getMegaSlip(megaSlipId);
      if (!megaData) { setError("Mega Slip not found."); return; }
      setMega(megaData);

      // Load showDetails from first scrum
      if (megaData.scrumIds.length > 0) {
        try {
          const firstScrum = await getDoc(doc(db, "scrums", megaData.scrumIds[0]));
          if (firstScrum.exists()) setShowDetails(firstScrum.data().showDetails ?? false);
        } catch { }
      }

      // Load card details for each track
      const trackEntries: TrackEntry[] = [];
      for (let i = 0; i < megaData.scrumIds.length; i++) {
        const scrumId = megaData.scrumIds[i];
        const cardId = megaData.cardIds[i];
        try {
          const cardDoc = await getDoc(doc(db, "cards", cardId));
          if (cardDoc.exists()) {
            const d = cardDoc.data();
            trackEntries.push({
              scrumId,
              cardId,
              trackName: d.trackName,
              postTime: d.postTime,
              raceCount: d.raceCount ?? 0,
              isVirtual: d.isVirtual ?? false,
            });
          }
        } catch { }
      }
      trackEntries.sort((a, b) => a.postTime.localeCompare(b.postTime));
      setTracks(trackEntries);

      // Load members
      const membersSnap = await getDocs(
        query(collection(db, "megaSlipMembers"), where("megaSlipId", "==", megaSlipId))
      );
      setMembers(membersSnap.docs.map(d => ({
        userId: d.data().userId,
        handle: d.data().handle,
      })));
    } catch {
      setError("Something went wrong loading this Mega Slip.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadMega(); }, [megaSlipId]);

  // ── Live leaderboard via picks snapshot ──────────────────────────────────────
  useEffect(() => {
    if (!mega || mega.scrumIds.length === 0) return;
    const unsub = onSnapshot(
      query(collection(db, "picks"), where("scrumId", "in", mega.scrumIds)),
      (snap) => {
        // Seed every member at 0 so they always appear in standings
        const byUser: Record<string, LeaderRow> = {};
        members.forEach(m => {
          byUser[m.userId] = {
            userId: m.userId,
            handle: m.handle,
            total: 0, wins: 0, places: 0, shows: 0,
            byTrack: {},
          };
        });
        const myCounts: Record<string, number> = {};
        const pickedSet = new Set<string>();
        snap.docs.forEach(p => {
          const { userId: uid, scrumId, points } = p.data();
          pickedSet.add(uid);
          const pts = points ?? 0;
          if (uid === userId) {
            myCounts[scrumId] = (myCounts[scrumId] ?? 0) + 1;
          }
          if (!byUser[uid]) {
            byUser[uid] = {
              userId: uid,
              handle: members.find(m => m.userId === uid)?.handle ?? "—",
              total: 0, wins: 0, places: 0, shows: 0,
              byTrack: {},
            };
          }
          byUser[uid].total += pts;
          byUser[uid].byTrack[scrumId] = (byUser[uid].byTrack[scrumId] ?? 0) + pts;
          if (pts === 5) byUser[uid].wins++;
          else if (pts === 3) byUser[uid].places++;
          else if (pts === 1) byUser[uid].shows++;
        });
        setMyPickCounts(myCounts);
        setPickedUserIds(pickedSet);
        const sorted = Object.values(byUser).sort((a, b) => {
          if (b.total !== a.total) return b.total - a.total;
          if (b.wins !== a.wins) return b.wins - a.wins;
          return b.places - a.places;
        });
        setLeaderboard(sorted);
      }
    );
    return () => unsub();
  }, [mega?.scrumIds.join(","), members.length]);

  // ── Load available cards to add ──────────────────────────────────────────────
  async function loadAvailableCards() {
    const today = new Date().toISOString().slice(0, 10);
    const snap = await getDocs(
      query(collection(db, "cards"), where("raceDate", "==", today))
    );
    const existing = new Set(mega?.cardIds ?? []);
    const cards: AvailableCard[] = snap.docs
      .filter(d => !existing.has(d.id))
      .map(d => ({
        id: d.id,
        trackName: d.data().trackName,
        postTime: d.data().postTime,
        raceCount: d.data().raceCount ?? 0,
        isVirtual: d.data().isVirtual ?? false,
      }))
      .sort((a, b) => a.postTime.localeCompare(b.postTime));

    // Also include virtual cards not in today's date query
    try {
      const { activeVirtualCardIds } = await import("@/lib/virtualTrack");
      const vIds = activeVirtualCardIds().filter(id => !existing.has(id));
      const vDocs = await Promise.all(vIds.map(id => getDoc(doc(db, "cards", id))));
      vDocs.forEach((d) => {
        if (d.exists() && !cards.find(c => c.id === d.id)) {
          cards.push({
            id: d.id,
            trackName: d.data().trackName,
            postTime: d.data().postTime,
            raceCount: d.data().raceCount ?? 0,
            isVirtual: true,
          });
        }
      });
      cards.sort((a, b) => a.postTime.localeCompare(b.postTime));
    } catch { }

    setAvailableCards(cards);
  }

  async function handleAddTrack(card: AvailableCard) {
    if (!megaSlipId || !mega || !userId) return;
    setAddingCard(card.id);
    try {
      await addTrackToMega(megaSlipId, card, userId, mega.name);
      await loadMega();
      setShowAddTrack(false);
      toast.success(`${card.trackName} added`);
    } catch (err: any) {
      toast.error(err.message ?? "Failed to add track");
    } finally {
      setAddingCard(null);
    }
  }

  async function handleRemoveTrack(scrumId: string, trackName: string) {
    if (!megaSlipId) return;
    try {
      await removeTrackFromMega(megaSlipId, scrumId);
      await loadMega();
      setConfirmRemoveTrack(null);
      toast.success(`${trackName} removed`);
    } catch {
      toast.error("Failed to remove track");
    }
  }

  function handleCopyCode() {
    if (!mega) return;
    navigator.clipboard.writeText(mega.joinCode).then(() => toast.success("Code copied!"));
  }

  function handleShare() {
    if (!mega) return;
    const url = `${window.location.origin}/join-mega/${mega.joinCode}`;
    if (navigator.share) {
      navigator.share({ title: mega.name, text: `Join my Mega Slip! Code: ${mega.joinCode}`, url }).catch(() => {});
    } else {
      navigator.clipboard.writeText(url).then(() => toast.success("Invite link copied!"));
    }
  }

  async function handleToggleDetails() {
    if (!mega) return;
    setTogglingDetails(true);
    const next = !showDetails;
    try {
      const batch = writeBatch(db);
      mega.scrumIds.forEach(scrumId => {
        batch.update(doc(db, "scrums", scrumId), { showDetails: next });
      });
      await batch.commit();
      setShowDetails(next);
    } catch (err: any) {
      toast.error(err.message ?? "Failed to update");
    } finally {
      setTogglingDetails(false);
    }
  }

  async function handleLeave() {
    if (!megaSlipId || !userId || !mega) return;
    setLeaving(true);
    try {
      // Remove from mega slip members
      await deleteDoc(doc(db, "megaSlipMembers", `${megaSlipId}_${userId}`));
      // Remove from all track scrums
      const batch = writeBatch(db);
      mega.scrumIds.forEach(scrumId => {
        batch.delete(doc(db, "scrumMembers", `${scrumId}_${userId}`));
      });
      await batch.commit();
      navigate("/");
    } catch (err: any) {
      toast.error(err.message ?? "Failed to leave");
      setLeaving(false);
    }
  }

  function formatTime(iso: string) {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  tracks.forEach(t => remember(t.scrumId, { name: mega?.name, track: t.trackName }));
  if (loading) return (
    <div className="turf">
      <PageHead title="Mega Slip" back="Paddock" to="/" />
      <main className="page"><TicketSkeleton id={megaSlipId} title={recall(megaSlipId).name} rows={1} /></main>
    </div>
  );

  if (error) return (
    <div className="turf page-centre">
      <Empty title="Couldn't open the hub">{error}</Empty>
      <Link to="/" className="btn-retro btn-paper" style={{ width: "auto" }}>Back to paddock</Link>
    </div>
  );

  return (
    <div className="turf">
      <PageHead title="Mega Slip" back="Paddock" to="/" />

      <main className="page">
        <div className="ticket ticket-pink" data-ticket={megaSlipId}>
          <div className="ticket-part ticket-top">
            <h1 className="display" style={{ fontSize: fitType(mega?.name ?? "", 42, 310), lineHeight: 0.95, textWrap: "balance" }}>{mega?.name}</h1>
            <p className="meta" style={{ marginTop: 10 }}>{tracks.length} TRACKS · {members.length} PLAYERS</p>
          </div>
          <div className="ticket-part ticket-bottom" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "14px 18px 18px" }}>
            <div>
              <div className="meta">JOIN CODE</div>
              <div className="display" style={{ fontSize: 26, letterSpacing: "0.1em", lineHeight: 1.1 }}>{mega?.joinCode}</div>
            </div>
            <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
              <button onClick={handleCopyCode} className="label link">Copy</button>
              <button onClick={handleShare} className="btn-retro btn-paper btn-small">Share</button>
            </div>
          </div>
        </div>

        {/* TRACKS */}
        <section>
          <h2 className="display" style={{ fontSize: 22, marginBottom: 12 }}>Tracks</h2>
          {tracks.length === 0 ? <Empty title="No tracks yet">{isHost ? "Add one from host settings below." : "The host hasn't added any."}</Empty> : (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              {tracks.map((t, i) => {
                const left = timeLeft(t.postTime, now);
                const picked = myPickCounts[t.scrumId] ?? 0;
                const done = t.raceCount > 0 && picked >= t.raceCount;
                return (
                  <article key={t.scrumId} data-ticket={t.scrumId} className="ticket drop-in" style={{ "--i": i + 1 } as React.CSSProperties}>
                    <div className="ticket-part ticket-top">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, minHeight: 26 }}>
                        <span className="meta">{t.raceCount} RACES · {formatTime(t.postTime)}{t.isVirtual ? " · VIRTUAL" : ""}</span>
                        {left ? <Clock value={left} size={15} /> : <span className="tag">Underway</span>}
                      </div>
                      <h3 className="display" style={{ fontSize: fitType(t.trackName, 30, 300), lineHeight: 1, margin: "10px 0 12px" }}>{t.trackName}</h3>
                      <div style={{ height: 12, border: "2.5px solid var(--ink)" }} role="img" aria-label={`${picked} of ${t.raceCount} picked`}>
                        <motion.div initial={{ scaleX: 0 }} animate={{ scaleX: t.raceCount ? Math.min(1, picked / t.raceCount) : 0 }} transition={{ type: "spring", stiffness: 90, damping: 13, delay: 0.3 }}
                          style={{ height: "100%", transformOrigin: "0 50%", background: done ? "var(--emerald)" : "var(--pink)" }} />
                      </div>
                      <p className="meta" style={{ marginTop: 6 }}>{done ? "ALL PICKED" : `${picked}/${t.raceCount} PICKED`}</p>
                    </div>
                    <div className="ticket-part ticket-bottom" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 18px 16px" }}>
                      <button onClick={() => navigate(`/scrum/${t.scrumId}/${done ? "gallop" : "slip"}`)} className="label link">{done ? "Change picks" : "Show slips"}</button>
                      <button onClick={() => navigate(`/scrum/${t.scrumId}/${done ? "slip" : "gallop"}`)} className="btn-retro btn-hot btn-small">{done ? "Show slips" : "Pick horses"}</button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* LEADERBOARD */}
        <section>
          <h2 className="display" style={{ fontSize: 22, marginBottom: 12 }}>Standings</h2>
          {leaderboard.length === 0 ? <Empty title="No players yet">Share the join code to fill the stalls.</Empty> : (
            <Standings rows={leaderboard.map(r => ({ ...r, id: r.userId, points: r.total, isMe: r.userId === userId, picked: pickedUserIds.has(r.userId) }))} />
          )}
        </section>

        {/* ── HOST SETTINGS (collapsible) ── */}
        {isHost && (
          <div className="board">
            {/* Header — tap to toggle */}
            <button
              onClick={() => setShowHostSettings(s => !s)}
              style={{
                width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between",
                background: "transparent", border: 0, cursor: "pointer",
                padding: "12px 14px",
              }}
            >
              <span className="label-sm" style={{ color: "var(--cream)", opacity: 0.8 }}>HOST SETTINGS</span>
              <span className="mono" style={{ color: "var(--cream)", opacity: 0.8, fontSize: 14 }}>
                {showHostSettings ? "▲" : "▼"}
              </span>
            </button>

            {showHostSettings && (
              <>
                {/* Horse data toggle */}
                <div style={{ borderTop: "1px solid rgba(245,232,223,0.15)", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 14px" }}>
                  <span className="label" style={{ color: "var(--cream)" }}>Horse Data</span>
                  <button
                    onClick={handleToggleDetails}
                    disabled={togglingDetails}
                    style={{
                      border: "2px solid rgba(245,232,223,0.5)",
                      background: showDetails ? "var(--cream)" : "transparent",
                      color: showDetails ? "var(--ink)" : "var(--cream)",
                      fontWeight: 700, fontSize: 9, letterSpacing: "0.14em",
                      textTransform: "uppercase", padding: "6px 10px", cursor: "pointer",
                      opacity: togglingDetails ? 0.4 : 1,
                    }}
                  >
                    {showDetails ? "FULL CARD" : "NAME ONLY"}
                  </button>
                </div>

                {/* Add track */}
                <div style={{ borderTop: "1px solid rgba(245,232,223,0.15)", padding: "4px 14px" }}>
                  <button
                    onClick={() => { setShowAddTrack(s => !s); if (!showAddTrack) loadAvailableCards(); }}
                    className="label"
                    style={{
                      display: "flex", alignItems: "center", justifyContent: "space-between",
                      width: "100%", background: "transparent", border: 0, cursor: "pointer",
                      color: "var(--cream)", padding: "10px 0", textAlign: "left",
                    }}
                  >
                    <span>Add Track</span>
                    <span style={{ opacity: 0.5 }}>{showAddTrack ? "CANCEL" : "+"}</span>
                  </button>
                  {showAddTrack && (
                    <div style={{ borderTop: "1px solid rgba(245,232,223,0.1)", paddingBottom: 8 }}>
                      {availableCards.length === 0 ? (
                        <p className="label-sm" style={{ padding: "12px 0", color: "var(--cream)", opacity: 0.8 }}>No other tracks available today.</p>
                      ) : availableCards.map(card => (
                        <button
                          key={card.id}
                          onClick={() => handleAddTrack(card)}
                          disabled={addingCard === card.id}
                          style={{
                            width: "100%", textAlign: "left", padding: "10px 0", display: "flex",
                            justifyContent: "space-between", alignItems: "center",
                            background: "transparent", border: 0, borderBottom: "1px solid rgba(245,232,223,0.1)",
                            color: "var(--cream)", cursor: "pointer", opacity: addingCard === card.id ? 0.5 : 1,
                          }}
                        >
                          <div>
                            <div className="display" style={{ fontSize: 15 }}>{card.trackName}</div>
                            <div className="mono" style={{ fontSize: 9, opacity: 0.8, marginTop: 2 }}>{formatTime(card.postTime)} · {card.raceCount} RACES</div>
                          </div>
                          <span className="label-sm" style={{ color: "var(--cream)", opacity: 0.7 }}>
                            {addingCard === card.id ? "ADDING…" : "ADD →"}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Remove tracks */}
                {tracks.map(t => (
                  <div key={t.scrumId} style={{ borderTop: "1px solid rgba(245,232,223,0.15)", padding: "6px 14px" }}>
                    {confirmRemoveTrack === t.scrumId ? (
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "4px 0" }}>
                        <span className="label-sm" style={{ color: "var(--cream)", opacity: 0.8 }}>REMOVE {t.trackName}?</span>
                        <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                          <button
                            onClick={() => setConfirmRemoveTrack(null)}
                            className="label-sm"
                            style={{ background: "transparent", border: "1.5px solid rgba(245,232,223,0.4)", color: "var(--cream)", padding: "4px 10px", cursor: "pointer" }}
                          >
                            CANCEL
                          </button>
                          <button
                            onClick={() => handleRemoveTrack(t.scrumId, t.trackName)}
                            className="label-sm"
                            style={{ background: "var(--pink)", border: "1.5px solid var(--ink)", color: "var(--ink)", padding: "4px 10px", cursor: "pointer" }}
                          >
                            REMOVE
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmRemoveTrack(t.scrumId)}
                        className="label"
                        style={{
                          display: "flex", alignItems: "center", justifyContent: "space-between",
                          width: "100%", background: "transparent", border: 0, cursor: "pointer",
                          color: "var(--cream)", padding: "4px 0", textAlign: "left", opacity: 0.7,
                        }}
                      >
                        <span>Remove — {t.trackName}</span>
                        <span style={{ opacity: 0.5 }}>✕</span>
                      </button>
                    )}
                  </div>
                ))}

                {/* Enter results per track */}
                {tracks.map(t => (
                  <div key={`res-${t.scrumId}`} style={{ borderTop: "1px solid rgba(245,232,223,0.15)", padding: "4px 14px" }}>
                    <button
                      onClick={() => navigate(`/scrum/${t.scrumId}/host-results`)}
                      className="label"
                      style={{
                        display: "flex", alignItems: "center", justifyContent: "space-between",
                        width: "100%", background: "transparent", border: 0, cursor: "pointer",
                        color: "var(--cream)", padding: "10px 0", textAlign: "left",
                      }}
                    >
                      <span>Enter Results — {t.trackName}</span>
                      <span style={{ opacity: 0.5 }}>→</span>
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {confirmLeave ? (
          <div className="board drop-in" style={{ padding: 16 }}>
            <p style={{ textAlign: "center", marginBottom: 14 }}>Are you sure you want to leave this mega group?</p>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => setConfirmLeave(false)} className="btn-retro btn-ghost" style={{ fontSize: 14 }}>Stay</button>
              <button onClick={handleLeave} disabled={leaving} className="btn-retro btn-hot" style={{ fontSize: 14 }}>{leaving ? "Leaving…" : "Leave"}</button>
            </div>
          </div>
        ) : <button onClick={() => setConfirmLeave(true)} className="label link" style={{ alignSelf: "center" }}>Leave group</button>}
      </main>
    </div>
  );
};

export default MegaHub;

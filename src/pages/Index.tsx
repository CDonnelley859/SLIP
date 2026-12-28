import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/firebase";
import { syncCards, syncResults } from "@/lib/racingApi";
import { seedVirtualTrack, settleVirtualRaces, activeVirtualCardIds, expectedVenueName } from "@/lib/virtualTrack";
import { createMegaSlip, joinMegaSlip, getMegaSlipsForUser, type MegaSlip } from "@/lib/megaSlip";
import { uniqueJoinCode } from "@/lib/codes";
import { getCrewsForUser, type Crew } from "@/lib/crews";
import {
  collection, getDocs, query, where, doc, getDoc, setDoc, deleteDoc, writeBatch, updateDoc,
} from "firebase/firestore";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { Clock, Empty, Stamp, fitType, timeLeft } from "@/components/race/Bits";
import { CodeInput } from "@/components/race/CodeInput";
import { MascotSlot } from "@/components/race/MascotSlot";
import { RaceScene, skyNow } from "@/components/race/RaceScene";
import { Wordmark } from "@/components/race/Wordmark";
import { useNavigate } from "react-router-dom";

type Card = { id: string; trackName: string; tagline?: string; raceDate: string; postTime: string; raceCount: number; isVirtual?: boolean };
type ActiveSlip = { scrumId: string; scrumName: string; trackName: string; completed: number; total: number; settled: number; nextRaceTime: string | null; allSettled: boolean };


const Index = () => {
  const { userId, handle, setHandle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [cards, setCards] = useState<Card[]>([]);
  const [activeSlips, setActiveSlips] = useState<ActiveSlip[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [slipsLoading, setSlipsLoading] = useState(true);
  const [now, setNow] = useState(Date.now());
  const carouselRef = useRef<HTMLDivElement>(null);
  const hasAutoScrolled = useRef(false);
  // Always-current ref so the virtual slot check interval doesn't capture stale cards
  const cardsForInterval = useRef<Card[]>([]);
  // Throttle reseed→reload so a failing seed can't loop forever
  const lastSeedAttempt = useRef(0);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Scroll carousel to next upcoming race on first load
  useEffect(() => {
    if (cards.length === 0 || !carouselRef.current || hasAutoScrolled.current) return;
    hasAutoScrolled.current = true;
    const nowMs = Date.now();
    // First card whose postTime is still in the future
    let targetIdx = cards.findIndex(c => new Date(c.postTime).getTime() > nowMs);
    // All started → show the most recently started one (last in sorted list)
    if (targetIdx === -1) targetIdx = cards.length - 1;
    if (targetIdx === 0) return; // already at the right position
    requestAnimationFrame(() => {
      const el = carouselRef.current;
      if (!el) return;
      const targetEl = el.children[targetIdx] as HTMLElement | undefined;
      if (targetEl) el.scrollTo({ left: targetEl.offsetLeft - 18, behavior: "instant" as ScrollBehavior });
    });
  }, [cards]);

  // Keep ref in sync so the interval always sees latest cards without resetting
  useEffect(() => { cardsForInterval.current = cards; }, [cards]);

  // Auto-reload when the active virtual card slots change (check every 30s).
  // Empty deps — interval is created once and reads cards via the ref above.
  useEffect(() => {
    const check = setInterval(() => {
      const currentIds = activeVirtualCardIds();
      const existingIds = new Set(cardsForInterval.current.filter(c => c.isVirtual).map(c => c.id));
      if (currentIds.some(id => !existingIds.has(id))) loadData();
    }, 30_000);
    return () => clearInterval(check);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [selectedCards, setSelectedCards] = useState<Card[]>([]);
  const [groupName, setGroupName] = useState("");
  const [createName, setCreateName] = useState(handle);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  const [joinCode, setJoinCode] = useState("");
  const [joinName, setJoinName] = useState(handle);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState("");

  const [activeMegas, setActiveMegas] = useState<MegaSlip[]>([]);
  const [confirmLeaveScrumId, setConfirmLeaveScrumId] = useState<string | null>(null);
  const [confirmLeaveMegaId, setConfirmLeaveMegaId] = useState<string | null>(null);
  const [crews, setCrews] = useState<Crew[]>([]);
  const [selectedCrewId, setSelectedCrewId] = useState<string | null>(null);
  const [showCrewPicker, setShowCrewPicker] = useState(false);

  const isMegaMode = selectedCards.length > 1;

  useEffect(() => { loadData(); }, [userId, location.key]);

  useEffect(() => {
    setCreateName(h => h || handle);
    setJoinName(h => h || handle);
  }, [handle]);

  async function loadData() {
    const today = new Date().toISOString().slice(0, 10);

    // Start fetching members immediately — runs in parallel with card fetching
    const membersPromise = userId
      ? getDocs(query(collection(db, "scrumMembers"), where("userId", "==", userId)))
      : Promise.resolve(null);

    let cardsSnap = await getDocs(
      query(collection(db, "cards"), where("raceDate", "==", today))
    );

    if (cardsSnap.empty) {
      setSyncing(true);
      try {
        await syncCards();
        cardsSnap = await getDocs(
          query(collection(db, "cards"), where("raceDate", "==", today))
        );
      } catch { } finally {
        setSyncing(false);
      }
    }

    // Real cards only — exclude virtual by both field and ID prefix
    const cardList: Card[] = cardsSnap.docs
      .filter(d => !d.data().isVirtual && !d.id.startsWith("blotto-park"))
      .map(d => ({
        id: d.id,
        trackName: d.data().trackName,
        tagline: d.data().tagline ?? undefined,
        raceDate: d.data().raceDate,
        postTime: d.data().postTime,
        raceCount: d.data().raceCount ?? 0,
        isVirtual: false,
      })).sort((a, b) => a.postTime.localeCompare(b.postTime));

    // Always fetch the 3 active virtual slots directly by ID — never rely on the date query for these
    const activeVIds = activeVirtualCardIds();
    const virtualDocs = await Promise.all(activeVIds.map(id => getDoc(doc(db, "cards", id))));
    virtualDocs.forEach((d, i) => {
      if (d.exists()) {
        const data = d.data();
        cardList.push({
          id: activeVIds[i],
          trackName: data.trackName,
          tagline: data.tagline ?? undefined,
          raceDate: data.raceDate,
          postTime: data.postTime,
          raceCount: data.raceCount ?? 0,
          isVirtual: true,
        });
      }
    });
    cardList.sort((a, b) => a.postTime.localeCompare(b.postTime));

    setCards(cardList);

    // Use local date (not UTC) to match how virtualTrack.ts stores raceDate
    const localToday = (() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    })();

    // Seed if any active slot is missing, has a stale venue name, or is from a previous day
    const cardIdSet = new Set(cardList.map(c => c.id));
    const needsSeed = activeVIds.some(id => {
      if (!cardIdSet.has(id)) return true;
      const card = cardList.find(c => c.id === id);
      if (!card) return true;
      if (card.raceDate !== localToday) return true; // stale from previous day
      const expected = expectedVenueName(id);
      return !!expected && card.trackName !== expected;
    });
    if (needsSeed && Date.now() - lastSeedAttempt.current > 60_000) {
      lastSeedAttempt.current = Date.now();
      // Always reseed when cards are stale — don't let sessionStorage block it.
      // seedSlot() is idempotent (skips if already fresh), so this is safe to call every load.
      seedVirtualTrack().then(() => loadData()).catch(() => {});
    } else if (!needsSeed) {
      // Cards are fresh — just settle finished races once per session
      const settleKey = `blotto-settled-v5-${localToday}`;
      if (!sessionStorage.getItem(settleKey)) {
        sessionStorage.setItem(settleKey, "1");
        settleVirtualRaces().catch(() => {});
      }
    }

    if (!userId) return;
    // Load saved crews so the create form can offer auto-enrol
    getCrewsForUser(userId).then(setCrews).catch(() => {});
    // Await members — likely already resolved since it started in parallel
    const membersSnap = await membersPromise;
    if (!membersSnap) return;

    const scrumDocs = await Promise.all(
      membersSnap.docs.map(m => getDoc(doc(db, "scrums", m.data().scrumId)))
    );

    const uniqueCardIds = [...new Set(
      membersSnap.docs
        .map((m, i) => scrumDocs[i].exists() ? scrumDocs[i].data().cardId : null)
        .filter(Boolean) as string[]
    )];
    // Only sync results for today's real cards — skip virtual and old/past cards
    const todayCardIds = new Set(cardList.map(c => c.id));
    await Promise.all(
      uniqueCardIds
        .filter(cid => !cid.startsWith("blotto-park") && todayCardIds.has(cid))
        .map(cid => syncResults(cid).catch(() => {}))
    );

    const slipResults = await Promise.all(
      membersSnap.docs.map(async (m, i) => {
        const scrumId = m.data().scrumId;
        const scrumDoc = scrumDocs[i];
        if (!scrumDoc.exists()) return null;
        const scrum = scrumDoc.data();

        // Skip scrums that belong to a Mega Slip — the mega group shows instead
        if (scrum.megaSlipId) return null;

        const [cardDoc, racesSnap, picksSnap] = await Promise.all([
          getDoc(doc(db, "cards", scrum.cardId)),
          getDocs(query(collection(db, "races"), where("cardId", "==", scrum.cardId))),
          getDocs(query(collection(db, "picks"),
            where("scrumId", "==", scrumId),
            where("userId", "==", userId))),
        ]);

        const cardData = cardDoc.data();
        if (cardData?.raceDate && cardData.raceDate < today) return null;

        const total = racesSnap.size;
        const settled = racesSnap.docs.filter(r => r.data().status === "settled").length;
        let allSettled = settled === total && total > 0;

        // Detect reseeded virtual cards: the card has been wiped and refilled for a new day,
        // so all races show as "upcoming" again — but the user's picks already have scored
        // points from yesterday. Picks with non-null points = those races already ran.
        if (!allSettled && settled === 0 && total > 0) {
          const hasSettledPicks = picksSnap.docs.some(p => {
            const pts = p.data().points;
            return pts !== null && pts !== undefined;
          });
          if (hasSettledPicks) allSettled = true; // treat as done
        }

        if (allSettled) {
          // All races done — only hide if this user has already sent to the spindle
          const spindleSent = scrum.spindleSent?.[userId ?? ""] === true;
          if (spindleSent) return null;
          // Not yet sent — keep in active groups as "ready to send"
        }

        const nowTs = Date.now();
        const nextRace = racesSnap.docs
          .filter(r => r.data().status !== "settled" && r.data().offTime)
          .map(r => r.data().offTime as string)
          .filter(t => new Date(t).getTime() > nowTs)
          .sort()[0] ?? null;

        return {
          scrumId,
          scrumName: scrum.name,
          trackName: cardData?.trackName ?? "—",
          completed: picksSnap.size,
          total,
          settled,
          nextRaceTime: nextRace,
          allSettled,
        };
      })
    );

    setActiveSlips(slipResults.filter(Boolean) as ActiveSlip[]);

    // Load active mega slips — exclude any where all races are fully settled
    try {
      const allMegas = await getMegaSlipsForUser(userId);
      const activeMegaList = (await Promise.all(
        allMegas.map(async (mega) => {
          if (mega.cardIds.length === 0) return mega; // no tracks yet, keep it
          const raceSnaps = await Promise.all(
            mega.cardIds.map(cardId =>
              getDocs(query(collection(db, "races"), where("cardId", "==", cardId)))
            )
          );
          const totalRaces = raceSnaps.reduce((sum, s) => sum + s.size, 0);
          const settledRaces = raceSnaps.reduce(
            (sum, s) => sum + s.docs.filter(r => r.data().status === "settled").length, 0
          );
          // All races settled → mega is done, move to Spindle
          if (totalRaces > 0 && settledRaces >= totalRaces) return null;
          return mega;
        })
      )).filter(Boolean) as typeof allMegas;
      setActiveMegas(activeMegaList);
    } catch { }

    setSlipsLoading(false);
  }

  async function handleRefresh() {
    setSyncing(true);
    try {
      const result = await syncCards();
      toast.success(result);
      loadData();
    } catch (err: any) {
      toast.error(err.message ?? "Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  function handleSelectCard(card: Card) {
    setSelectedCards(prev => {
      const already = prev.find(c => c.id === card.id);
      if (already) return prev.filter(c => c.id !== card.id);
      const next = [...prev, card];
      // Reset form when selection changes
      setGroupName("");
      setCreateName(handle);
      setSelectedCrewId(null);
      setShowCrewPicker(false);
      return next;
    });
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (selectedCards.length === 0 || !groupName.trim() || !userId) return;
    setCreating(true);
    setCreateError("");
    const displayName = createName.trim() || handle;
    try {
      setHandle(displayName);
      if (isMegaMode) {
        // Create a Mega Slip with all selected tracks
        const megaSlipId = await createMegaSlip(
          groupName.trim(),
          selectedCards.map(c => ({ id: c.id, trackName: c.trackName })),
          userId,
          displayName,
        );
        // Tag the mega slip with the crewId so crew stats can track it
        if (selectedCrewId) {
          await updateDoc(doc(db, "megaSlips", megaSlipId), { crewId: selectedCrewId });
        }
        // Auto-enrol crew members if one is selected
        if (selectedCrewId) {
          const crew = crews.find(c => c.id === selectedCrewId);
          if (crew) {
            const megaDocSnap = await getDoc(doc(db, "megaSlips", megaSlipId));
            const scrumIds = (megaDocSnap.data()?.scrumIds ?? []) as string[];
            const batch = writeBatch(db);
            crew.members.forEach(m => {
              if (m.userId === userId) return; // host already enrolled
              batch.set(doc(db, "megaSlipMembers", `${megaSlipId}_${m.userId}`), {
                megaSlipId, userId: m.userId, handle: m.handle,
              });
              scrumIds.forEach(scrumId => {
                batch.set(doc(db, "scrumMembers", `${scrumId}_${m.userId}`), {
                  scrumId, userId: m.userId, handle: m.handle,
                });
              });
            });
            await batch.commit();
          }
        }
        navigate(`/mega/${megaSlipId}/hub`);
      } else {
        // Single track — existing scrum flow
        const code = await uniqueJoinCode("scrums", 4);
        const scrumId = crypto.randomUUID();
        await setDoc(doc(db, "scrums", scrumId), {
          cardId: selectedCards[0].id, hostId: userId, name: groupName.trim(),
          joinCode: code, showDetails: false, megaSlipId: null,
          crewId: selectedCrewId ?? null,
        });
        await setDoc(doc(db, "scrumMembers", `${scrumId}_${userId}`), {
          scrumId, userId, handle: displayName,
        });
        // Auto-enrol crew members if one is selected
        if (selectedCrewId) {
          const crew = crews.find(c => c.id === selectedCrewId);
          if (crew) {
            const batch = writeBatch(db);
            crew.members.forEach(m => {
              if (m.userId === userId) return; // host already enrolled
              batch.set(doc(db, "scrumMembers", `${scrumId}_${m.userId}`), {
                scrumId, userId: m.userId, handle: m.handle,
              });
            });
            await batch.commit();
          }
        }
        navigate(`/scrum/${scrumId}/lobby`);
      }
    } catch (err: any) {
      const msg = err?.message || "Failed to create — please try again";
      setCreateError(msg);
      toast.error(msg);
    } finally {
      setCreating(false);
    }
  }

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    const code = joinCode.toUpperCase().trim();
    if (code.length < 4) return;
    setJoining(true);
    setJoinError("");
    const displayName = joinName.trim() || handle;
    try {
      setHandle(displayName);
      if (code.length === 6) {
        // 6-char code → Mega Slip
        const megaSlipId = await joinMegaSlip(code, userId!, displayName);
        navigate(`/mega/${megaSlipId}/hub`);
      } else {
        // 4-char code → regular scrum
        const snap = await getDocs(
          query(collection(db, "scrums"), where("joinCode", "==", code))
        );
        if (snap.empty) throw new Error("Code not found");
        const scrumId = snap.docs[0].id;
        await setDoc(doc(db, "scrumMembers", `${scrumId}_${userId}`), {
          scrumId, userId, handle: displayName,
        });
        navigate(`/scrum/${scrumId}/lobby`);
      }
    } catch (err: any) {
      const msg = err?.message || "Failed to join — please try again";
      setJoinError(msg);
      toast.error(msg);
    } finally {
      setJoining(false);
    }
  }

  async function handleLeave(scrumId: string) {
    try {
      await deleteDoc(doc(db, "scrumMembers", `${scrumId}_${userId}`));
      setActiveSlips(prev => prev.filter(s => s.scrumId !== scrumId));
      setConfirmLeaveScrumId(null);
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function handleLeaveMega(megaId: string) {
    try {
      await deleteDoc(doc(db, "megaSlipMembers", `${megaId}_${userId}`));
      setActiveMegas(prev => prev.filter(m => m.id !== megaId));
      setConfirmLeaveMegaId(null);
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  const sky = skyNow();
  const field = (label: string, value: string, set: (v: string) => void, max: number, focus = false) => (
    <label style={{ display: "block" }}>
      <span className="label-sm">{label}</span>
      <input autoFocus={focus} value={value} onChange={e => set(e.target.value)} maxLength={max} className="field" autoComplete="off" />
    </label>
  );
  const problem = (msg: string) => (
    <p role="alert" className="meta" style={{ background: "var(--pink)", color: "var(--ink)", border: "2px solid var(--ink)", padding: "8px 10px" }}>{msg}</p>
  );
  const leaveRow = (onStay: () => void, onLeave: () => void) => (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
      <span className="label-sm">Leave this group?</span>
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={onStay} className="btn-retro btn-ghost btn-small">Stay</button>
        <button onClick={onLeave} className="btn-retro btn-hot btn-small">Leave</button>
      </div>
    </div>
  );

  return (
    <div className="turf">
      {/* ── THE COURSE ── */}
      <header style={{ position: "relative", height: 306, overflow: "hidden", background: sky.sky, borderBottom: "3px solid var(--ink)" }}>
        <RaceScene sky={sky} />
        <div style={{ position: "relative", height: "100%", maxWidth: 480, margin: "0 auto", padding: "14px 18px" }}>
          <nav style={{ display: "flex", justifyContent: "space-between" }}>
            <Link to="/spindle" className="btn-retro btn-paper btn-small">Spindle</Link>
            <Link to="/settings" className="btn-retro btn-paper btn-small">Settings</Link>
          </nav>
          <div style={{ textAlign: "center", marginTop: 26 }}>
            <Wordmark size={104} colour={sky.title} />
          </div>
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 4, display: "flex", justifyContent: "center" }}>
            <MascotSlot pose="idle" size={140} />
          </div>
        </div>
      </header>

      <main className="page" style={{ gap: 28 }}>
        {/* ── TRACKS ── */}
        <section>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <h2 className="display" style={{ fontSize: 22 }}>Today's tracks</h2>
            <button onClick={handleRefresh} disabled={syncing} className="label link">{syncing ? "Syncing…" : "Refresh"}</button>
          </div>

          {cards.length === 0 && !syncing ? (
            <Empty title="No races today">Pull a fresh card with Refresh, or join a mate's group below.</Empty>
          ) : (
            <>
              <div ref={carouselRef} style={{
                position: "relative", display: "flex", gap: 18, overflowX: "auto", scrollSnapType: "x mandatory", scrollPadding: "0 18px",
                scrollbarWidth: "none", margin: "0 -18px", padding: "8px 18px 14px",
              }}>
                {(syncing && cards.length === 0 ? [0, 1, 2] : cards).map((c, i) => {
                  if (typeof c === "number") {
                    return (
                      <div key={i} className="ticket" style={{ flex: "0 0 min(78%, 320px)" }}>
                        <div className="ticket-part ticket-top"><div className="shimmer" style={{ height: 62 }} /></div>
                        <div className="ticket-part ticket-bottom"><div className="shimmer" style={{ height: 26 }} /></div>
                      </div>
                    );
                  }
                  const card = c as Card;
                  const isSelected = selectedCards.some(s => s.id === card.id);
                  const left = card.postTime ? timeLeft(card.postTime, now) : null;
                  const firstRaceTime = card.postTime
                    ? new Date(card.postTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                    : "—";
                  return (
                    <div key={card.id} className="drop-in" style={{ flex: "0 0 min(78%, 320px)", scrollSnapAlign: "start", "--i": i % 3 } as React.CSSProperties}>
                      <button
                        onClick={() => handleSelectCard(card)}
                        aria-pressed={isSelected}
                        className={`ticket pressable ${isSelected ? "ticket-pink" : ""}`}
                        style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", textAlign: "left", border: 0, padding: 0, background: "none" }}
                      >
                        <span className="ticket-part ticket-top" style={{ display: "flex", flex: 1, width: "100%", minHeight: 104, flexDirection: "column", justifyContent: "space-between", gap: 10 }}>
                          <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, minHeight: 28 }}>
                            <span className="meta">{card.raceCount} RACES{card.isVirtual ? " · VIRTUAL" : ""}</span>
                            {isSelected && <Stamp kind="PICKED" delay={0} />}
                          </span>
                          <span className="display" style={{ fontSize: fitType(card.trackName, 32, 250), lineHeight: 0.98, textWrap: "balance" }}>{card.trackName}</span>
                        </span>
                        <span className="ticket-part ticket-bottom" style={{ display: "flex", width: "100%", alignItems: "center", justifyContent: "space-between", padding: "14px 18px 18px" }}>
                          <span className="meta">FIRST RACE {firstRaceTime}</span>
                          {left ? <Clock value={left} size={15} /> : <span className="tag">Underway</span>}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
              {cards.length > 1 && <p style={{ fontSize: 14, lineHeight: 1.4 }}>Tap a track to start a group. Tap several for a mega group.</p>}
            </>
          )}
        </section>

        {/* ── JOIN / CREATE ── */}
        <section className="board" style={{ padding: 18 }}>
          <motion.div
            key={selectedCards.length > 0 ? "create" : "join"}
            initial={{ opacity: 0, y: 14, scaleY: 0.94 }}
            animate={{ opacity: 1, y: 0, scaleY: 1 }}
            transition={{ type: "spring", stiffness: 420, damping: 17 }}
          >
            {selectedCards.length > 0 ? (
              <form onSubmit={handleCreate} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                  <h2 className="display" style={{ fontSize: 22, lineHeight: 1 }}>{isMegaMode ? "New mega group" : "New group"}</h2>
                  <button type="button" onClick={() => setSelectedCards([])} className="label link">Clear</button>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {selectedCards.map(c => <span key={c.id} className="tag tag-hot">{c.trackName}</span>)}
                </div>
                {field("Group name", groupName, setGroupName, 40, true)}
                {field("Your name", createName, setCreateName, 30)}
                {crews.length > 0 && (
                  <div>
                    <button type="button" aria-expanded={showCrewPicker} onClick={() => setShowCrewPicker(s => !s)} className="label link">
                      {selectedCrewId ? `Crew: ${crews.find(c => c.id === selectedCrewId)?.name ?? "—"}` : "+ Use a crew"}
                    </button>
                    {showCrewPicker && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 6 }}>
                        {crews.map(crew => (
                          <button
                            key={crew.id}
                            type="button"
                            aria-pressed={selectedCrewId === crew.id}
                            onClick={() => { setSelectedCrewId(id => id === crew.id ? null : crew.id); setShowCrewPicker(false); }}
                            className={`btn-retro ${selectedCrewId === crew.id ? "btn-hot" : "btn-ghost"}`}
                            style={{ justifyContent: "space-between", fontSize: 14, padding: "10px 12px" }}
                          >
                            <span>{crew.name}</span><span className="meta">{crew.members.length} players</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {createError && problem(createError)}
                <button type="submit" disabled={creating || !groupName.trim() || !createName.trim()} className="btn-retro btn-hot">
                  {creating ? "Creating…" : isMegaMode ? "Create mega group" : "Create group"}
                </button>
              </form>
            ) : (
              <form onSubmit={handleJoin} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <h2 className="display" style={{ fontSize: 22, lineHeight: 1 }}>Join a group</h2>
                <CodeInput value={joinCode} onChange={setJoinCode} length={6} />
                <p style={{ fontSize: 14, lineHeight: 1.4, marginTop: -6 }}>Four characters for a group, six for a mega group.</p>
                {field("Your name", joinName, setJoinName, 30)}
                {joinError && problem(joinError)}
                <button type="submit" disabled={joining || joinCode.trim().length < 4} className="btn-retro btn-hot">
                  {joining ? "Joining…" : "Join group"}
                </button>
              </form>
            )}
          </motion.div>
        </section>

        {/* ── ACTIVE GROUPS ── */}
        <section>
          <h2 className="display" style={{ fontSize: 22, marginBottom: 12 }}>Your groups</h2>
          {slipsLoading ? (
            <div className="ticket">
              <div className="ticket-part ticket-top"><div className="shimmer" style={{ height: 66 }} /></div>
              <div className="ticket-part ticket-bottom"><div className="shimmer" style={{ height: 24 }} /></div>
            </div>
          ) : activeSlips.length === 0 && activeMegas.length === 0 ? (
            <Empty title="No groups yet">Pick a track above to start one, or enter a mate's join code.</Empty>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              {activeMegas.map((mega, i) => (
                <article key={mega.id} className="ticket drop-in" style={{ "--i": i } as React.CSSProperties}>
                  <Link to={`/mega/${mega.id}/hub`} className="ticket-part ticket-top" style={{ display: "block" }}>
                    <span className="tag tag-solid">Mega group · {mega.scrumIds.length} tracks</span>
                    <h3 className="display" style={{ fontSize: fitType(mega.name, 34, 300), lineHeight: 1, marginTop: 10 }}>{mega.name}</h3>
                  </Link>
                  <div className="ticket-part ticket-bottom" style={{ padding: "12px 18px 16px" }}>
                    {confirmLeaveMegaId === mega.id
                      ? leaveRow(() => setConfirmLeaveMegaId(null), () => handleLeaveMega(mega.id))
                      : (
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <button onClick={() => setConfirmLeaveMegaId(mega.id)} className="label link">Leave</button>
                          <Link to={`/mega/${mega.id}/hub`} className="btn-retro btn-small btn-hot">View hub</Link>
                        </div>
                      )}
                  </div>
                </article>
              ))}

              {activeSlips.map((s, i) => {
                const left = s.nextRaceTime ? timeLeft(s.nextRaceTime, now) : null;
                return (
                  <article key={s.scrumId} className={`ticket drop-in ${s.allSettled ? "ticket-pink" : ""}`} style={{ "--i": i + activeMegas.length } as React.CSSProperties}>
                    <Link to={s.allSettled ? `/scrum/${s.scrumId}/slip` : `/scrum/${s.scrumId}/lobby`} className="ticket-part ticket-top" style={{ display: "block" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                        <span className="meta">{s.trackName}</span>
                        {s.allSettled ? <span className="tag tag-solid">Finished</span> : left && <Clock value={left} size={17} />}
                      </div>
                      <h3 className="display" style={{ fontSize: fitType(s.scrumName, 34, 300), lineHeight: 1, margin: "10px 0 14px" }}>{s.scrumName}</h3>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <div aria-hidden="true" style={{ display: "flex", gap: 4 }}>
                          {Array.from({ length: s.total }, (_, r) => (
                            <span key={r} style={{ width: 14, height: 14, border: "2.5px solid var(--ink)", background: r < s.settled ? "var(--ink)" : r < s.completed ? "var(--emerald)" : "transparent" }} />
                          ))}
                        </div>
                        <span className="meta">{s.settled > 0 ? `${s.settled}/${s.total} RUN` : `${s.completed}/${s.total} PICKED`}</span>
                      </div>
                    </Link>
                    <div className="ticket-part ticket-bottom" style={{ padding: "12px 18px 16px" }}>
                      {confirmLeaveScrumId === s.scrumId
                        ? leaveRow(() => setConfirmLeaveScrumId(null), () => handleLeave(s.scrumId))
                        : s.allSettled ? (
                          <Link to={`/scrum/${s.scrumId}/slip`} className="btn-retro btn-paper">See your result</Link>
                        ) : (
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <button onClick={() => setConfirmLeaveScrumId(s.scrumId)} className="label link">Leave</button>
                            <Link to={`/scrum/${s.scrumId}/slip`} className="btn-retro btn-small btn-hot">Show slips</Link>
                          </div>
                        )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

export default Index;
